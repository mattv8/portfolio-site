import { expect, type Locator, type Page } from '@playwright/test';
import type { ServerAvailabilityMap, ServerChartSeries, ServerStatus } from '@/types/server';

export async function activateHexTile(page: Page, selector: string) {
  const tile = page.locator(selector);
  const button = tile.locator('.hex_button');
  await button.hover();
  await expect(tile).toHaveClass(/flipped/);
  await button.click();
}

export async function waitForStableBox(locator: Locator) {
  let previous: Awaited<ReturnType<Locator['boundingBox']>> = null;
  await expect(locator).toBeVisible();
  await expect.poll(async () => {
    const current = await locator.boundingBox();
    const stable = current !== null && previous !== null && JSON.stringify(current) === JSON.stringify(previous);
    previous = current;
    return stable;
  }).toBe(true);
}

export async function expectDialogBelowHeader(page: Page) {
  const dialog = page.locator('#project-details');
  // The box can hold still for a moment before the tile starts to grow into the dialog.
  await expect.poll(() => dialog.evaluate(element => element.closest('.hex')!.getAnimations().length)).toBe(0);
  const { y } = (await dialog.boundingBox())!;
  expect(Math.abs(y - Math.max(64, 0.08 * page.viewportSize()!.height)), `dialog top ${y}`).toBeLessThan(2);
}

export const defaultServers: ServerStatus[] = ['Atlas', 'Boreas'].map((host, index) => ({
  host, status: index ? 'stopped' : 'running', cpu: 0.2, mem: 4, maxmem: 8,
  disk: 40, maxdisk: 100, uptime: 86400, uptimeHR: '1d 0h 0m',
}));

export function serverAvailability(hosts: string[], availability = 0.999): ServerAvailabilityMap {
  return Object.fromEntries(hosts.map(host => [host, { host, availability }]));
}

const points = [
  { timestamp: '2026-01-01T00:00:00Z', value: 0.2 },
  { timestamp: '2026-01-01T01:00:00Z', value: 0.4 },
];
export const serverChart: ServerChartSeries = { cpu: points, mempercent: points, diskpercent: points };

export async function stubServers(page: Page) {
  await page.route('**/api/servers**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname.endsWith('/availability') ? serverAvailability(['Atlas'])
      : pathname.endsWith('/chart') ? serverChart : { servers: defaultServers, source: 'sample' };
    await route.fulfill({ json: { success: true, data } });
  });
}
