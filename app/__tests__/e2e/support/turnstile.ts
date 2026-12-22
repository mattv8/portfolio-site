import type { Page } from '@playwright/test';

export const widgetUrl = /^https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js(?:\?|$)/;

export async function mockTurnstile(page: Page, token = 'resume-playwright-token') {
  await page.route(widgetUrl, route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.turnstile = {
        render(target, options) {
          const container = typeof target === 'string' ? document.querySelector(target) : target;
          const button = document.createElement('button');
          button.textContent = 'Complete test challenge';
          button.dataset.action = options.action;
          button.style.width = options.size === 'compact' ? '150px' : '300px';
          button.addEventListener('click', () => options.callback(${JSON.stringify(token)}));
          container.appendChild(button);
          return 'test-widget';
        },
        remove() { document.querySelector('button[data-action]')?.remove(); }
      };
    `,
  }));
}
