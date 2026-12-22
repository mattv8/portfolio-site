import { expect, test } from '@playwright/test';

test('home badge adapts to a light surface', async ({ page }) => {
  await page.goto('/engineering');
  const badge = page.locator('#home-hex-link');
  await expect(badge).toHaveAttribute('data-variant', 'light');
  await page.evaluate(() => {
    const surface = document.createElement('div');
    surface.id = 'test-light-surface';
    Object.assign(surface.style, {
      position: 'fixed', inset: '0', backgroundColor: 'rgb(240, 240, 240)', zIndex: '50',
    });
    document.body.append(surface);
    window.dispatchEvent(new Event('scroll'));
  });
  await expect(badge).toHaveAttribute('data-variant', 'dark');
  await expect.poll(() => badge.locator('img').evaluate(image => getComputedStyle(image).filter)).toMatch(/invert\(0\)/);
});
