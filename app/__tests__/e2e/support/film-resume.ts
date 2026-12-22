import { expect, type Page } from '@playwright/test';
import filmResume from '../../fixtures/film-resume.sample.json';
import type { FilmResume } from '@/types/film-resume';
import { mockTurnstile } from './turnstile';

export async function unlockFilmResume(page: Page, data: FilmResume = filmResume) {
  await mockTurnstile(page, 'film-test-token');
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
