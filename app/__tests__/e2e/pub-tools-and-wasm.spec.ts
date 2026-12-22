import { test, expect } from '@playwright/test';
import path from 'node:path';

test('sign builder adds accessible rows without reload and generates JSON', async ({ page }) => {
  await page.goto('/pub/chrome-sign-builder.html');
  await page.locator('#url1').fill('https://example.com/');
  await page.locator('#duration1').fill('5');
  await page.evaluate(() => { (window as Window & { marker?: boolean }).marker = true; });
  await page.getByRole('button', { name: 'Add Another URL' }).click();
  expect(await page.evaluate(() => (window as Window & { marker?: boolean }).marker)).toBe(true);
  await expect(page.locator('label[for="url2"]')).toHaveCount(1);
  await expect(page.locator('label[for="duration2"]')).toHaveCount(1);
  await page.getByLabel('URL 2:').fill('https://example.org/');
  await page.getByLabel('Duration (minutes) 2:').fill('3');
  await page.getByRole('button', { name: 'Generate JSON' }).click();
  const output = await page.locator('#jsonOutput').inputValue();
  const items = JSON.parse(output).schedule.Value[0].items;
  expect(items.slice(0, 2)).toEqual([
    expect.objectContaining({ content: 'https://example.com/', duration: 300000 }),
    expect.objectContaining({ content: 'https://example.org/', duration: 180000 }),
  ]);
});

for (const engine of ['WASM', 'JS fallback'] as const) {
  test(`PRNG page uses ${engine} and plots both histograms`, async ({ page }) => {
    await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js', route => route.fulfill({
      path: path.resolve(__dirname, '../../node_modules/chart.js/dist/chart.umd.min.js'),
      contentType: 'application/javascript; charset=utf-8',
      headers: { 'access-control-allow-origin': '*' },
    }));
    if (engine === 'JS fallback') {
      await page.route('**/wasm/prng-stats.wasm', route => route.fulfill({ status: 404 }));
    }
    await page.goto('/pub/prng-tests.html');
    await expect(page.locator('#engineStatus')).toHaveText(engine, { timeout: 30000 });
    await expect(page.locator('#chiSquareStat1')).not.toBeEmpty();
    await expect(page.locator('#chiSquareStat2')).not.toBeEmpty();
    await expect(page.locator('#seedsTested')).toHaveText('100041');
    await expect.poll(() => page.evaluate(() => {
      const chartApi = (window as unknown as { Chart?: { getChart: (id: string) => unknown } }).Chart;
      return Boolean(chartApi?.getChart('histogram'));
    })).toBe(true);
    const chart = await page.evaluate(() => {
      const chartApi = (window as unknown as { Chart: { getChart: (id: string) => { data: { labels: number[]; datasets: { data: number[] }[] } } } }).Chart;
      return chartApi.getChart('histogram').data;
    });
    expect(chart.labels.map(Number)).toEqual(Array.from({ length: 256 }, (_, i) => i));
    expect(chart.datasets).toHaveLength(2);
    for (const dataset of chart.datasets) {
      expect(dataset.data).toHaveLength(256);
      expect(dataset.data.reduce((sum, value) => sum + value, 0)).toBe(100000);
    }
  });
}
