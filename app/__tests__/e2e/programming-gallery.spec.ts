import { expect, test, type Page } from '@playwright/test';
import { PROJECTS } from '../../lib/projects';
import { activateHexTile, expectDialogBelowHeader, waitForStableBox } from './support/hex';

async function openProject(page: Page, slug: string) {
  await activateHexTile(page, `#project-${slug}`);
}

for (const { width, height, columns } of [
  { width: 1440, height: 900, columns: 4 },
  { width: 1000, height: 900, columns: 2 },
  { width: 768, height: 1024, columns: 2 },
  { width: 375, height: 812, columns: 2 },
]) {
  test(`gallery and open panel fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/programming');
    const tiles = page.locator('#programming-grid .hex');
    await expect(tiles).toHaveCount(PROJECTS.length);
    await expect.poll(() => tiles.evaluateAll(elements =>
      new Set(elements.map(element => (element as HTMLElement).style.left)).size,
    )).toBe(columns);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await openProject(page, 'ragtime');
    const dialog = page.locator('#project-details');
    await expect(dialog).toBeVisible();
    await expect.poll(async () => {
      const box = await dialog.boundingBox();
      return box !== null && box.x >= -1 && box.y >= -1 &&
        box.x + box.width <= width + 1 && box.y + box.height <= height + 1;
    }).toBe(true);
    if (width <= 1000) {
      await expect.poll(async () => {
        const badge = await page.locator('#home-hex-link').boundingBox();
        const title = await dialog.locator('h1').evaluate(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const rect = range.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        });
        return badge !== null && (badge.x + badge.width <= title.x || title.x + title.width <= badge.x ||
          badge.y + badge.height <= title.y || title.y + title.height <= badge.y);
      }).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('deep links open known projects and ignore unknown projects', async ({ page }) => {
  await page.goto('/programming?project=peppy');
  await expect(page.locator('#project-details h1')).toHaveText('Peppy');
  await page.goto('/programming?project=nope');
  await expect(page.locator('#project-details')).toHaveCount(0);
});

test('a profile link outside an open project closes it without cancelling the click', async ({ page }) => {
  await page.goto('/programming?project=ragtime');
  await expect(page.locator('#project-details')).toBeVisible();
  const link = page.locator('#programming-profiles-nav a').first();
  const prevented = await link.evaluate(element => {
    const link = element as HTMLAnchorElement;
    link.href = '#profile-test';
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    return click.defaultPrevented;
  });
  expect(prevented).toBe(false);
  await expect(page.locator('#project-details')).toHaveCount(0);
});

test('an open engineering panel retains measurable bounds across viewport changes', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1400, height: 1200 });
  await page.goto('/engineering?project=surface-stands');
  const dialog = page.locator('#project-details');
  const close = dialog.getByRole('button', { name: 'Close panel' });
  const measurements = [];
  for (const viewport of [
    { width: 1400, height: 1200 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 1200, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await waitForStableBox(dialog);
    await expectDialogBelowHeader(page);
    const [panel, button] = await Promise.all([dialog.boundingBox(), close.boundingBox()]);
    expect(panel).not.toBeNull();
    expect(button).not.toBeNull();
    expect(Math.abs(panel!.x + panel!.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(button!.x).toBeGreaterThanOrEqual(panel!.x);
    expect(button!.x + button!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
    expect(button!.y).toBeGreaterThanOrEqual(panel!.y);
    expect(button!.y + button!.height).toBeLessThanOrEqual(panel!.y + panel!.height);
    measurements.push({ viewport, panel, button });
  }
  await testInfo.attach('resized-panel.json', { body: JSON.stringify(measurements), contentType: 'application/json' });
  expect(measurements[4].panel!.width).toBeCloseTo(measurements[1].panel!.width, 0);
});

test('navigation wraps through Trace and exposes its internal engineering link', async ({ page }) => {
  await page.goto('/programming?project=ragtime');
  const dialog = page.locator('#project-details');
  await dialog.getByRole('button', { name: /previous.*trace/i }).click();
  await expect(dialog.locator('h1')).toHaveText('Trace');
  const link = dialog.getByRole('link', { name: 'Garage door controller' });
  await expect(link).toHaveAttribute('href', '/engineering?project=garage-controller');
  await expect(link).not.toHaveAttribute('target');
  await dialog.getByRole('button', { name: /next.*ragtime/i }).click();
  await expect(dialog.locator('h1')).toHaveText('RAGtime');
});

test('landing Programming tile navigates to the gallery', async ({ page }) => {
  await page.goto('/');
  const tile = page.locator('#programming');
  await tile.locator('.hex_button').hover();
  await expect(tile).toHaveClass(/flipped/);
  await tile.locator('.hex_button').click();
  await expect(page).toHaveURL(/\/programming$/);
  await expect(page.locator('#programming-header h1')).toHaveText('Software projects');
});

test('project navigation updates the URL without a page transition and restores focus', async ({ page }) => {
  await page.goto('/programming');
  await page.locator('#page-content').evaluate(element => {
    const states: string[] = [];
    (window as Window & { galleryTransitionStates?: string[] }).galleryTransitionStates = states;
    new MutationObserver(() => {
      states.push(element.getAttribute('data-transition-state') ?? '');
    }).observe(element, { attributes: true, attributeFilter: ['data-transition-state'] });
  });
  await openProject(page, 'ragtime');
  const dialog = page.locator('#project-details');
  await expect(dialog.locator('h1')).toHaveText('RAGtime');
  await expect(page).toHaveURL(/\/programming\?project=ragtime$/);
  await dialog.getByRole('button', { name: /next.*peppy/i }).click();
  await expect(dialog.locator('h1')).toHaveText('Peppy');
  await expect(page).toHaveURL(/\/programming\?project=peppy$/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/programming$/);
  await expect(page.locator('#project-peppy .hex_button')).toBeFocused();
  expect(await page.evaluate(() => (window as Window & { galleryTransitionStates?: string[] }).galleryTransitionStates)).not.toContain('out');
});

test('mobile next navigation scrolls the dialog back to its title', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/programming?project=ragtime');
  const dialog = page.locator('#project-details');
  const scroll = dialog.locator('[data-dialog-scroll]');
  await scroll.evaluate(element => { element.scrollTop = 600; });
  expect(await scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await dialog.getByRole('button', { name: /next.*peppy/i }).click();
  await expect(dialog.locator('h1')).toHaveText('Peppy');
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(0);
});

test.describe('mobile cross-page dialogs', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  async function swipeUp(page: Page, x: number) {
    // A programmatic scrollTop change would miss swipes intercepted by the page.
    const cdp = await page.context().newCDPSession(page);
    const { height } = page.viewportSize()!;
    for (let step = 0; step <= 10; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: step === 0 ? 'touchStart' : 'touchMove',
        touchPoints: [{ x, y: height * (0.7 - step * 0.04) }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }

  test('a swipe scrolls the software project after following a hardware link', async ({ page }) => {
    await page.goto('/engineering/open-tally');
    const link = page.getByRole('link', { name: 'How the C# app works' });
    await link.evaluate(element => element.scrollIntoView({ block: 'center' }));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await link.tap();
    await expect(page).toHaveURL(/\/programming\?project=open-tally$/);
    const dialog = page.locator('#project-details');
    await waitForStableBox(dialog);
    const box = (await dialog.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y - Math.max(64, 0.08 * viewport.height))).toBeLessThan(2);
    expect(Math.abs(box.y + box.height - (viewport.height - 10))).toBeLessThan(2);
    const close = dialog.getByRole('button', { name: 'Close panel' });
    await expect(close).toBeFocused();

    const scroll = dialog.locator('[data-dialog-scroll]');
    await swipeUp(page, viewport.width / 2);
    const next = dialog.getByRole('button', { name: /next.*inspection software/i });
    await expect(next).toBeInViewport();
    await swipeUp(page, box.x / 2);
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
    await next.tap();
    await expect(dialog.locator('h1')).toHaveText('Inspection Software');
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(0);
    await close.tap();
    await expect(dialog).toHaveCount(0);
    await waitForStableBox(page.locator('#project-inspection-software'));
    await swipeUp(page, box.x / 2);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test('the engineering panel fits after following a software link', async ({ page }) => {
    await page.goto('/programming?project=trace');
    const dialog = page.locator('#project-details');
    await waitForStableBox(dialog);
    await dialog.getByRole('link', { name: 'Garage door controller' }).tap();
    await expect(page).toHaveURL(/\/engineering\?project=garage-controller$/);
    await expect(dialog.locator('h1')).toHaveText('Garage door controller');
    await waitForStableBox(dialog);
    const box = (await dialog.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(Math.abs(box.y - Math.max(64, 0.08 * viewport.height))).toBeLessThan(2);
    expect(box.x).toBeGreaterThanOrEqual(-2);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 2);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 2);
  });
});

test('all tile images and case-study screenshots load', async ({ page }) => {
  await page.goto('/programming');
  for (const project of PROJECTS) {
    const tile = page.locator(`#project-${project.slug} .hex_inner`);
    await expect(tile).toHaveCSS('background-image', new RegExp(project.tileImage.split('/').pop()!));
  }
  const sources = PROJECTS.flatMap(project => [project.tileImage, ...project.screenshots.map(image => image.src)]);
  const results = await page.evaluate(async urls => Promise.all(urls.map(src => new Promise<{ src: string; width: number }>(resolve => {
    const image = new Image();
    image.onload = () => resolve({ src, width: image.naturalWidth });
    image.onerror = () => resolve({ src, width: 0 });
    image.src = src;
  }))), sources);
  for (const result of results) expect(result.width, result.src).toBeGreaterThan(0);

  for (const project of PROJECTS) {
    await page.goto(`/programming?project=${project.slug}`);
    const dialog = page.locator('#project-details');
    await expect(dialog.locator('h1')).toHaveText(project.name);
    const screenshot = dialog.locator('img').first();
    await expect(screenshot).toBeVisible();
    await expect.poll(() => screenshot.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  }
});
