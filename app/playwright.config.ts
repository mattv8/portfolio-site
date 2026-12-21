import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

export default defineConfig({
  testDir: './__tests__/e2e',
  use: { baseURL: 'http://127.0.0.1:3099' },
  webServer: {
    command: 'node scripts/start-standalone.mjs',
    url: 'http://127.0.0.1:3099',
    env: {
      PORT: '3099',
      HOSTNAME: '127.0.0.1',
      RUNNING_ARCHIVE_PATH: path.resolve(__dirname, '__tests__/fixtures/running-archive.sample.json'),
      RESUME_DATA_PATH: path.resolve(__dirname, '__tests__/fixtures/resume.sample.json'),
      FILM_RESUME_DATA_PATH: path.resolve(__dirname, '__tests__/fixtures/film-resume.sample.json'),
      RELEASE_SHA: 'playwright-test',
      TURNSTILE_SITE_KEY: 'resume-playwright-widget',
    },
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
