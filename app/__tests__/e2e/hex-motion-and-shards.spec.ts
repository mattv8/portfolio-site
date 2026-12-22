import { test, expect, type Page } from '@playwright/test';

async function flipAndActivate(page: Page, selector: string) {
  const tile = page.locator(selector);
  await tile.locator('button.hex_button').hover();
  await expect(tile).toHaveClass(/flipped/);
  await tile.locator('button.hex_button').click();
}

test('edge hover stays flipped with perspective and settles after leaving', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const tile = page.locator('#resume');
  await page.waitForTimeout(600);
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + 35, box.y + box.height / 2);
  await page.waitForTimeout(650);
  for (let sample = 0; sample < 5; sample++) {
    await expect(tile).toHaveClass(/flipped/);
    await page.waitForTimeout(100);
  }
  expect(await tile.locator('.hex_flipper').evaluate(element => getComputedStyle(element).transform)).toContain('matrix3d');
  await page.mouse.move(0, 0);
  await expect(tile).not.toHaveClass(/flipped|flipping|flip-back/, { timeout: 3000 });
});

test('hovering the logo-facing edge flips each tile once while the grid spreads', async ({ page }) => {
  test.setTimeout(60_000);
  const edgeInset = 8;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForTimeout(600);
  const logo = (await page.locator('#logo').boundingBox())!;
  for (const id of ['server', 'resume', 'programming', 'film', 'livestreaming', 'engineering']) {
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1200);
    const tile = page.locator(`#${id}`);
    const box = (await tile.boundingBox())!;
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const towardLogo = Math.atan2(logo.y + logo.height / 2 - center.y, logo.x + logo.width / 2 - center.x);
    const reach = box.height / 2 - edgeInset;
    const point = { x: center.x + Math.cos(towardLogo) * reach, y: center.y + Math.sin(towardLogo) * reach };
    await tile.evaluate(element => {
      const phases: string[] = [];
      new MutationObserver(() => {
        const phase = element.className.match(/flipping|flipped|flip-back/)?.[0] ?? 'idle';
        if (phases.at(-1) !== phase) phases.push(phase);
      }).observe(element, { attributes: true, attributeFilter: ['class'] });
      (window as Window & { phases?: string[] }).phases = phases;
    });
    await page.mouse.move(point.x, point.y);
    for (let step = 0; step < 30; step++) {
      await page.mouse.move(point.x + (step % 2 ? 2 : -2), point.y);
      await page.waitForTimeout(40);
    }
    expect(await page.evaluate(() => (window as Window & { phases?: string[] }).phases), id).toEqual(['flipping', 'flipped']);
  }
});

test('flip and crossfade still animate when the OS prefers reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForTimeout(600);
  await page.locator('#film .hex_button').hover();
  const flipper = page.locator('#film .hex_flipper');
  await expect(page.locator('#film')).toHaveClass(/flipped/);
  expect(await flipper.evaluate(element => getComputedStyle(element).transform)).toContain('matrix3d');
  expect(await flipper.evaluate(element => getComputedStyle(element).transitionDuration)).toBe('0.5s');
  await page.locator('#logo button').click();
  await expect(page.locator('.hex_bg_fade').first()).toHaveCSS('animation-duration', '0.5s');
});

test('shuffle keeps the current faces until the next artwork can crossfade', async ({ page }) => {
  await page.goto('/');
  const face = page.locator('#server .hex_inner');
  await expect(face).toHaveCSS('background-image', /\/assets\/images\/landing\//);
  const originalImage = await face.evaluate(element => getComputedStyle(element).backgroundImage);
  let releaseImages!: () => void;
  const imagesReleased = new Promise<void>((resolve) => { releaseImages = resolve; });
  const landingImages = '**/assets/images/landing/*';
  await page.route(landingImages, async (route) => {
    await imagesReleased;
    await route.continue();
  });
  const imageRequested = page.waitForRequest(landingImages);
  try {
    await page.locator('#logo button').click();
    await imageRequested;
    await expect(face).toHaveCSS('background-image', originalImage);
    await expect(page.locator('.hex_bg_fade')).toHaveCount(0);
  } finally {
    releaseImages();
  }

  await expect(page.locator('.hex_bg_fade').first()).toBeAttached();
  await expect(face).not.toHaveCSS('background-image', originalImage);
  await expect(page.locator('.hex_bg_fade')).toHaveCount(0, { timeout: 3000 });
});

for (const imageResult of ['success', 'failure'] as const) {
  test(`landing waits for its first artwork and handles image ${imageResult}`, async ({ page }) => {
    let releaseImages!: () => void;
    const imagesReleased = new Promise<void>((resolve) => { releaseImages = resolve; });
    const landingImages = '**/assets/images/landing/*';
    await page.route(landingImages, async (route) => {
      await imagesReleased;
      if (imageResult === 'failure') await route.abort();
      else await route.continue();
    });

    const imageRequested = page.waitForRequest(landingImages);
    const homelab = page.getByRole('button', { name: 'Homelab' });
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await imageRequested;
      await expect(page.locator('#landing-footer')).toBeVisible();
      await expect(homelab).toBeHidden();
    } finally {
      releaseImages();
    }

    await expect(homelab).toBeVisible();
    const face = page.locator('#server .hex_inner');
    if (imageResult === 'failure') {
      await expect(face).toHaveCSS('background-image', 'none');
      await expect(face).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    } else {
      await expect(face).toHaveCSS('background-image', /\/assets\/images\/landing\//);
    }
    await expect(page.locator('.hex_bg_fade')).toHaveCount(0);
  });
}

test('stalled landing images show fallbacks and appear when they finish', async ({ page }) => {
  await page.clock.install();
  let releaseImages!: () => void;
  const imagesReleased = new Promise<void>((resolve) => { releaseImages = resolve; });
  const landingImages = '**/assets/images/landing/*';
  await page.route(landingImages, async (route) => {
    await imagesReleased;
    await route.continue();
  });
  const imageRequested = page.waitForRequest(landingImages);
  const homelab = page.getByRole('button', { name: 'Homelab' });
  const face = page.locator('#server .hex_inner');
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await imageRequested;
    await expect(homelab).toBeHidden();
    await page.clock.fastForward(2000);
    await expect(homelab).toBeVisible();
    await expect(face).toHaveCSS('background-image', 'none');
    await expect(face).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  } finally {
    releaseImages();
  }
  await expect(face).toHaveCSS('background-image', /\/assets\/images\/landing\//);
});

test('titled and untitled dialogs have upper-right icon controls and close on outside click', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/servers**', async route => {
    const server = { host: 'Atlas', status: 'running', cpu: 0.2, mem: 4, maxmem: 8, disk: 40, maxdisk: 100, uptime: 86400, uptimeHR: '1d 0h 0m' };
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname.endsWith('/availability') ? {} : pathname.endsWith('/chart') ? { cpu: [], mempercent: [], diskpercent: [] } : { servers: [server], source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
  async function checkClose(panelSelector: string) {
    const panel = page.locator(panelSelector);
    const close = panel.locator('button[aria-label="Close panel"]');
    await expect(close.locator('svg')).toHaveCount(1);
    await page.waitForTimeout(700);
    const [closeBox, shellBox] = await Promise.all([close.boundingBox(), panel.locator('xpath=ancestor::*[contains(@class,"hex_dialog_shell")]').boundingBox()]);
    expect(closeBox).not.toBeNull();
    expect(shellBox).not.toBeNull();
    expect(closeBox!.x + closeBox!.width / 2).toBeGreaterThan(shellBox!.x + shellBox!.width * 0.75);
    expect(closeBox!.y).toBeLessThan(shellBox!.y + 80);
    return closeBox!;
  }
  await page.goto('/server');
  await flipAndActivate(page, '#server-Atlas');
  await checkClose('#server-details');
  await expect(page.locator('#server-details h1')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.mouse.click(20, 200);
  await expect(page.locator('#server-details')).toHaveCount(0);
});

test('engineering tile routes to projects and keyboard opens and closes a project', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await flipAndActivate(page, '#engineering');
  await expect(page).toHaveURL(/\/engineering$/);
  const project = page.locator('#project-open-tally .hex_button');
  await project.focus();
  await expect(page.locator('#project-open-tally')).toHaveClass(/flipped/);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'OpenTally' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close panel' })).toBeFocused();
  const thumbnails = dialog.getByRole('group', { name: 'Choose an image' }).getByRole('button');
  await thumbnails.nth(1).click();
  await expect(dialog.getByRole('link', { name: 'View full size' })).toHaveAttribute('href', /tally-meter\.webp$/);
  await page.keyboard.press('ArrowRight');
  await expect(thumbnails.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(project).toBeFocused();
});

test('optical inspection tile flips on first tap and navigates on second', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('/engineering');
  const tile = page.locator('#project-optical-inspection');
  const link = tile.getByRole('link', { name: 'Optical inspection, full project page' });
  await link.tap();
  await expect(tile).toHaveClass(/flipped/);
  await expect(page).toHaveURL(/\/engineering$/);
  await link.tap();
  await expect(page).toHaveURL(/\/engineering\/optical-inspection$/);
  await context.close();
});

test('running orange activity uses black text on its back and dialog', async ({ page }) => {
  const activity = {
    id: 'orange-run', date: '2026-01-01', time: '08:00', timestamp: '2026-01-01T08:00:00Z',
    distance: 3, duration: 1800, pace: 10, paceFormatted: '10:00', activityName: 'Morning Run',
    type: 'run', calories: 300,
    summary: { startTime: '08:00', activityDate: '2026-01-01', durationSeconds: 1800,
      durationFormatted: '30:00', distanceMeters: 4828, distanceMiles: 3, calories: 300,
      paceMinPerMile: 10, paceFormatted: '10:00' },
    chartData: null,
  };
  await page.route('**/api/running**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ json: pathname === '/api/running'
      ? { success: true, data: [activity], nextCursor: null, hasMore: false, lastCacheDate: '2026-01-01' }
      : { success: true, data: activity } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  const tile = page.locator('#activity-orange-run');
  await tile.locator('.hex_button').hover();
  await expect(tile).toHaveClass(/flipped/);
  const back = tile.locator('.inner-text-flipped');
  await expect(back).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(back.locator('[data-hex-text="back"]')).toHaveCSS('text-shadow', 'none');
  await tile.locator('.hex_button').click();
  const dialog = page.locator('#activity-details');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('h1')).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(dialog.locator('button[aria-label="Close panel"]')).toHaveCSS('color', 'rgb(0, 0, 0)');
});

for (const width of [1440, 1001, 1000, 990, 768, 390]) {
  test(`landing layout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const grid = page.locator('#landing-grid');
    await expect(grid.locator('.hex')).toHaveCount(7);
    if (width <= 1000) {
      await expect(grid.locator('.hex').first()).toHaveAttribute('id', 'logo');
      await expect.poll(async () => {
        const [logo, first, second] = await grid.locator('.hex').evaluateAll(tiles =>
          tiles.slice(0, 3).map(tile => ({ left: (tile as HTMLElement).style.left, top: parseFloat((tile as HTMLElement).style.top) })));
        return { firstBelowLogo: first.top > logo.top, firstInOtherColumn: first.left !== logo.left, secondInLogoColumn: second.left === logo.left };
      }).toEqual({ firstBelowLogo: true, firstInOtherColumn: true, secondInLogoColumn: true });
    } else {
      await expect(grid.locator('.hex').first()).toHaveAttribute('id', 'server');
      expect((await page.locator('#server').boundingBox())!.width).toBeCloseTo(275, 0);
    }
    for (const id of ['rounded-edges-10', 'rounded-edges-5', 'outline']) {
      await expect(page.locator(`#hex-filter-defs #${id}`)).toHaveCount(1);
    }
  });
}

test('rapid hover settles unflipped, squared tile survives resize, logo shuffles without fetch', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('#resume .hex_button').hover();
  await page.mouse.move(0, 0);
  await expect(page.locator('#resume')).not.toHaveClass(/flipped|flipping|flip-back/, { timeout: 3000 });
  const images = () => page.locator('#landing-grid .hex_inner').evaluateAll(els => els.map(el => (el as HTMLElement).style.backgroundImage));
  await expect.poll(async () => (await images()).filter(image => image.includes('/landing/')).length).toBe(6);
  const before = await images();
  let requests = 0;
  page.on('request', req => { if (['fetch', 'xhr'].includes(req.resourceType())) requests++; });
  await page.locator('#logo button').click();
  await expect.poll(images).not.toEqual(before);
  expect(requests).toBe(0);
});

test('About Me navigates to the resume page', async ({ page }) => {
  await page.goto('/');
  await flipAndActivate(page, '#resume');
  await expect(page).toHaveURL(/\/resume$/);
  await expect(page.locator('#resume-content')).toBeVisible();
});

test('server availability appears on flip and chart renders when squared', async ({ page }) => {
  let releaseAvailability = () => {};
  const availabilityReady = new Promise<void>(resolve => { releaseAvailability = resolve; });
  await page.route('**/api/servers**', async route => {
    const server = { host: 'Atlas', status: 'running', cpu: 0.2, mem: 4, maxmem: 8, disk: 40, maxdisk: 100, uptime: 86400, uptimeHR: '1d 0h 0m' };
    const point = [{ timestamp: '2026-01-01T00:00:00Z', value: 0.2 }];
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/availability')) await availabilityReady;
    const data = pathname.endsWith('/availability') ? { Atlas: { host: 'Atlas', availability: 0.999 } } : pathname.endsWith('/chart') ? { cpu: point, mempercent: point, diskpercent: point } : { servers: [server, { ...server, host: 'Boreas', status: 'stopped' }], source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/server');
  await expect(page.locator('#server-Atlas')).toHaveClass(/hex-loaded/);
  await page.locator('#server-Atlas button').hover();
  await expect(page.locator('#server-Atlas')).toHaveClass(/flipped/);
  await expect(page.locator('#server-Atlas .inner-text-flipped')).not.toContainText('Availability:');
  releaseAvailability();
  await expect(page.locator('#server-Atlas .inner-text-flipped')).toContainText('Availability: 99.90%');
  await expect(page.locator('#server-Atlas')).toHaveClass(/flipped/);
  await page.locator('#server-Atlas button').click();
  await expect(page.locator('#server-details canvas')).toHaveCount(3);
  await expect.poll(() => page.locator('#server-details canvas').first().evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeGreaterThan(0);
});

test('server grid starts at or below the top of the viewport at 1440px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/server');
  const grid = await page.locator('#server-grid').boundingBox();
  expect(grid).not.toBeNull();
  expect(grid!.y).toBeGreaterThanOrEqual(0);
});

test('hovering the logo never flips it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const logo = page.locator('#logo');
  await logo.locator('button.hex_button').hover();
  await page.waitForTimeout(600);
  await expect(logo).not.toHaveClass(/flipping|flipped/);
});

test('landing tiles are half the grid width plus gutter at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/');
  const [grid, tile] = await Promise.all([
    page.locator('#landing-grid').boundingBox(),
    page.locator('#landing-grid .hex').first().boundingBox(),
  ]);
  expect(grid).not.toBeNull();
  expect(tile).not.toBeNull();
  expect(Math.abs(tile!.width - (grid!.width + 20) / 2)).toBeLessThanOrEqual(2);
});

test('keyboard focus shows the outline and Enter opens the programming gallery', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const programmingButton = page.locator('#programming .hex_button');
  for (let i = 0; i < 30 && !(await programmingButton.evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(programmingButton).toBeFocused();
  await expect(programmingButton).toHaveCSS('filter', /outline/);
  await expect(page.locator('#programming')).toHaveClass(/flipped/);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/programming$/);
  await expect(page.locator('#programming-header h1')).toBeVisible();
});

test('squared server panel header uses the solid tile color, not a gradient', async ({ page }) => {
  await page.route('**/api/servers**', async route => {
    const server = { host: 'Atlas', status: 'running', cpu: 0.2, mem: 4, maxmem: 8, disk: 40, maxdisk: 100, uptime: 86400, uptimeHR: '1d 0h 0m' };
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname.endsWith('/availability') ? { Atlas: { host: 'Atlas', availability: 0.999 } } : pathname.endsWith('/chart') ? { cpu: [], mempercent: [], diskpercent: [] } : { servers: [server], source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/server');
  await flipAndActivate(page, '#server-Atlas');
  const header = page.locator('#server-details h1');
  await expect(header).toBeVisible();
  expect(await header.evaluate(el => getComputedStyle(el).backgroundImage)).toBe('none');
});

test('running content does not jump when load more pins the overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/running');
  const tiles = page.locator('#running-grid .hex');
  await expect(tiles).toHaveCount(18);
  await page.waitForTimeout(800);
  const topOf = () => page.locator('#running-content').evaluate(el => el.getBoundingClientRect().top);
  const before = await topOf();
  await page.locator('#load-more-btn').click();
  await expect(tiles).toHaveCount(24);
  expect(Math.abs((await topOf()) - before)).toBeLessThanOrEqual(2);
});

for (const [width, extra] of [[1440, 6], [390, 2]] as const) {
  test(`running loads ${extra} more activities at ${width}px without moving existing tiles`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/running');
    await expect(page.getByText('Connect Fitbit Account')).toHaveCount(0);
    const tiles = page.locator('#running-grid .hex');
    await expect(tiles).toHaveCount(18);
    await page.waitForTimeout(800);
    const positions = await tiles.evaluateAll(els => els.map(el => ({ left: (el as HTMLElement).style.left, top: (el as HTMLElement).style.top })));
    await page.locator('#load-more-btn').click();
    await expect(tiles).toHaveCount(18 + extra);
    const after = await tiles.evaluateAll(els => els.slice(0, 18).map(el => ({ left: (el as HTMLElement).style.left, top: (el as HTMLElement).style.top })));
    expect(after).toEqual(positions);
    const first = tiles.first();
    await first.locator('button').focus();
    await expect(first).toHaveClass(/flipped/);
    await first.locator('button').press('Enter');
    await expect(page.locator('#activity-details')).toContainText('Distance');
    await expect(page.locator('#activity-details canvas').first()).toBeVisible();
  });
}
