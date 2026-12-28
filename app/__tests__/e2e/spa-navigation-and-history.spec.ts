import { test, expect } from '@playwright/test';
import { activateHexTile, stubServers, waitForStableBox } from './support/hex';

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
  const routes = ['/', '/server', '/running', '/film', '/resume', '/programming', '/programming/machine-vision', '/engineering', '/engineering/optical-inspection', '/placeholder', '/nonexistent-404', '/pub/prng-tests.html', '/pub/chrome-sign-builder.html'];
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
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(Math.min(before, homeScrollRange), 0);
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
