import { expect, test, type Page } from '@playwright/test';
import resume from '../fixtures/resume.sample.json';

const widgetUrl = /^https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js(?:\?|$)/;

async function mockTurnstile(page: Page) {
  await page.route(widgetUrl, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.turnstile = {
        render(target, options) {
          const container = typeof target === 'string' ? document.querySelector(target) : target;
          const challenge = document.createElement('button');
          challenge.textContent = 'Complete test challenge';
          challenge.style.width = options.size === 'compact' ? '150px' : '300px';
          challenge.addEventListener('click', () => options.callback('resume-playwright-token'));
          container.appendChild(challenge);
          return 'resume-widget';
        },
        remove() { document.querySelector('#resume-turnstile button')?.remove(); },
      };
    `,
  }));
}

async function unlock(page: Page) {
  await mockTurnstile(page);
  await page.route('**/api/resume', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ token: 'resume-playwright-token' });
    await route.fulfill({ json: { data: resume } });
  });
  await page.goto('/resume');
  await page.getByRole('button', { name: 'View full résumé' }).click();
  await page.getByRole('button', { name: 'Complete test challenge' }).click();
  await expect(page.getByRole('heading', { name: 'Professional Experience' })).toBeFocused();
}

for (const width of [1440, 1000, 375, 320]) {
  test(`resume has no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockTurnstile(page);
    await page.goto('/resume');
    await page.getByRole('button', { name: 'View full résumé' }).click();
    await expect(page.getByRole('button', { name: 'Complete test challenge' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('the unverified page keeps the full résumé out of HTML and browser navigation data', async ({ page, request }) => {
  const response = await page.goto('/resume');
  expect(await response!.text()).not.toContain('resume-experience');
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Professional Experience' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toHaveCount(0);

  const buildId = await page.locator('#__NEXT_DATA__').evaluate((element) => JSON.parse(element.textContent ?? '').buildId as string);
  const navigationResponse = await request.get(`/_next/data/${buildId}/resume.json`);
  expect(navigationResponse.ok()).toBe(true);
  const navigationData = await navigationResponse.json();
  expect(navigationData.pageProps).toEqual({ siteKey: 'resume-playwright-widget' });
});

test('a rejected challenge leaves the résumé locked', async ({ page }) => {
  await mockTurnstile(page);
  await page.route('**/api/resume', (route) => route.fulfill({ status: 403, json: { error: 'Verification rejected' } }));
  await page.goto('/resume');
  await page.getByRole('button', { name: 'View full résumé' }).click();
  await page.getByRole('button', { name: 'Complete test challenge' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Professional Experience' })).toHaveCount(0);
  const status = page.locator('#resume-access-status');
  await expect(status).toBeFocused();
  await expect(status).not.toBeEmpty();
});

test('the server never caches or includes details in rejected request responses', async ({ request }) => {
  const cases = [
    { data: '{}', status: 400 },
    { data: '{', status: 400 },
    { data: JSON.stringify({ token: 'a'.repeat(5000) }), status: 413 },
  ];
  for (const { data, status } of cases) {
    const response = await request.post('/api/resume', { headers: { 'Content-Type': 'application/json' }, data });
    expect(response.status()).toBe(status);
    expect(response.headers()['cache-control']).toBe('private, no-store');
    const responseBody = await response.text();
    expect(responseBody).not.toMatch(/"data"\s*:/);
    expect(responseBody).not.toContain(resume.contactEmail);
  }
});

test('without JavaScript the public summary is usable and the gate explains the requirement', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/resume');
    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    const notice = page.locator('#resume-access noscript p');
    await expect(notice).toBeVisible();
    expect(await notice.textContent()).toContain('JavaScript');
    await expect(page.locator('#resume-access-button')).toBeHidden();
  } finally {
    await context.close();
  }
});

test('printing the locked page includes the summary and omits the gate', async ({ page }) => {
  await page.goto('/resume');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Full résumé' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Professional Experience' })).toHaveCount(0);
});

test('print layout hides navigation and exposes project URLs', async ({ page }) => {
  await unlock(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#bgvideo')).toBeHidden();
  await expect(page.locator('#home-hex-link')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toBeHidden();
  await expect(page.getByText('example.test/', { exact: true })).toBeVisible();
  const contact = page.getByRole('link', { name: 'person@example.test' });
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
  const lockedButton = await page.getByRole('button', { name: 'View full résumé' }).boundingBox();
  expect(lockedButton?.height).toBeGreaterThanOrEqual(24);
  await unlock(page);
  const targets = page.locator('#resume-portfolio h4 a, #resume-header button');
  await expect(targets).toHaveCount(2);
  for (const target of await targets.all()) {
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(24);
  }
});

test('the unlocked résumé fits narrow phones', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await unlock(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('reloading the page returns to the public summary', async ({ page }) => {
  await unlock(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'View full résumé' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'person@example.test' })).toHaveCount(0);
});

test('a subsequent visit can verify again without reloading the site', async ({ page }) => {
  await unlock(page);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.locator('#landing-page')).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'View full résumé' }).click();
  const challenge = page.getByRole('button', { name: 'Complete test challenge' });
  await expect(challenge).toBeVisible();
  await challenge.click();
  await expect(page.getByRole('heading', { name: 'Professional Experience' })).toBeFocused();
});

test('a failed widget download can be retried', async ({ page }) => {
  await mockTurnstile(page);
  await page.route(widgetUrl, (route) => route.abort(), { times: 1 });
  await page.goto('/resume');
  await page.getByRole('button', { name: 'View full résumé' }).click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Complete test challenge' })).toBeVisible();
});
