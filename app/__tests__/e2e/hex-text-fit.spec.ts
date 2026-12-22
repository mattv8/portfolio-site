import { expect, test, type Page } from '@playwright/test';

const hosts = ['Atlas', 'docker-production-long-host', 'home-assistant', 'truenas-backup-01', 'PVE'];

async function mockServers(page: Page, availability?: Promise<void>) {
  await page.route('**/api/servers**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/availability')) await availability;
    const servers = hosts.map(host => ({
      host, status: 'running', mem: 4e9, maxmem: 8e9, disk: 1e10, maxdisk: 3e10,
      uptime: 1, uptimeHR: '123 days, 4 hours', cpu: 0.1,
    }));
    const data = pathname.endsWith('/availability')
      ? Object.fromEntries(hosts.map(host => [host, { availability: 0.9987 }]))
      : { servers };
    await route.fulfill({ json: { success: true, data } });
  });
}

async function ready(page: Page, minimum: number) {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.locator('.hex [data-hex-text]').count()).toBeGreaterThanOrEqual(minimum);
  await expect(page.locator('.hex [data-hex-text]:not([data-hex-text-fitted])')).toHaveCount(0);
}

async function measure(page: Page) {
  return page.locator('.hex [data-hex-text]').evaluateAll(elements => elements.map(element => {
    const tile = element.closest('.hex')!;
    const hex = tile.querySelector('.hex_flipper')!.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const lines = new Set<number>();
    let clearance = Infinity;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (!rect.width) continue;
        const fontSize = parseFloat(getComputedStyle(node.parentElement!).fontSize);
        const center = (rect.top + rect.bottom) / 2;
        lines.add(Math.round(center));
        for (const y of [center - fontSize * 0.36, center + fontSize * 0.36]) {
          const inset = Math.abs(y - (hex.top + hex.bottom) / 2) / hex.height * hex.width / 2;
          clearance = Math.min(clearance, rect.left - hex.left - inset, hex.right - inset - rect.right, y - hex.top, hex.bottom - y);
        }
      }
    }
    const backgrounds: string[] = [];
    for (let wrapper: Element | null = element; wrapper && !wrapper.matches('.inner-span, .hex_back'); wrapper = wrapper.parentElement) {
      backgrounds.push(getComputedStyle(wrapper).backgroundColor);
    }
    const style = getComputedStyle(element);
    return {
      id: tile.id, face: element.getAttribute('data-hex-text'), text: element.textContent?.trim(),
      fitted: element.hasAttribute('data-hex-text-fitted'), clearance, lines: lines.size,
      breaks: element.querySelectorAll('br').length, backgrounds, color: style.color, shadow: style.textShadow,
    };
  }));
}

async function neutralizeFaces(page: Page) {
  await page.addStyleTag({ content: '.hex_flipper,.hex_back{transform:none!important;transition:none!important}' });
}

for (const [path, minimum] of [['/', 12], ['/programming', 4], ['/engineering', 4], ['/running', 30], ['/server', 8]] as const) {
  for (const width of [1440, 768, 390, 320]) {
    test(`${path} faces fit at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockServers(page);
      await page.goto(path);
      await ready(page, minimum);
      if (path === '/server') await expect(page.locator('[data-hex-text="back"]').first()).toContainText('Availability:');
      await neutralizeFaces(page);
      const faces = await measure(page);
      expect(faces.length).toBeGreaterThanOrEqual(minimum);
      for (const face of faces) {
        expect(face.fitted, `${face.id} ${face.face}`).toBe(true);
        expect(face.backgrounds, `${face.id} ${face.face}`).not.toContainEqual(expect.not.stringMatching(/^rgba\(0, 0, 0, 0\)$/));
        if (face.text) expect(face.clearance, `${face.id} ${face.face}: ${face.text}`).toBeGreaterThanOrEqual(-1);
        if (face.breaks && face.text) expect(face.lines, `${face.id} rows`).toBe(face.breaks + 1);
        if (face.face === 'title' && face.text && face.color === 'rgb(255, 255, 255)') expect(face.shadow).not.toBe('none');
        if (face.face === 'back' && face.color === 'rgb(0, 0, 0)') expect(face.shadow).toBe('none');
      }
    });
  }
}

test('desktop to phone refits in proportion to tile height without reload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await ready(page, 12);
  const tile = page.locator('#resume');
  const dimensions = () => tile.evaluate(el => ({
    height: el.getBoundingClientRect().height,
    size: parseFloat(getComputedStyle(el.querySelector('[data-hex-text="title"]')!).fontSize),
  }));
  const before = await dimensions();
  await page.evaluate(() => { (window as Window & { resizeMarker?: boolean }).resizeMarker = true; });
  await page.setViewportSize({ width: 390, height: 900 });
  await expect.poll(async () => (await dimensions()).height).not.toBe(before.height);
  await expect.poll(async () => (await dimensions()).size).not.toBe(before.size);
  const after = await dimensions();
  expect(Math.abs(after.size / before.size / (after.height / before.height) - 1)).toBeLessThan(0.08);
  expect(await page.evaluate(() => (window as Window & { resizeMarker?: boolean }).resizeMarker)).toBe(true);
});

test('Inspection Software wraps to two lines', async ({ page }) => {
  await page.goto('/programming');
  await ready(page, 4);
  await neutralizeFaces(page);
  const face = (await measure(page)).find(item => item.face === 'title' && item.text === 'Inspection Software');
  expect(face).toBeDefined();
  expect(face!.lines).toBe(2);
});

test('late availability refits server back text', async ({ page }) => {
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await mockServers(page, delayed);
  try {
    await page.goto('/server');
    await ready(page, 8);
    const back = page.locator('#server-Atlas [data-hex-text="back"]');
    await expect(back).not.toContainText('Availability:');
    release();
    await expect(back).toContainText('Availability: 99.87%');
    await neutralizeFaces(page);
    const face = (await measure(page)).find(item => item.id === 'server-Atlas' && item.face === 'back');
    expect(face!.clearance).toBeGreaterThanOrEqual(-1);
    expect(face!.lines).toBe(face!.breaks + 1);
  } finally {
    release();
  }
});

test('engineering titles are visible without JavaScript when prerendered', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/engineering');
    const titles = page.locator('.hex [data-hex-text="title"]');
    test.skip(await titles.count() === 0, 'Engineering tiles are not present in prerendered HTML');
    for (const title of await titles.all()) await expect(title).toBeVisible();
  } finally {
    await context.close();
  }
});

for (const [path, id] of [['/engineering', 'project-open-tally'], ['/programming', 'project-ragtime']] as const) {
  test(`${path} preserves neighbour sizes while a panel is open and closed`, async ({ page }) => {
    await page.goto(path);
    await ready(page, 4);
    const tile = page.locator(`#${id}`);
    const sizes = () => page.locator('.hex [data-hex-text]').evaluateAll(elements =>
      Object.fromEntries(elements.map(element => [`${element.closest('.hex')!.id}:${element.getAttribute('data-hex-text')}`, getComputedStyle(element).fontSize])));
    const before = await sizes();
    await tile.locator('.hex_button').focus();
    await expect(tile).toHaveClass(/flipped/);
    await tile.locator('.hex_button').press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const open = await sizes();
    for (const [key, value] of Object.entries(before)) {
      if (!key.startsWith(`${id}:`)) expect(open[key], key).toBe(value);
    }
    await dialog.getByRole('button', { name: 'Close panel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(sizes).toEqual(before);
  });
}
