import { expect, test } from '@playwright/test';
import resume from '../fixtures/resume.sample.json';
import { mockTurnstile } from './support/turnstile';

test('landing tile faces at desktop size', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { Math.random = () => 0.1; });
  await page.goto('/');
  await page.addStyleTag({ content: '#bgvideo { visibility: hidden !important; }' });
  await page.evaluate(() => document.fonts.ready);
  const grid = page.locator('#landing-grid');
  await expect(grid.locator('.hex')).toHaveCount(7);
  await expect.poll(() => grid.locator('.hex_inner').evaluateAll(elements =>
    elements.filter(element => getComputedStyle(element).backgroundImage !== 'none').length,
  )).toBe(7);
  await expect.poll(() => grid.locator('[data-hex-text]:visible:not([data-hex-text-fitted])').count()).toBe(0);
  await expect(grid).toHaveScreenshot('landing-grid-desktop.png', { animations: 'disabled', maxDiffPixelRatio: 0.01 });
});

test('threshold demo at mobile size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/programming/machine-vision');
  await page.addStyleTag({ content: '#bgvideo { visibility: hidden !important; }' });
  await page.evaluate(() => document.fonts.ready);
  const demo = page.locator('#threshold-demo');
  await expect(demo).toBeVisible();
  await expect.poll(() => demo.locator('canvas').evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext('2d')?.getImageData(0, 0, 1, 1).data[3],
  )).toBe(255);
  await expect(demo).toHaveScreenshot('threshold-demo-mobile.png', { animations: 'disabled', maxDiffPixelRatio: 0.01 });
});

test('unlocked resume print layout', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockTurnstile(page);
  await page.route('**/api/resume', route => route.fulfill({ json: { data: resume } }));
  await page.goto('/resume');
  await page.getByRole('button', { name: 'View full resume' }).click();
  await page.getByRole('button', { name: 'Complete test challenge' }).click();
  await expect(page.getByRole('heading', { name: 'Professional Experience' })).toBeFocused();
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#resume-page')).toHaveScreenshot('resume-unlocked-print.png', { animations: 'disabled', maxDiffPixelRatio: 0.01 });
});
