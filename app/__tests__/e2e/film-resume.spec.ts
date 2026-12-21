import { expect, test } from '@playwright/test';
import filmResume from '../fixtures/film-resume.sample.json';
import { unlockFilmResume } from './support/film-resume';

test('the locked film page sends no detailed résumé in HTML or navigation data', async ({ page, request }) => {
  const response = await page.goto('/film');
  expect(await response!.text()).not.toMatch(/mailto:|data-video-id|Video Production Experience/);
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View full film resume' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toHaveCount(0);
  const buildId = await page.locator('#__NEXT_DATA__').evaluate((element) => JSON.parse(element.textContent ?? '').buildId as string);
  const navigation = await request.get(`/_next/data/${buildId}/film.json`);
  expect(navigation.ok()).toBe(true);
  expect((await navigation.json()).pageProps).toEqual({ siteKey: 'resume-playwright-widget' });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#film-access')).toBeHidden();
});

test('the real film API does not return or allow caching of data on unverified requests', async ({ request }) => {
  const envelopeErrors = [
    { data: '{}', status: 400 },
    { data: '{', status: 400 },
    { data: JSON.stringify({ token: 'a'.repeat(5000) }), status: 413 },
  ];
  for (const { data, status } of envelopeErrors) {
    const response = await request.post('/api/film-resume', { data, headers: { 'content-type': 'application/json' } });
    expect(response.status()).toBe(status);
    expect(response.headers()['cache-control']).toBe('private, no-store');
    const body = await response.text();
    expect(body).not.toContain(filmResume.contactEmail);
    expect(body).not.toMatch(/"data"\s*:/);
  }
});

test('the unlocked film résumé fits a small phone and can be printed', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 880 });
  const longCredit = 'Synthetic director and editor for an exceptionally long production credit that must remain fully readable on a small phone';
  const data = {
    ...filmResume,
    projectGroups: [{
      ...filmResume.projectGroups[0],
      projects: [{ ...filmResume.projectGroups[0].projects[0], role: longCredit }],
    }],
  };
  await page.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.YT = { Player: function(host) {
      const iframe = document.createElement('iframe');
      iframe.title = 'Stub YouTube player';
      host.appendChild(iframe);
      this.destroy = () => iframe.remove();
    } }; window.onYouTubeIframeAPIReady();`,
  }));
  await unlockFilmResume(page, data);
  await expect(page.getByRole('link', { name: filmResume.contactEmail })).toBeVisible();
  const videoButton = page.getByRole('button', { name: 'Example film' });
  await page.getByRole('link', { name: 'Example projects' }).focus();
  await page.keyboard.press('Tab');
  await expect(videoButton).toBeFocused();
  await expect(videoButton).toHaveCSS('outline-offset', '-2px');
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toBeVisible();
  const credit = page.getByText(longCredit, { exact: false });
  await expect(credit).toBeVisible();
  await expect(credit).toHaveCSS('white-space', 'normal');
  expect(await credit.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await videoButton.click();
  const dialog = page.locator('#video-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('iframe[title="Stub YouTube player"]')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(credit).toBeVisible();
  await expect(page.getByText('Synthetic credit')).toBeVisible();
});
