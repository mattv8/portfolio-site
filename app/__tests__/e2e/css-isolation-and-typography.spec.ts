import { test, expect } from '@playwright/test';
import { unlockFilmResume } from './support/film-resume';

test('running styles do not resize server status tiles', async ({ page }) => {
  await page.route('**/api/servers**', async route => {
    const host = 'Atlas';
    const server = { host, status: 'running', cpu: 0.2, mem: 4, maxmem: 8, disk: 40, maxdisk: 100, uptime: 86400, uptimeHR: '1d 0h 0m' };
    const data = new URL(route.request().url()).pathname.endsWith('/availability') ? { Atlas: { host, availability: 0.999 } } : { servers: [server, { ...server, host: 'Boreas', status: 'stopped' }], source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  await expect(page.locator('#running-grid .hex')).toHaveCount(18);
  await page.locator('#home-hex-link').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#landing-page')).toBeVisible();
  const button = page.locator('#server .hex_button');
  await button.hover();
  await expect(page.locator('#server')).toHaveClass(/flipped/);
  await button.click();
  await expect(page).toHaveURL(/\/server$/);
  await expect(page.locator('#server-Atlas')).toHaveClass(/statusRunning/);
  await expect(page.locator('#server-Boreas')).toHaveClass(/statusStopped/);
  expect((await page.locator('#server-Atlas').boundingBox())!.width).toBeCloseTo(200, 0);
});

test('film and landing typography remain isolated', async ({ page }) => {
  await unlockFilmResume(page);
  const sizes = await page.locator('#film').evaluate(root => ({ small: getComputedStyle(root.querySelector('[class*="small"]')!).fontSize, normal: getComputedStyle(root.querySelector('p')!).fontSize }));
  expect(sizes).toEqual({ small: '12px', normal: '14px' });
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#landing-page')).toBeVisible();
  expect(await page.locator('body').evaluate(el => getComputedStyle(el).marginTop)).toBe('8px');
  expect(await page.locator('#resume .inner-title').evaluate(el => getComputedStyle(el).fontWeight)).toBe('700');
  expect(await page.locator('#resume [data-hex-text="back"]').evaluate(el => getComputedStyle(el).fontStyle)).toBe('normal');
  await page.locator('#engineering .hex_button').hover();
  await expect(page.locator('#engineering')).toHaveClass(/flipped/);
  await page.locator('#engineering .hex_button').click();
  await expect(page).toHaveURL(/\/engineering$/);
  const heading = page.locator('#engineering-intro h1');
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(el => getComputedStyle(el).fontFamily)).not.toMatch(/Calibri/i);
});

test('landing typography and engineering route defaults', async ({ page }) => {
  await page.goto('/');
  expect(await page.locator('body').evaluate(el => getComputedStyle(el).marginTop)).toBe('8px');
  expect(await page.locator('#resume [data-hex-text="back"]').evaluate(el => getComputedStyle(el).fontStyle)).toBe('normal');
  await page.locator('#engineering .hex_button').hover();
  await expect(page.locator('#engineering')).toHaveClass(/flipped/);
  await page.locator('#engineering .hex_button').click();
  await expect(page).toHaveURL(/\/engineering$/);
  const heading = page.locator('#engineering-intro h1');
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(el => getComputedStyle(el).fontFamily)).not.toMatch(/Calibri/i);
});

test('hex titles have bold computed weight', async ({ page }) => {
  await page.goto('/');
  expect(await page.locator('#resume .inner-title').evaluate(el => getComputedStyle(el).fontWeight)).toBe('700');
});
