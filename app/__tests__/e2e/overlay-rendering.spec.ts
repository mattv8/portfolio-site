import { expect, test, type Page } from '@playwright/test';
import { activateHexTile, stubServers, waitForStableBox } from './support/hex';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const overlays = [
  { name: 'running', path: '/running', tile: '#activity-sample-01', dialog: '#activity-details', charts: 4 },
  { name: 'server', path: '/server', tile: '#server-Atlas', dialog: '#server-details', charts: 3 },
];

async function openOverlay(page: Page, overlay: typeof overlays[number]) {
  if (overlay.name === 'server') await stubServers(page);
  await page.goto(overlay.path);
  await activateHexTile(page, overlay.tile);
  const dialog = page.locator(overlay.dialog);
  await waitForStableBox(dialog);
  return dialog;
}

test('records server panel and close control at short desktop height', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  const dialog = await openOverlay(page, overlays[1]);
  const close = dialog.getByRole('button', { name: 'Close panel' });
  const panel = await dialog.boundingBox();
  const button = await close.boundingBox();
  expect(panel).not.toBeNull();
  expect(button).not.toBeNull();
  expect(panel!.y).toBeGreaterThanOrEqual(0);
  expect(button!.x).toBeGreaterThanOrEqual(panel!.x);
  expect(button!.x + button!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
  expect(button!.y).toBeGreaterThanOrEqual(panel!.y);
  expect(button!.y + button!.height).toBeLessThanOrEqual(320);
  await testInfo.attach('short-server-panel.json', {
    body: JSON.stringify({ viewport: page.viewportSize(), panel, button }),
    contentType: 'application/json',
  });
});

for (const overlay of overlays) {
  test(`${overlay.name} overlay keeps its header full-width and content keyboard-scrollable`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const dialog = await openOverlay(page, overlay);
    const scroll = dialog.locator('[data-dialog-scroll]');
    const header = dialog.locator('[data-dialog-header]');
    const dimensions = await scroll.evaluate(element => ({
      gutter: (element as HTMLElement).offsetWidth - element.clientWidth,
      overflowing: element.scrollHeight > element.clientHeight,
    }));
    expect(dimensions.overflowing).toBe(true);
    expect(dimensions.gutter).toBeGreaterThan(0);
    const [dialogBox, headerBox] = await Promise.all([dialog.boundingBox(), header.boundingBox()]);
    expect(dialogBox).not.toBeNull();
    expect(headerBox).not.toBeNull();
    expect(Math.abs(dialogBox!.width - headerBox!.width)).toBeLessThan(1);
    await expect(page.locator(overlay.tile)).toHaveCSS('transform', /^matrix\(/);

    const close = dialog.getByRole('button', { name: 'Close panel' });
    await close.focus();
    await page.keyboard.press('Tab');
    await expect(scroll).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  });

  for (const deviceScaleFactor of [1, 2]) {
    test.describe(`${overlay.name} at ${deviceScaleFactor}x`, () => {
      test.use({ deviceScaleFactor, viewport: { width: 1440, height: 900 } });

      test('chart bitmaps match their rendered dimensions', async ({ page }) => {
        const dialog = await openOverlay(page, overlay);
        const canvases = dialog.locator('canvas');
        await expect(canvases).toHaveCount(overlay.charts);
        await expect.poll(() => canvases.evaluateAll(elements => elements.every(element => {
          const canvas = element as HTMLCanvasElement;
          const rect = canvas.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 &&
            Math.abs(canvas.width - rect.width * window.devicePixelRatio) < 0.1 &&
            Math.abs(canvas.height - rect.height * window.devicePixelRatio) < 0.1;
        }))).toBe(true);
      });
    });
  }
}
