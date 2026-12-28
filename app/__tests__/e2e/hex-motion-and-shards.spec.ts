import { test, expect, type Locator } from '@playwright/test';
import { activateHexTile, defaultServers, serverAvailability, serverChart, stubServers, waitForStableBox } from './support/hex';

async function expectColoredCanvases(canvases: Locator) {
  await expect(canvases.first()).toBeVisible();
  const count = await canvases.count();
  expect(count).toBeGreaterThan(0);
  await expect.poll(() => canvases.evaluateAll((elements: HTMLCanvasElement[]) => elements.map(canvas => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 0; index < data.length; index += 4) {
      const [r, g, b, a] = [data[index], data[index + 1], data[index + 2], data[index + 3]];
      if (a > 0 && Math.max(r, g, b) - Math.min(r, g, b) > 20) return true;
    }
    return false;
  }))).toEqual(Array.from({ length: count }, () => true));
}

test('edge hover stays flipped with perspective and settles after leaving', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const tile = page.locator('#resume');
  await waitForStableBox(tile);
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + 35, box.y + box.height / 2);
  await expect(tile).toHaveClass(/flipped/);
  await waitForStableBox(tile.locator('.hex_flipper'));
  await expect(tile).toHaveClass(/flipped/);
  expect(await tile.locator('.hex_flipper').evaluate(element => getComputedStyle(element).transform)).toContain('matrix3d');
  await page.mouse.move(0, 0);
  await expect(tile).not.toHaveClass(/flipped|flipping|flip-back/, { timeout: 3000 });
});

test('hovering the logo-facing edge flips each tile once while the grid spreads', async ({ page }) => {
  test.setTimeout(60_000);
  const edgeInset = 8;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await waitForStableBox(page.locator('#logo'));
  const logo = (await page.locator('#logo').boundingBox())!;
  for (const id of ['server', 'resume', 'programming', 'film', 'livestreaming', 'engineering']) {
    await page.mouse.move(2, 2);
    const tile = page.locator(`#${id}`);
    await expect(tile).not.toHaveClass(/flipped|flipping|flip-back/);
    await waitForStableBox(tile);
    const box = (await tile.boundingBox())!;
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const towardLogo = Math.atan2(logo.y + logo.height / 2 - center.y, logo.x + logo.width / 2 - center.x);
    const reach = box.height / 2 - edgeInset;
    const point = { x: center.x + Math.cos(towardLogo) * reach, y: center.y + Math.sin(towardLogo) * reach };
    await tile.evaluate(element => {
      const phases: string[] = [];
      new MutationObserver(() => {
        const phase = element.className.match(/flipping|flipped|flip-back/)?.[0] ?? 'idle';
        if (phases.at(-1) !== phase) phases.push(phase);
      }).observe(element, { attributes: true, attributeFilter: ['class'] });
      (window as Window & { phases?: string[] }).phases = phases;
    });
    await page.mouse.move(point.x, point.y);
    for (let step = 0; step < 30; step++) {
      await page.mouse.move(point.x + (step % 2 ? 2 : -2), point.y);
      await page.waitForTimeout(40);
    }
    expect(await page.evaluate(() => (window as Window & { phases?: string[] }).phases), id).toEqual(['flipping', 'flipped']);
  }
});

test('flip and crossfade still animate when the OS prefers reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await waitForStableBox(page.locator('#film'));
  await page.locator('#film .hex_button').hover();
  const flipper = page.locator('#film .hex_flipper');
  await expect(page.locator('#film')).toHaveClass(/flipped/);
  expect(await flipper.evaluate(element => getComputedStyle(element).transform)).toContain('matrix3d');
  expect(await flipper.evaluate(element => getComputedStyle(element).transitionDuration)).toBe('0.5s');
  await page.locator('#logo button').click();
  await expect(page.locator('.hex_bg_fade').first()).toHaveCSS('animation-duration', '0.5s');
});

test('shuffle keeps the current faces until the next artwork can crossfade', async ({ page }) => {
  await page.goto('/');
  const face = page.locator('#server .hex_inner');
  await expect(face).toHaveCSS('background-image', /\/assets\/images\/landing\//);
  const originalImage = await face.evaluate(element => getComputedStyle(element).backgroundImage);
  let releaseImages!: () => void;
  const imagesReleased = new Promise<void>((resolve) => { releaseImages = resolve; });
  const landingImages = '**/assets/images/landing/*';
  await page.route(landingImages, async (route) => {
    await imagesReleased;
    await route.continue();
  });
  const imageRequested = page.waitForRequest(landingImages);
  try {
    await page.locator('#logo button').click();
    await imageRequested;
    await expect(face).toHaveCSS('background-image', originalImage);
    await expect(page.locator('.hex_bg_fade')).toHaveCount(0);
  } finally {
    releaseImages();
  }

  await expect(page.locator('.hex_bg_fade').first()).toBeAttached();
  await expect(face).not.toHaveCSS('background-image', originalImage);
  await expect(page.locator('.hex_bg_fade')).toHaveCount(0, { timeout: 3000 });
});

for (const imageResult of ['success', 'failure'] as const) {
  test(`landing waits for its first artwork and handles image ${imageResult}`, async ({ page }) => {
    let releaseImages!: () => void;
    const imagesReleased = new Promise<void>((resolve) => { releaseImages = resolve; });
    const landingImages = '**/assets/images/landing/*';
    await page.route(landingImages, async (route) => {
      await imagesReleased;
      if (imageResult === 'failure') await route.abort();
      else await route.continue();
    });

    const imageRequested = page.waitForRequest(landingImages);
    const homelab = page.getByRole('button', { name: 'Homelab' });
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await imageRequested;
      await expect(page.locator('#landing-footer')).toBeVisible();
      await expect(homelab).toBeHidden();
    } finally {
      releaseImages();
    }

    await expect(homelab).toBeVisible();
    const face = page.locator('#server .hex_inner');
    if (imageResult === 'failure') {
      await expect(face).toHaveCSS('background-image', 'none');
      await expect(face).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    } else {
      await expect(face).toHaveCSS('background-image', /\/assets\/images\/landing\//);
    }
    await expect(page.locator('.hex_bg_fade')).toHaveCount(0);
  });
}

test('stalled landing images show fallbacks and appear when they finish', async ({ page }) => {
  await page.clock.install();
  let releaseImages!: () => void;
  const imagesReleased = new Promise<void>((resolve) => { releaseImages = resolve; });
  const landingImages = '**/assets/images/landing/*';
  await page.route(landingImages, async (route) => {
    await imagesReleased;
    await route.continue();
  });
  const imageRequested = page.waitForRequest(landingImages);
  const homelab = page.getByRole('button', { name: 'Homelab' });
  const face = page.locator('#server .hex_inner');
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await imageRequested;
    await expect(homelab).toBeHidden();
    await page.clock.fastForward(2000);
    await expect(homelab).toBeVisible();
    await expect(face).toHaveCSS('background-image', 'none');
    await expect(face).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  } finally {
    releaseImages();
  }
  await expect(face).toHaveCSS('background-image', /\/assets\/images\/landing\//);
});

test('server dialog has an upper-right icon control and closes on outside click', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubServers(page);
  async function checkClose(panelSelector: string) {
    const panel = page.locator(panelSelector);
    const close = panel.locator('button[aria-label="Close panel"]');
    await expect(close.locator('svg')).toHaveCount(1);
    await waitForStableBox(close);
    const [closeBox, shellBox] = await Promise.all([close.boundingBox(), panel.locator('xpath=ancestor::*[contains(@class,"hex_dialog_shell")]').boundingBox()]);
    expect(closeBox).not.toBeNull();
    expect(shellBox).not.toBeNull();
    expect(closeBox!.x + closeBox!.width / 2).toBeGreaterThan(shellBox!.x + shellBox!.width * 0.75);
    expect(closeBox!.y).toBeLessThan(shellBox!.y + 80);
  }
  await page.goto('/server');
  await activateHexTile(page, '#server-Atlas');
  await checkClose('#server-details');
  await expect(page.locator('#server-details h1')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.mouse.click(20, 200);
  await expect(page.locator('#server-details')).toHaveCount(0);
});

test('engineering tile routes to projects and keyboard opens and closes a project', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await activateHexTile(page, '#engineering');
  await expect(page).toHaveURL(/\/engineering$/);
  const project = page.locator('#project-surface-stands .hex_button');
  await project.focus();
  await expect(page.locator('#project-surface-stands')).toHaveClass(/flipped/);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Laptop stands' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close panel' })).toBeFocused();
  const focusable = dialog.locator('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
  await focusable.first().focus();
  await page.keyboard.press('Shift+Tab');
  await expect(focusable.last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(focusable.first()).toBeFocused();
  const thumbnails = dialog.getByRole('group', { name: 'Choose an image' }).getByRole('button');
  await thumbnails.nth(1).click();
  await expect(dialog.getByRole('link', { name: 'View full size' })).toHaveAttribute('href', /stand-side\.webp$/);
  await page.keyboard.press('ArrowRight');
  await expect(thumbnails.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(project).toBeFocused();
});

test('camera boom tile opens the case study and links to its firmware', async ({ page }) => {
  await page.goto('/engineering');
  const tile = page.locator('#project-sony-remote');
  const link = tile.getByRole('link');
  await link.focus();
  await expect(tile).toHaveClass(/flipped/);
  await link.press('Enter');
  await expect(page).toHaveURL(/\/engineering\/sony-remote$/);
  await expect(page.getByRole('link', { name: /camera control sketch/i })).toHaveAttribute('href', 'https://github.com/mattv8/sony-boom-remote');
  await page.getByRole('link', { name: /engineering projects/i }).click();
  await expect(page).toHaveURL(/\/engineering$/);
});

test('optical inspection tile flips on first tap and navigates on second', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto('/engineering');
    const tile = page.locator('#project-optical-inspection');
    const link = tile.getByRole('link', { name: 'Optical inspection, full project page' });
    await link.tap();
    await expect(tile).toHaveClass(/flipped/);
    await expect(page).toHaveURL(/\/engineering$/);
    await link.tap();
    await expect(page).toHaveURL(/\/engineering\/optical-inspection$/);
    const hero = page.locator('#optical-inspection-page img').first();
    await expect.poll(() => hero.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole('link', { name: 'Read how the software works' }).click();
    await expect(page).toHaveURL(/\/programming\/machine-vision$/);
    const slider = page.locator('#threshold-slider');
    const canvas = page.locator('canvas[aria-label="Illustrated sample cells classified by threshold"]');
    await slider.focus();
    await page.keyboard.press('Home');
    const initialText = await page.locator('#threshold-result').textContent();
    const initialImage = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#threshold-result')).not.toHaveText(initialText!);
    await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())).not.toBe(initialImage);
  } finally {
    await context.close();
  }
});

test('running orange activity uses black text on its back and dialog', async ({ page }) => {
  const activity = {
    id: 'orange-run', date: '2026-01-01', time: '08:00', timestamp: '2026-01-01T08:00:00Z',
    distance: 3, duration: 1800, pace: 10, paceFormatted: '10:00', activityName: 'Morning Run',
    type: 'run', calories: 300,
    summary: { startTime: '08:00', activityDate: '2026-01-01', durationSeconds: 1800,
      durationFormatted: '30:00', distanceMeters: 4828, distanceMiles: 3, calories: 300,
      paceMinPerMile: 10, paceFormatted: '10:00' },
    chartData: null,
  };
  await page.route('**/api/running**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ json: pathname === '/api/running'
      ? { success: true, data: [activity], nextCursor: null, hasMore: false, lastCacheDate: '2026-01-01' }
      : { success: true, data: activity } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  const tile = page.locator('#activity-orange-run');
  await tile.locator('.hex_button').hover();
  await expect(tile).toHaveClass(/flipped/);
  const back = tile.locator('.inner-text-flipped');
  await expect(back).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(back.locator('[data-hex-text="back"]')).toHaveCSS('text-shadow', 'none');
  await tile.locator('.hex_button').click();
  const dialog = page.locator('#activity-details');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('h1')).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(dialog.locator('button[aria-label="Close panel"]')).toHaveCSS('color', 'rgb(0, 0, 0)');
});

for (const width of [1440, 1001, 1000, 990, 768, 390]) {
  test(`landing layout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const grid = page.locator('#landing-grid');
    await expect(grid.locator('.hex')).toHaveCount(7);
    if (width <= 1000) {
      await expect(grid.locator('.hex').first()).toHaveAttribute('id', 'logo');
      await expect.poll(async () => {
        const [logo, first, second] = await grid.locator('.hex').evaluateAll(tiles =>
          tiles.slice(0, 3).map(tile => ({ left: (tile as HTMLElement).style.left, top: parseFloat((tile as HTMLElement).style.top) })));
        return { firstBelowLogo: first.top > logo.top, firstInOtherColumn: first.left !== logo.left, secondInLogoColumn: second.left === logo.left };
      }).toEqual({ firstBelowLogo: true, firstInOtherColumn: true, secondInLogoColumn: true });
    } else {
      await expect(grid.locator('.hex').first()).toHaveAttribute('id', 'server');
      expect((await page.locator('#server').boundingBox())!.width).toBeCloseTo(275, 0);
    }
    for (const id of ['rounded-edges-10', 'rounded-edges-5', 'outline']) {
      await expect(page.locator(`#hex-filter-defs #${id}`)).toHaveCount(1);
    }
  });
}

test('rapid hover settles unflipped and logo shuffles without fetch', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('#resume .hex_button').hover();
  await page.mouse.move(0, 0);
  await expect(page.locator('#resume')).not.toHaveClass(/flipped|flipping|flip-back/, { timeout: 3000 });
  const images = () => page.locator('#landing-grid .hex_inner').evaluateAll(els => els.map(el => (el as HTMLElement).style.backgroundImage));
  await expect.poll(async () => (await images()).filter(image => image.includes('/landing/')).length).toBe(6);
  const before = await images();
  let requests = 0;
  page.on('request', req => { if (['fetch', 'xhr'].includes(req.resourceType())) requests++; });
  await page.locator('#logo button').click();
  await expect.poll(images).not.toEqual(before);
  expect(requests).toBe(0);
});

test('About Me navigates to the resume page', async ({ page }) => {
  await page.goto('/');
  await activateHexTile(page, '#resume');
  await expect(page).toHaveURL(/\/resume$/);
  await expect(page.locator('#resume-content')).toBeVisible();
});

test('server availability appears on flip and chart renders when squared', async ({ page }) => {
  let releaseAvailability = () => {};
  const availabilityReady = new Promise<void>(resolve => { releaseAvailability = resolve; });
  await page.route('**/api/servers**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/availability')) await availabilityReady;
    const data = pathname.endsWith('/availability') ? serverAvailability(['Atlas']) : pathname.endsWith('/chart') ? serverChart : { servers: defaultServers, source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/server');
  await expect(page.locator('#server-Atlas')).toHaveClass(/hex-loaded/);
  await page.locator('#server-Atlas button').hover();
  await expect(page.locator('#server-Atlas')).toHaveClass(/flipped/);
  await expect(page.locator('#server-Atlas .inner-text-flipped')).not.toContainText('Availability:');
  releaseAvailability();
  await expect(page.locator('#server-Atlas .inner-text-flipped')).toContainText('Availability: 99.90%');
  await expect(page.locator('#server-Atlas')).toHaveClass(/flipped/);
  await page.locator('#server-Atlas button').click();
  await expect(page.locator('#server-details canvas')).toHaveCount(3);
  await expectColoredCanvases(page.locator('#server-details canvas'));
});

test('server list failure can be retried', async ({ page }) => {
  await stubServers(page);
  await page.route('**/api/servers', route => route.fulfill({ status: 500, json: { success: false } }), { times: 1 });
  await page.goto('/server');
  const error = page.locator('#server-load-error');
  await expect(error).toBeVisible();
  await error.getByRole('button', { name: /retry/i }).click();
  await expect(page.locator('#server-Atlas')).toBeVisible();
});

test('server chart failure displays its error', async ({ page }) => {
  await stubServers(page);
  await page.route('**/api/servers/*/chart', route => route.fulfill({ status: 500, json: { success: false } }));
  await page.goto('/server');
  await activateHexTile(page, '#server-Atlas');
  await expect(page.locator('[data-chart-error]')).toContainText('Chart Data Unavailable');
});

test('server grid starts at or below the top of the viewport at 1440px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/server');
  const grid = await page.locator('#server-grid').boundingBox();
  expect(grid).not.toBeNull();
  expect(grid!.y).toBeGreaterThanOrEqual(0);
});

test('hovering the logo never flips it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const logo = page.locator('#logo');
  await logo.locator('button.hex_button').hover();
  await waitForStableBox(logo);
  await expect(logo).not.toHaveClass(/flipping|flipped/);
});

test('landing tiles are half the grid width plus gutter at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/');
  const [grid, tile] = await Promise.all([
    page.locator('#landing-grid').boundingBox(),
    page.locator('#landing-grid .hex').first().boundingBox(),
  ]);
  expect(grid).not.toBeNull();
  expect(tile).not.toBeNull();
  expect(Math.abs(tile!.width - (grid!.width + 20) / 2)).toBeLessThanOrEqual(2);
});

test('keyboard focus shows the outline and Enter opens the programming gallery', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const programmingButton = page.locator('#programming .hex_button');
  for (let i = 0; i < 30 && !(await programmingButton.evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(programmingButton).toBeFocused();
  await expect(programmingButton).toHaveCSS('filter', /outline/);
  await expect(page.locator('#programming')).toHaveClass(/flipped/);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/programming$/);
  await expect(page.locator('#programming-header h1')).toBeVisible();
});

test('squared server panel header uses the solid tile color, not a gradient', async ({ page }) => {
  await stubServers(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/server');
  await activateHexTile(page, '#server-Atlas');
  const header = page.locator('#server-details h1');
  await expect(header).toBeVisible();
  expect(await header.evaluate(el => getComputedStyle(el).backgroundImage)).toBe('none');
});

test('running content does not jump when load more pins the overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  const tiles = page.locator('#running-grid .hex');
  await expect(tiles).toHaveCount(18);
  await waitForStableBox(page.locator('#running-content'));
  const topOf = () => page.locator('#running-content').evaluate(el => el.getBoundingClientRect().top);
  const before = await topOf();
  await page.locator('#load-more-btn').click();
  await expect(tiles).toHaveCount(24);
  expect(Math.abs((await topOf()) - before)).toBeLessThanOrEqual(2);
});

test('running load-more failure preserves existing activities and can be retried', async ({ page }) => {
  let failNextPage = true;
  await page.route('**/api/running?*', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('cursor') && failNextPage) {
      failNextPage = false;
      await route.fulfill({ status: 500, json: { success: false } });
    } else {
      await route.continue();
    }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  const tiles = page.locator('#running-grid .hex');
  await expect(tiles).toHaveCount(18);
  const grid = page.locator('#running-grid');
  await waitForStableBox(grid);
  const before = (await grid.boundingBox())!;
  const ids = await tiles.evaluateAll(elements => elements.map(element => element.id));
  await page.locator('#load-more-btn').click();
  await expect(page.locator('#running-load-more-error')).toBeVisible();
  await expect(tiles).toHaveCount(18);
  await waitForStableBox(grid);
  const failed = (await grid.boundingBox())!;
  expect(failed.width).toBeCloseTo(before.width, 0);
  expect(failed.height).toBeCloseTo(before.height, 0);
  expect(failed.y).toBeLessThan(before.y);
  await page.locator('#load-more-btn').click();
  await expect(tiles).toHaveCount(24);
  await expect(page.locator('#running-load-more-error')).toHaveCount(0);
  await waitForStableBox(grid);
  const retried = (await grid.boundingBox())!;
  expect(retried.width).toBeCloseTo(before.width, 0);
  expect(retried.height).toBeGreaterThan(before.height);
  expect(await tiles.evaluateAll(elements => elements.slice(0, 18).map(element => element.id))).toEqual(ids);
});

for (const [width, extra] of [[1440, 6], [390, 2]] as const) {
  test(`running loads ${extra} more activities at ${width}px without moving existing tiles`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/running');
    await expect(page.getByText('Connect Fitbit Account')).toHaveCount(0);
    const tiles = page.locator('#running-grid .hex');
    await expect(tiles).toHaveCount(18);
    await waitForStableBox(tiles.first());
    const positions = await tiles.evaluateAll(els => els.map(el => ({ left: (el as HTMLElement).style.left, top: (el as HTMLElement).style.top })));
    await page.locator('#load-more-btn').click();
    await expect(tiles).toHaveCount(18 + extra);
    const after = await tiles.evaluateAll(els => els.slice(0, 18).map(el => ({ left: (el as HTMLElement).style.left, top: (el as HTMLElement).style.top })));
    expect(after).toEqual(positions);
    const first = tiles.first();
    await first.locator('button').focus();
    await expect(first).toHaveClass(/flipped/);
    await first.locator('button').press('Enter');
    await expect(page.locator('#activity-details')).toContainText('Distance');
    const canvases = page.locator('#activity-details canvas');
    await expect(canvases).toHaveCount(4);
    for (const id of ['pace-chart', 'heart-rate-chart', 'spo2-chart', 'temperature-chart']) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await expect(canvases.first()).toBeVisible();
    await expectColoredCanvases(canvases);
  });
}

for (const { width, height } of [
  { width: 1440, height: 900 }, { width: 1440, height: 600 },
  { width: 390, height: 844 }, { width: 844, height: 390 },
]) {
  test(`running modal fits and scrolls within ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/running');
    await activateHexTile(page, '#activity-sample-01');
    const panel = page.locator('#activity-details');
    await expect(page.locator('#running-splits')).toBeAttached();
    const isMobile = width <= 1000;
    const inset = isMobile ? 10 : 24;
    const expectedHeight = isMobile ? Math.max(320, height - 20) : Math.min(860, Math.max(320, height - 48));
    await expect.poll(async () => Math.abs(((await panel.boundingBox())?.height ?? 0) - expectedHeight)).toBeLessThanOrEqual(4);
    await waitForStableBox(panel);
    const box = (await panel.boundingBox())!;
    expect(Math.abs(box.height - expectedHeight)).toBeLessThanOrEqual(4);
    if (!isMobile) expect(Math.abs(box.width - Math.min(880, width - 48))).toBeLessThanOrEqual(4);
    expect(box.y).toBeGreaterThanOrEqual(inset - 3);
    expect(box.y + box.height).toBeLessThanOrEqual(height - inset + 3);
    await expect(panel).toHaveCSS('border-bottom-left-radius', '8px');
    expect(await panel.evaluate(el => getComputedStyle(el.closest('.hex_inner')!).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    const scroll = panel.locator('[data-dialog-scroll]');
    await scroll.evaluate(el => { el.scrollTop = 600; });
    expect(await scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    const headerBox = (await panel.locator('[data-dialog-header]').boundingBox())!;
    const panelBox = (await panel.boundingBox())!;
    expect(Math.abs(headerBox.y - panelBox.y)).toBeLessThanOrEqual(2);
  });
}

test('running modal remeasures after a pinned grid scroll and resize', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  await page.locator('#load-more-btn').click();
  await expect(page.locator('#running-grid .hex')).toHaveCount(24);
  const grid = page.locator('#running-grid');
  await waitForStableBox(grid);
  const gridBefore = (await grid.boundingBox())!;
  const positionsBefore = await grid.locator('.hex').evaluateAll(elements =>
    elements.slice(1).map(element => ({ left: (element as HTMLElement).style.left, top: (element as HTMLElement).style.top })));
  await page.evaluate(() => window.scrollTo(0, 300));
  await activateHexTile(page, '#activity-sample-01');
  const panel = page.locator('#activity-details');
  await expect.poll(async () => (await panel.boundingBox())?.width ?? 0).toBeGreaterThan(800);
  await waitForStableBox(panel);
  let box = (await panel.boundingBox())!;
  expect(Math.abs(box.y - 24), `panel=${JSON.stringify(box)} scrollY=${await page.evaluate(() => window.scrollY)}`).toBeLessThanOrEqual(4);
  expect(box.y + box.height).toBeLessThanOrEqual(900 - 24 + 4);
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect.poll(async () => {
    const current = await panel.boundingBox();
    return current ? current.y + current.height : Infinity;
  }).toBeLessThanOrEqual(600 - 24 + 4);
  await waitForStableBox(panel);
  box = (await panel.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(20);
  const gridAfter = (await grid.boundingBox())!;
  expect(gridAfter.width).toBeCloseTo(gridBefore.width, 0);
  expect(gridAfter.height).toBeCloseTo(gridBefore.height, 0);
  expect(await grid.locator('.hex').evaluateAll(elements =>
    elements.slice(1).map(element => ({ left: (element as HTMLElement).style.left, top: (element as HTMLElement).style.top })))).toEqual(positionsBefore);
});

test('running enriched outdoor telemetry exposes charts, summary and splits accessibly', async ({ page }) => {
  await page.goto('/running');
  await activateHexTile(page, '#activity-sample-01');
  const panel = page.locator('#activity-details');
  for (const id of ['running-pace-chart', 'running-hr-chart', 'running-zones', 'running-splits']) {
    await expect(panel.locator(`#${id}`)).toBeAttached();
    await expect(panel.locator(`#${id} h2`)).toHaveCSS('font-size', '16px');
  }
  await expect(panel.getByText('Fastest', { exact: true })).toHaveCSS('background-color', 'rgb(21, 101, 192)');
  for (const id of ['elevation', 'cadence', 'calories']) {
    await expect(panel.locator(`[data-summary-compact] [data-summary-card="${id}"]`)).toBeAttached();
  }
  await expect(panel.locator('[data-activity-summary]')).not.toContainText('N/A');
  const canvases = panel.locator('canvas');
  await expect(canvases).toHaveCount(4);
  for (const canvas of await canvases.all()) {
    await expect(canvas).toHaveAttribute('role', 'img');
    await expect(canvas).toHaveAttribute('aria-label', /\S/);
  }
  await expect(panel.locator('#running-splits table caption')).toHaveCount(1);
  expect(await panel.locator('#running-splits th[scope="col"]').count()).toBeGreaterThan(0);
});

test('running treadmill telemetry includes zones without splits or elevation', async ({ page }) => {
  await page.goto('/running');
  await activateHexTile(page, '#activity-sample-02');
  const panel = page.locator('#activity-details');
  await expect(panel.locator('#running-zones')).toBeAttached();
  await expect(panel.locator('#running-splits')).toHaveCount(0);
  await expect(panel.locator('[data-summary-card="elevation"]')).toHaveCount(0);
  await expect(panel.locator('[data-activity-summary]')).not.toContainText('N/A');
});

test('server modal fits the viewport and keeps its header pinned while scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await stubServers(page);
  await page.goto('/server');
  await activateHexTile(page, '#server-Atlas');
  const panel = page.locator('#server-details');
  const expectedHeight = 600 - 48;
  await expect.poll(async () => Math.abs(((await panel.boundingBox())?.height ?? 0) - expectedHeight)).toBeLessThanOrEqual(4);
  await waitForStableBox(panel);
  const box = (await panel.boundingBox())!;
  expect(Math.abs(box.height - expectedHeight)).toBeLessThanOrEqual(4);
  expect(box.y).toBeGreaterThanOrEqual(21);
  expect(box.y + box.height).toBeLessThanOrEqual(600 - 21);
  const scroll = panel.locator('[data-dialog-scroll]');
  await scroll.evaluate(el => { el.scrollTop = 600; });
  expect(await scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  const headerBox = (await panel.locator('[data-dialog-header]').boundingBox())!;
  const panelBox = (await panel.boundingBox())!;
  expect(Math.abs(headerBox.y - panelBox.y)).toBeLessThanOrEqual(2);
});
