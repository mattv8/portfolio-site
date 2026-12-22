import { test, expect, type Page } from '@playwright/test';

async function stubServers(page: Page) {
  await page.route('**/api/servers**', async route => {
    const url = new URL(route.request().url());
    const servers = ['Atlas', 'Boreas'].map((host, i) => ({ host, status: i ? 'stopped' : 'running', cpu: 0.2, mem: 4, maxmem: 8, disk: 40, maxdisk: 100, uptime: 86400, uptimeHR: '1d 0h 0m' }));
    const point = [{ timestamp: '2026-01-01T00:00:00Z', value: 0.2 }];
    const data = url.pathname.endsWith('/availability') ? { Atlas: { host: 'Atlas', availability: 0.999 } } : url.pathname.endsWith('/chart') ? { cpu: point, mempercent: point, diskpercent: point } : { servers, source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
}

async function activate(page: Page, id: string) {
  const button = page.locator(`#${id} .hex_button`);
  await button.hover();
  await expect(page.locator(`#${id}`)).toHaveClass(/flipped/);
  await button.click();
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
  const routes = ['/', '/server', '/running', '/film', '/resume', '/programming', '/programming/machine-vision', '/engineering', '/engineering/optical-inspection', '/placeholder', '/nonexistent-404', '/pub/prng-tests.html', '/pub/chrome-sign-builder.html'];
  for (const route of routes) {
    await page.goto(route);
    const badge = page.locator('#home-hex-link');
    await expect(badge).toHaveCount(route === '/' ? 0 : 1);
    if (route !== '/') await expect(badge).toBeVisible();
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
  await activate(page, 'server');
  await expect(page).toHaveURL(/\/server$/);
  await expect(page.locator('#server-page')).toBeVisible();
  await page.locator('#home-hex-link').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#landing-page')).toBeVisible();
});

test('back from server restores the page transition state to in', async ({ page }) => {
  await stubServers(page);
  await page.goto('/');
  await activate(page, 'server');
  await expect(page).toHaveURL(/\/server$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#landing-page')).toBeVisible();
  await expect(page.locator('#page-content')).toHaveAttribute('data-transition-state', 'in');
});

test('history navigation preserves the video and does not push entries', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#bgvideo')).toHaveCount(1);
  await page.evaluate(() => { (window as Window & { savedVideo?: Element | null }).savedVideo = document.querySelector('#bgvideo'); });
  await activate(page, 'film');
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

test('popstate does not grow history or replace the background video', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#bgvideo')).toHaveCount(1);
  await page.evaluate(() => { (window as Window & { savedVideo?: Element | null }).savedVideo = document.querySelector('#bgvideo'); });
  await activate(page, 'film');
  await expect(page).toHaveURL(/\/film$/);
  const length = await page.evaluate(() => history.length);
  for (const direction of ['back', 'forward', 'back'] as const) {
    await (direction === 'back' ? page.goBack() : page.goForward());
    await expect(page).toHaveURL(direction === 'back' ? /\/$/ : /\/film$/);
    expect(await page.evaluate(() => history.length)).toBe(length);
    expect(await page.evaluate(() => document.querySelector('#bgvideo') === (window as Window & { savedVideo?: Element | null }).savedVideo)).toBe(true);
  }
});

test('legacy routes and readiness retain HTTP contracts', async ({ request }) => {
  for (const [url, destination] of [['/?page=film&foo=bar', '/film'], ['/index.php?page=running&code=abc', '/running']]) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(destination);
  }
  const unknown = await request.get('/?page=nonexistent');
  expect(unknown.status()).toBe(200);
  expect(await unknown.text()).toContain('Under construction.');
  for (const url of ['/vault/', '/server.php']) expect((await request.get(url)).status()).toBe(410);
  const ready = await request.get('/api/health/ready');
  expect(ready.status()).toBe(200);
  expect(ready.headers()['cache-control']).toContain('no-store');
  expect(await ready.json()).toMatchObject({ status: 'ready', release: 'playwright-test' });
});
