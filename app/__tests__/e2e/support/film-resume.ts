import { expect, type Page } from '@playwright/test';
import filmResume from '../../fixtures/film-resume.sample.json';
import type { FilmResume } from '@/types/film-resume';

export async function unlockFilmResume(page: Page, data: FilmResume = filmResume) {
  await page.route(/^https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js(?:\?|$)/, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.turnstile = {
        render(container, options) {
          const button = document.createElement('button');
          button.textContent = 'Complete test challenge';
          button.dataset.action = options.action;
          button.style.width = options.size === 'compact' ? '150px' : '300px';
          button.addEventListener('click', () => options.callback('film-test-token'));
          container.appendChild(button);
          return 'film-test-widget';
        },
        remove() { document.querySelector('[data-action="view_film_resume"]')?.remove(); }
      };
    `,
  }));
  await page.route('**/api/film-resume', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ token: 'film-test-token' });
    await route.fulfill({ json: { data } });
  });
  await page.goto('/film');
  await page.getByRole('button', { name: 'View full film resume' }).click();
  const challenge = page.getByRole('button', { name: 'Complete test challenge' });
  await expect(challenge).toHaveAttribute('data-action', 'view_film_resume');
  await challenge.click();
  await expect(page.getByRole('heading', { name: 'Video Production Experience' })).toBeFocused();
}
