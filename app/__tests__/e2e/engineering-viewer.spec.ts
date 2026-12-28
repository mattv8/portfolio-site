import { expect, test } from '@playwright/test';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

test('the viewer import can remain pending before its GLB is requested', async ({ page }) => {
  await page.goto('/engineering?project=surface-stands');
  const dialog = page.getByRole('dialog', { name: 'Laptop stands' });
  await expect(dialog.getByRole('button', { name: '3D model' })).toBeVisible();
  let release!: () => void;
  let viewerRequested!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const requested = new Promise<void>(resolve => { viewerRequested = resolve; });
  let glbRequested = false;
  await page.route('**/*.glb', route => {
    glbRequested = true;
    return route.continue();
  });
  await page.route('**/_next/static/chunks/*.js', async route => {
    const response = await route.fetch();
    const body = await response.body();
    if (body.includes(Buffer.from('data-model-viewer'))) {
      viewerRequested();
      await gate;
    }
    await route.fulfill({ response, body });
  });
  await dialog.getByRole('button', { name: '3D model' }).focus();
  await page.keyboard.press('Enter');
  try {
    await requested;
    await expect(dialog.getByRole('status')).toContainText('Loading 3D model');
    await expect(dialog.locator('[data-model-viewer]')).toHaveCount(0);
    expect(glbRequested).toBe(false);
    await dialog.getByRole('button', { name: 'Photos' }).focus();
  } finally {
    release();
  }
  await expect(dialog.locator('[data-model-viewer]')).toBeVisible();
  await expect(dialog.locator('[data-model-controls]')).toBeVisible();
  await expect(dialog.locator('[data-model-viewer]')).toBeFocused();
  expect(glbRequested).toBe(true);
});

test('a delayed GLB loads with WebGL and keyboard controls', async ({ page }) => {
  let release!: () => void;
  let requested!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const requestStarted = new Promise<void>(resolve => { requested = resolve; });
  await page.route('**/assets/models/stand.glb', async route => {
    requested();
    await gate;
    await route.continue();
  });
  await page.goto('/engineering?project=surface-stands');
  const dialog = page.getByRole('dialog', { name: 'Laptop stands' });
  await dialog.getByRole('button', { name: '3D model' }).focus();
  await page.keyboard.press('Enter');
  try {
    await requestStarted;
    await expect(dialog.getByRole('status')).toContainText('Loading 3D model');
    expect(await dialog.locator('[data-model-viewer]').evaluate(element =>
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })),
    )).toBe(false);
    await dialog.getByRole('button', { name: 'Photos' }).focus();
  } finally {
    release();
  }
  const canvas = dialog.locator('[data-model-viewer]');
  await expect(dialog.locator('[data-model-controls]')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Photos' })).toBeFocused();
  expect(await canvas.evaluate(element => !!(element as HTMLCanvasElement).getContext('webgl2'))).toBe(true);
  await canvas.focus();
  await expect(canvas).toBeFocused();
  expect(await canvas.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowRight', bubbles: true, cancelable: true,
  })))).toBe(false);
  await expect(dialog.getByRole('button', { name: 'Reset view' })).toBeVisible();
});

test('a failed model offers photos and consumes viewer keyboard controls', async ({ page }) => {
  await page.route('**/*.glb', route => route.abort());
  await page.goto('/engineering?project=surface-stands');
  const dialog = page.getByRole('dialog', { name: 'Laptop stands' });
  await dialog.getByRole('button', { name: '3D model' }).click();
  const fallback = dialog.getByRole('button', { name: 'Show photos' });
  await expect(fallback).toBeVisible();
  const canvas = dialog.locator('[data-model-viewer]');
  await canvas.focus();
  await expect(canvas).toBeFocused();
  expect(await canvas.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Home', bubbles: true, cancelable: true,
  })))).toBe(false);
  await fallback.click();
  await expect(dialog.getByRole('button', { name: 'Photos' })).toBeFocused();
  await expect(canvas).toHaveCount(0);
});

test('switching to photos while a GLB is pending leaves the viewer unmounted', async ({ page }) => {
  await page.addInitScript(() => {
    const OriginalResizeObserver = window.ResizeObserver;
    const counts = { viewerDisconnects: 0 };
    (window as typeof window & { viewerObserverCounts?: typeof counts }).viewerObserverCounts = counts;
    window.ResizeObserver = class extends OriginalResizeObserver {
      private observesViewer = false;
      observe(target: Element, options?: ResizeObserverOptions) {
        if (target.matches('[data-model-viewer]')) this.observesViewer = true;
        super.observe(target, options);
      }
      disconnect() {
        if (this.observesViewer) counts.viewerDisconnects++;
        super.disconnect();
      }
    };
  });
  let release!: () => void;
  let requested!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const requestStarted = new Promise<void>(resolve => { requested = resolve; });
  await page.route('**/assets/models/stand.glb', async route => {
    requested();
    await gate;
    await route.continue();
  });
  await page.goto('/engineering?project=surface-stands');
  const dialog = page.getByRole('dialog', { name: 'Laptop stands' });
  await dialog.getByRole('button', { name: '3D model' }).click();
  const response = page.waitForResponse('**/assets/models/stand.glb');
  try {
    await requestStarted;
    await dialog.getByRole('button', { name: 'Photos' }).click();
    await expect(dialog.locator('[data-model-viewer]')).toHaveCount(0);
    expect(await page.evaluate(() =>
      (window as typeof window & { viewerObserverCounts?: { viewerDisconnects: number } }).viewerObserverCounts?.viewerDisconnects,
    )).toBe(1);
  } finally {
    release();
  }
  expect((await response).ok()).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Photos' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('[data-model-controls]')).toHaveCount(0);
});
