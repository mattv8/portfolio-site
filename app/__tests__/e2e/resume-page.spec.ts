import { expect, test } from '@playwright/test';

for (const width of [1440, 1000, 375]) {
  test(`resume has no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/resume');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('print layout hides navigation and exposes project URLs', async ({ page }) => {
  await page.goto('/resume');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#bgvideo')).toBeHidden();
  await expect(page.locator('#home-hex-link')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toBeHidden();
  await expect(page.getByText('github.com/mattv8/ragtime', { exact: true })).toBeVisible();
  const contact = page.getByRole('link', { name: 'matt@visnovsky.us' });
  await expect(contact).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(contact).toHaveCSS('text-decoration-line', 'none');
  const heading = await page.locator('#resume-content h1').boundingBox();
  const card = await page.locator('#resume-content').boundingBox();
  expect(heading).not.toBeNull();
  expect(card).not.toBeNull();
  expect(Math.abs((heading!.x + heading!.width / 2) - (card!.x + card!.width / 2))).toBeLessThanOrEqual(2);
});

test('mobile project links and print button provide tall targets', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/resume');
  const targets = page.locator('#resume-portfolio h4 a, #resume-header button');
  expect(await targets.count()).toBe(8);
  for (const target of await targets.all()) {
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(24);
  }
});
