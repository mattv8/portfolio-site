import { expect, test, type Page, type Request } from '@playwright/test';
import { activateHexTile, stubServers, waitForStableBox } from './support/hex';

const PHONE = { width: 390, height: 844 };
const DEVICES = [
  { device: 'a laptop', emulation: { viewport: { width: 1280, height: 800 } } },
  { device: 'a phone', emulation: { viewport: PHONE, isMobile: true, hasTouch: true } },
];
const previousLink = (page: Page) => page.locator('#previous-page-link');
const settled = (page: Page) => expect(page.locator('#page-content')).toHaveCSS('opacity', '1');
const scrollPosition = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const shadowOf = (page: Page) => previousLink(page).evaluate(element => getComputedStyle(element).textShadow);

/** Loads an address and waits until the Next.js router owns the entry, so later clicks stay client-side. */
async function gotoRouted(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => typeof (history.state as { key?: unknown } | null)?.key === 'string');
}

function recordProblems(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  return problems;
}

/** The alpha of each shadow layer. These stay put while the colour changes. */
function shadowAlphas(shadow: string) {
  return (shadow.match(/rgba?\([^)]*\)/g) ?? []).map(color => Number(color.slice(0, -1).split(',').pop()));
}

async function scrollToEnd(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(resolve => setTimeout(resolve, 40)); }
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  return scrollPosition(page);
}

/** Opens a tile that has its own page. It is a link, not a button, so activateHexTile cannot open it. */
async function followLinkTile(page: Page, selector: string) {
  const tile = page.locator(selector);
  const link = tile.locator('.hex_link');
  await link.hover();
  await expect(tile).toHaveClass(/flipped/);
  await link.click();
}

async function expectDialogBelowHeader(page: Page) {
  const dialog = page.locator('#project-details');
  // The box can hold still for a moment before the tile starts to grow into the dialog.
  await expect.poll(() => dialog.evaluate(element => element.closest('.hex')!.getAnimations().length)).toBe(0);
  const { y } = (await dialog.boundingBox())!;
  expect(Math.abs(y - Math.max(64, 0.08 * page.viewportSize()!.height)), `dialog top ${y}`).toBeLessThan(2);
}

test('engineering deep link opens the garage panel and follows its Trace case study', async ({ page }) => {
  await page.goto('/engineering?project=garage-controller');
  const panel = page.getByRole('dialog', { name: 'Garage door controller' });
  await expect(panel).toBeVisible();
  const link = panel.getByRole('link', { name: 'Trace case study' });
  await expect(link).toHaveAttribute('href', '/programming?project=trace');
  await link.click();
  await expect(page).toHaveURL(/\/programming\?project=trace$/);
  await expect(page.getByRole('dialog', { name: 'Trace' })).toBeVisible();
});

test('home badge appears on every non-root route and returns home', async ({ page }) => {
  const routes = ['/', '/server', '/running', '/film', '/resume', '/programming', '/programming/machine-vision', '/programming/trace', '/engineering', '/engineering/optical-inspection', '/placeholder', '/nonexistent-404', '/pub/prng-tests.html', '/pub/chrome-sign-builder.html'];
  for (const route of routes) {
    await page.goto(route);
    const badge = page.locator('#home-hex-link');
    await expect(badge).toHaveCount(route === '/' ? 0 : 1);
    if (route !== '/') {
      await expect(badge).toBeVisible();
      await expect(badge).toHaveAttribute('href', '/');
    }
    if (['/server', '/film', '/pub/prng-tests.html', '/pub/chrome-sign-builder.html'].includes(route)) {
      await expect(badge).toHaveCSS('cursor', /point\.svg.*,\s*pointer$/);
    }
    if (route === '/film' || route === '/pub/prng-tests.html') {
      await badge.click();
      await expect(page).toHaveURL(/\/$/);
    }
  }
});

test('sign builder reserves home badge clearance without Bootstrap', async ({ page }) => {
  await page.route('**/*bootstrap*', route => route.abort());
  await page.goto('/pub/chrome-sign-builder.html');
  const paddingTop = await page.locator('body').evaluate(body => parseFloat(getComputedStyle(body).paddingTop));
  expect(paddingTop).toBeGreaterThanOrEqual(72);
});

test('home badge clears primary content on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const [route, content] of [
    ['/film', '#film'],
    ['/resume', '#resume-content'],
    ['/programming', '#programming-header h1'],
    ['/engineering', '#engineering-grid'],
    ['/engineering/optical-inspection', '#optical-inspection-sheet'],
    ['/programming/machine-vision', '#machine-vision-page h1'],
    ['/programming/trace', '#trace-page h1'],
    ['/placeholder', '#placeholder-panel h1'],
  ]) {
    await page.goto(route);
    await expect(page.locator('#home-hex-link')).toBeVisible();
    await expect(page.locator(content)).toBeVisible();
    const [badge, primary] = await Promise.all([page.locator('#home-hex-link').boundingBox(), page.locator(content).boundingBox()]);
    expect(badge).not.toBeNull();
    expect(primary).not.toBeNull();
    expect(badge!.x + badge!.width <= primary!.x || primary!.x + primary!.width <= badge!.x || badge!.y + badge!.height <= primary!.y || primary!.y + primary!.height <= badge!.y).toBe(true);
  }
});

test('trace page shows a still background on a direct visit and loads the video after leaving', async ({ page }) => {
  const requestedUrls: string[] = [];
  page.on('request', request => requestedUrls.push(request.url()));
  const videoRequests = () => requestedUrls.filter(url => url.endsWith('/BGVideo_2.mp4'));
  await page.goto('/programming/trace');
  const background = page.locator('#bgvideo');
  await expect(background).toBeVisible();
  await expect(background).toHaveCSS('opacity', '1');
  await expect(background).toHaveAttribute('poster', /BGVideo_2_poster/);
  await page.waitForLoadState('networkidle');
  expect(videoRequests()).toHaveLength(0);
  const videoResponse = page.waitForResponse(/\/BGVideo_2\.mp4$/);
  await expect(previousLink(page)).toHaveAccessibleName('Back to Software projects');
  await previousLink(page).click();
  await expect(page).toHaveURL(/\/programming$/);
  await expect(background.locator('source')).toHaveAttribute('src', /\/BGVideo_2\.mp4$/);
  expect([200, 206]).toContain((await videoResponse).status());
});

test('trace page keeps the running background when opened from inside the app', async ({ page }) => {
  const videoRequests: Request[] = [];
  page.on('request', request => { if (request.url().endsWith('/BGVideo_2.mp4')) videoRequests.push(request); });
  const requestsFromStart = async () => {
    const ranges = await Promise.all(videoRequests.map(request => request.headerValue('range')));
    return ranges.filter(range => range === null || range.startsWith('bytes=0-')).length;
  };
  await page.goto('/programming');
  await expect.poll(requestsFromStart).toBeGreaterThan(0);
  const background = await page.locator('#bgvideo').elementHandle();
  await activateHexTile(page, '#project-trace');
  const lastSlotPicture = page.waitForResponse(/\/trace-slot\/slotted-9\.webp$/);
  const requestsBefore = await requestsFromStart();
  await page.getByRole('link', { name: 'How it simulates a board' }).click();
  await expect(page).toHaveURL(/\/programming\/trace$/);
  await expect(page.locator('#trace-page')).toBeVisible();
  await expect(page.locator('#page-content')).toHaveAttribute('data-transition-state', 'in');
  await lastSlotPicture;
  expect(await page.locator('#bgvideo').evaluate((element, original) => element === original, background)).toBe(true);
  await expect(page.locator('#bgvideo source')).toHaveAttribute('src', /\/BGVideo_2\.mp4$/);
  expect(await requestsFromStart()).toBe(requestsBefore);
});

test('homelab and home navigate within the app', async ({ page }) => {
  await stubServers(page);
  await page.goto('/');
  await activateHexTile(page, '#server');
  await expect(page).toHaveURL(/\/server$/);
  await expect(page.locator('#server-page')).toBeVisible();
  await page.locator('#home-hex-link').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#landing-page')).toBeVisible();
});

test('back from server restores the page transition state to in', async ({ page }) => {
  await stubServers(page);
  await page.goto('/');
  await activateHexTile(page, '#server');
  await expect(page).toHaveURL(/\/server$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#landing-page')).toBeVisible();
  await expect(page.locator('#page-content')).toHaveAttribute('data-transition-state', 'in');
});

test('mobile engineering scroll is recorded across home and browser back', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/engineering');
  await expect(page.locator('#engineering-page')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 600));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await page.locator('#home-hex-link').evaluate((element: HTMLElement) => element.click());
  await expect(page.locator('#landing-page')).toBeVisible();
  await expect(page.locator('#page-content')).toHaveAttribute('data-transition-state', 'in');
  const home = await page.evaluate(() => window.scrollY);
  const homeScrollRange = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  await page.goBack();
  await expect(page.locator('#engineering-page')).toBeVisible();
  await expect(page.locator('#page-content')).toHaveAttribute('data-transition-state', 'in');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
  const after = await page.evaluate(() => window.scrollY);
  await testInfo.attach('route-scroll.json', { body: JSON.stringify({ before, home, after }), contentType: 'application/json' });
  expect(home).toBe(0);
  expect(before).toBeGreaterThan(homeScrollRange);
});

test('records landing tile center hit targets on a short desktop', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/');
  const tiles = page.locator('#engineering, #server');
  await expect.poll(async () => {
    const engineering = await page.locator('#engineering').boundingBox();
    const server = await page.locator('#server').boundingBox();
    return engineering !== null && server !== null && engineering.y > server.y + server.height / 2;
  }).toBe(true);
  for (const tile of await tiles.all()) await waitForStableBox(tile);
  const targets = await tiles.evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      tile: element.id,
      center: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      hit: hit?.closest('[id]')?.id ?? null,
    };
  }));
  await testInfo.attach('short-desktop-hit-targets.json', { body: JSON.stringify(targets), contentType: 'application/json' });
  expect(targets).toHaveLength(2);
  for (const target of targets) {
    expect(target.center.x).toBeGreaterThanOrEqual(0);
    expect(target.center.x).toBeLessThan(1280);
    expect(target.center.y).toBeGreaterThanOrEqual(0);
    expect(target.center.y).toBeLessThan(600);
    expect(target.hit).not.toBeNull();
  }
  expect(targets.find(target => target.tile === 'server')?.hit).toBe('server');
  expect(targets.find(target => target.tile === 'engineering')!.center.y)
    .toBeGreaterThan(targets.find(target => target.tile === 'server')!.center.y);
});

test('history navigation preserves the video and does not push entries', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#bgvideo')).toHaveCount(1);
  await page.evaluate(() => { (window as Window & { savedVideo?: Element | null }).savedVideo = document.querySelector('#bgvideo'); });
  await activateHexTile(page, '#film');
  await expect(page).toHaveURL(/\/film$/);
  await expect(page.locator('#film')).toBeVisible();
  const length = await page.evaluate(() => history.length);
  for (const direction of ['back', 'forward', 'back'] as const) {
    await (direction === 'back' ? page.goBack() : page.goForward());
    await expect(page).toHaveURL(direction === 'back' ? /\/$/ : /\/film$/);
    await expect(page.locator(direction === 'back' ? '#landing-page' : '#film')).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(length);
    expect(await page.evaluate(() => document.querySelector('#bgvideo') === (window as Window & { savedVideo?: Element | null }).savedVideo)).toBe(true);
  }
});

test('legacy routes and readiness retain HTTP contracts', async ({ request }) => {
  for (const [url, destination] of [['/?page=film&foo=bar', '/film'], ['/index.php?page=running&code=abc', '/running'], ['/index.php', '/']]) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(destination);
  }
  const unknown = await request.get('/?page=nonexistent');
  expect(unknown.status()).toBe(200);
  expect(await unknown.text()).toContain('Under construction.');
  for (const url of ['/vault', '/vault/', '/vault/nested', '/server.php']) expect((await request.get(url)).status()).toBe(410);
  const ready = await request.get('/api/health/ready');
  expect(ready.status()).toBe(200);
  expect(ready.headers()['cache-control']).toContain('no-store');
  expect(await ready.json()).toMatchObject({ status: 'ready', release: 'playwright-test' });
});

test('unknown routes return 404 and the home link returns to the landing page', async ({ page }) => {
  const response = await page.goto('/nonexistent-404');
  expect(response?.status()).toBe(404);
  await page.locator('#home-hex-link').click();
  await expect(page).toHaveURL(/\/$/);
});

for (const viewport of [{ width: 1280, height: 800 }, PHONE, { width: 844, height: 390 }]) {
  test(`bounces between two open projects through browser history at ${viewport.width}x${viewport.height}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await gotoRouted(page, '/engineering?project=garage-controller');
    await expect(previousLink(page)).toHaveCount(0);
    await page.getByRole('dialog', { name: 'Garage door controller' }).getByRole('link', { name: 'Trace case study' }).click();
    await expect(page.getByRole('dialog', { name: 'Trace' })).toBeVisible();
    await expect(previousLink(page)).toHaveAccessibleName('Back to Garage door controller');
    await expect(previousLink(page)).toHaveAttribute('data-direction', 'back');
    await expect(previousLink(page)).toHaveAttribute('href', '/engineering?project=garage-controller');
    await settled(page);
    await expectDialogBelowHeader(page);
    const dialog = page.locator('#project-details');
    const [crumb, panel] = await Promise.all([previousLink(page).boundingBox(), dialog.boundingBox()]);
    expect(crumb!.y + crumb!.height).toBeLessThanOrEqual(panel!.y);
    expect(panel!.y + panel!.height).toBeLessThanOrEqual(viewport.height);
    const length = await page.evaluate(() => history.length);

    await previousLink(page).click();
    await expect(page.getByRole('dialog', { name: 'Garage door controller' })).toBeVisible();
    await expect(previousLink(page)).toHaveAccessibleName('Forward to Trace');
    await expect(previousLink(page)).toHaveAttribute('data-direction', 'forward');
    await settled(page);
    await expectDialogBelowHeader(page);
    await previousLink(page).click();
    await expect(page.getByRole('dialog', { name: 'Trace' })).toBeVisible();
    await expect(previousLink(page)).toHaveAccessibleName('Back to Garage door controller');
    await settled(page);
    await expectDialogBelowHeader(page);
    expect(await page.evaluate(() => history.length)).toBe(length);
  });
}

for (const { device, emulation } of DEVICES) test.describe(`on ${device}`, () => {
  test.use(emulation);

  for (const { gallery, tile, link, destination } of [
    { gallery: '/engineering', tile: '#project-porous-structure-tools', link: 'Optical inspection', destination: '#optical-inspection-page' },
    { gallery: '/programming', tile: '#project-inspection-software', link: 'How the software works', destination: '#machine-vision-page' },
  ]) test(`returns to an open project in the scrolled ${gallery} gallery`, async ({ page }) => {
    await gotoRouted(page, gallery);
    await waitForStableBox(page.locator(tile));
    await page.evaluate(() => window.scrollTo(0, 150));
    await activateHexTile(page, tile);
    await expectDialogBelowHeader(page);
    const before = await scrollPosition(page);
    expect(before).toBeGreaterThan(0);
    await page.locator('#project-details').getByRole('link', { name: link }).click();
    await expect(page.locator(destination)).toBeVisible();
    await settled(page);
    await previousLink(page).click();
    await expect(page.locator('#project-details')).toBeVisible();
    await settled(page);
    await expectDialogBelowHeader(page);
    expect(await scrollPosition(page)).toBe(before);
  });

  test('returns to the scroll position it left', async ({ page }) => {
    const problems = recordProblems(page);
    await gotoRouted(page, '/engineering/open-tally');
    await scrollToEnd(page);
    const caseStudy = page.getByRole('link', { name: 'How the C# app works' });
    await caseStudy.evaluate(element => element.scrollIntoView({ block: 'center' }));
    const tally = await scrollPosition(page);
    expect(tally).toBeGreaterThan(0);
    await caseStudy.click();
    await expect(previousLink(page)).toHaveAccessibleName('Back to OpenTally hardware');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/programming$/);
    await settled(page);
    await previousLink(page).click();
    await expect(page.locator('#open-tally-page')).toBeVisible();
    await expect.poll(() => scrollPosition(page)).toBe(tally);

    await gotoRouted(page, '/engineering');
    await waitForStableBox(page.locator('#project-sony-remote'));
    const gallery = await scrollToEnd(page);
    expect(gallery).toBeGreaterThan(0);
    await followLinkTile(page, '#project-sony-remote');
    await expect(page.locator('#sony-remote-page')).toBeVisible();
    await settled(page);
    await previousLink(page).click();
    await expect(page.locator('#engineering-page')).toBeVisible();
    await settled(page);
    await expect.poll(() => scrollPosition(page)).toBe(gallery);
    expect(problems).toEqual([]);
  });
});

test('names Home, and a project that shares its name with this one', async ({ page }) => {
  await gotoRouted(page, '/');
  await expect(page.locator('#site-header')).toHaveCount(0);
  await waitForStableBox(page.locator('#engineering'));
  await activateHexTile(page, '#engineering');
  await expect(page).toHaveURL(/\/engineering$/);
  await expect(previousLink(page)).toHaveAccessibleName('Back to Home');
  await settled(page);
  await previousLink(page).click();
  await expect(page.locator('#landing-page')).toBeVisible();
  await expect(page.locator('#site-header')).toHaveCount(0);
  await gotoRouted(page, '/programming?project=open-tally');
  await page.getByRole('link', { name: 'How I built the lights' }).click();
  await expect(page.locator('#open-tally-page')).toBeVisible();
  await expect(previousLink(page)).toHaveText('OpenTally software');
});

test('falls back to the section without an earlier page', async ({ page }) => {
  await page.goto('/engineering/sony-remote');
  await expect(previousLink(page)).toHaveText('Engineering projects');
  await gotoRouted(page, '/programming/machine-vision');
  await expect(previousLink(page)).toHaveText('Software projects');
  await previousLink(page).click();
  await expect(page).toHaveURL(/\/programming$/);
  await expect(previousLink(page)).toHaveAccessibleName('Back to Machine vision for porous titanium');
  await page.reload();
  await expect(page.locator('#programming-page')).toBeVisible();
  await expect(previousLink(page)).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('#machine-vision-page')).toBeVisible();
  await settled(page);
  await expect(previousLink(page)).toHaveText('Software projects');
  await expect(previousLink(page)).toHaveAttribute('data-direction', 'back');
});

test('keeps history and scroll right around an in-page link', async ({ page }) => {
  const pageName = 'Simulating a circuit board before I build it';
  const followInPageLink = async () => {
    await page.getByRole('link', { name: 'more on that below' }).click();
    await expect(page).toHaveURL(/\/programming\/trace#why$/);
  };
  const tallyLink = page.getByRole('link', { name: 'OpenTally lights' });

  await test.step('the header link leads past the in-page entry', async () => {
    await gotoRouted(page, '/programming');
    await activateHexTile(page, '#project-trace');
    await page.getByRole('link', { name: 'How it simulates a board' }).click();
    await expect(page.locator('#trace-page')).toBeVisible();
    await expect(previousLink(page)).toHaveAccessibleName('Back to Trace');
    await settled(page);
    await followInPageLink();
    await previousLink(page).click();
    await expect(page).toHaveURL(/\/programming\?project=trace$/);
    await expect(previousLink(page)).toHaveAccessibleName(`Forward to ${pageName}`);
  });

  await test.step('Back returns to the position left after the in-page link', async () => {
    await gotoRouted(page, '/programming/trace');
    await followInPageLink();
    await tallyLink.evaluate(element => element.scrollIntoView({ block: 'center' }));
    const left = await page.evaluate(() => Math.round(window.scrollY));
    expect(left).toBeGreaterThan(0);
    await tallyLink.click();
    await expect(page.locator('#open-tally-page')).toBeVisible();
    await settled(page);
    await page.goBack();
    await expect(page.locator('#trace-page')).toBeVisible();
    await settled(page);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(left);
  });

  await test.step('a step back over the in-page link is not carried into the next move', async () => {
    await gotoRouted(page, '/programming/trace');
    await followInPageLink();
    await page.goBack();
    await expect(page).toHaveURL(/\/programming\/trace$/);
    await tallyLink.click();
    await expect(page.locator('#open-tally-page')).toBeVisible();
    await expect(previousLink(page)).toHaveAccessibleName(`Back to ${pageName}`);
  });
});

test('skips the address a redirect replaced', async ({ page }) => {
  await gotoRouted(page, '/film');
  await page.evaluate(() => { void (window as unknown as { next: { router: { push: (url: string) => Promise<boolean> } } }).next.router.push('/engineering?project=optical-inspection'); });
  await expect(page).toHaveURL(/\/engineering\/optical-inspection$/);
  await expect(page.locator('#optical-inspection-page')).toBeVisible();
  await settled(page);
  await expect(previousLink(page)).toHaveText('Film portfolio');
  await previousLink(page).click();
  await expect(page).toHaveURL(/\/film$/);
});

for (const [name, press] of [
  ['double click', (page: Page) => previousLink(page).dblclick()],
  ['pair of quick taps', (page: Page) => previousLink(page).evaluate((element: HTMLElement) => { element.click(); setTimeout(() => element.click(), 120); })],
] as const) test(`a ${name} moves one page`, async ({ page }) => {
  await gotoRouted(page, '/programming?project=inspection-software');
  await page.getByRole('link', { name: 'How the software works' }).click();
  await expect(page.locator('#machine-vision-page')).toBeVisible();
  await settled(page);
  await page.getByRole('link', { name: 'See how the fixture was built' }).click();
  await expect(page.locator('#optical-inspection-page')).toBeVisible();
  await settled(page);
  await press(page);
  // The label changes only when the page swaps, after every queued move. The URL check catches a second click that went one page too far.
  await expect(previousLink(page)).toHaveAccessibleName('Forward to Optical inspection');
  await expect(page).toHaveURL(/\/programming\/machine-vision$/);
});

test('rapid browser Back keeps the right target', async ({ page }) => {
  await gotoRouted(page, '/engineering');
  await waitForStableBox(page.locator('#project-open-tally'));
  await followLinkTile(page, '#project-open-tally');
  await expect(page.locator('#open-tally-page')).toBeVisible();
  await settled(page);
  await page.getByRole('link', { name: 'How the C# app works' }).click();
  await expect(page.getByRole('dialog', { name: 'OpenTally' })).toBeVisible();
  await settled(page);
  await page.evaluate(() => { history.back(); setTimeout(() => history.back(), 120); });
  await expect(page).toHaveURL(/\/engineering$/);
  await expect(page.locator('#engineering-page')).toBeVisible();
  await settled(page);
  await expect(previousLink(page)).toHaveAccessibleName('Forward to OpenTally');
  await previousLink(page).click();
  await expect(page).toHaveURL(/\/programming\?project=open-tally$/);
  await expect(page.getByRole('dialog', { name: 'OpenTally' })).toBeVisible();
});

test('switches between white and black text with the page behind it', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/engineering');
  const titleShadow = await page.locator('#project-open-tally [data-hex-text="title"]').evaluate(element => getComputedStyle(element).textShadow);
  await page.goto('/engineering/open-tally');
  await expect(previousLink(page)).toHaveAttribute('data-variant', 'light');
  await expect(previousLink(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect.poll(() => shadowOf(page)).toContain('rgba(0, 0, 0,');
  expect(shadowAlphas(await shadowOf(page))).toEqual(shadowAlphas(titleShadow));
  await page.evaluate(() => window.scrollTo(0, 330));
  await expect(previousLink(page)).toHaveAttribute('data-variant', 'dark');
  await expect(previousLink(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect.poll(() => shadowOf(page)).toContain('rgba(255, 255, 255,');
  expect(shadowAlphas(await shadowOf(page))).toEqual(shadowAlphas(titleShadow));
  // Here the white sheet starts under the end of the link, and most of the link is over the dark video.
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(previousLink(page)).toHaveAttribute('data-variant', 'light');
});

test('opens in a new tab on a modified click and hides from print', async ({ page, context }) => {
  await gotoRouted(page, '/engineering/open-tally');
  const [tab] = await Promise.all([context.waitForEvent('page'), previousLink(page).click({ modifiers: ['ControlOrMeta'] })]);
  await expect(tab).toHaveURL(/\/engineering$/);
  await expect(page).toHaveURL(/\/engineering\/open-tally$/);
  await page.emulateMedia({ media: 'print' });
  await expect(previousLink(page)).toBeHidden();
});

test('keeps tiles and metric panels clear of the header on phones', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await stubServers(page);
  await gotoRouted(page, '/');
  expect((await page.locator('#landing-grid').boundingBox())!.y).toBeLessThan(20);
  await waitForStableBox(page.locator('#server'));
  await activateHexTile(page, '#server');
  await expect(page).toHaveURL(/\/server$/);
  await expect(previousLink(page)).toHaveAccessibleName('Back to Home');
  const first = page.locator('#server-Atlas');
  await waitForStableBox(first);
  const [crumb, tile] = await Promise.all([previousLink(page).boundingBox(), first.boundingBox()]);
  expect(tile!.y).toBeGreaterThanOrEqual(crumb!.y + crumb!.height);
  // Phones clip this box, so it must reach the screen edges or it cuts the tiles' shadows.
  expect(await page.locator('#page-content').boundingBox()).toMatchObject({ x: 0, width: PHONE.width });
  await activateHexTile(page, '#server-Atlas');
  await expect(page.locator('#server-details')).toBeVisible();
  await expect(previousLink(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(previousLink(page)).toBeVisible();
  await page.locator('#home-hex-link').click();
  await expect(page.locator('#landing-page')).toBeVisible();
  await settled(page);
  await expect(page.locator('#site-header')).toHaveCount(0);
  expect((await page.locator('#landing-grid').boundingBox())!.y).toBeLessThan(20);
});

for (const tool of ['prng-tests', 'chrome-sign-builder']) {
  test(`${tool} links back to the software projects`, async ({ page }) => {
    await page.goto(`/pub/${tool}.html`);
    await previousLink(page).click();
    await expect(page).toHaveURL(/\/programming$/);
  });
}
