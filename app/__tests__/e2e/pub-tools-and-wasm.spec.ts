import { test, expect } from '@playwright/test';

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
  expect(JSON.parse(output)).toBeTruthy();
  expect(output).toContain('https://example.com/');
});

test('PRNG page uses WASM and plots all 256 histogram bins', async ({ page }) => {
  await page.goto('/pub/prng-tests.html');
  await expect(page.locator('#engineStatus')).toHaveText('WASM', { timeout: 30000 });
  await expect(page.locator('#chiSquareStat1')).not.toBeEmpty();
  await expect(page.locator('#seedsTested')).toHaveText('100041');
  const chart = await page.evaluate(() => {
    const chartApi = (window as unknown as { Chart: { getChart: (id: string) => { data: { labels: number[]; datasets: { data: number[] }[] } } } }).Chart;
    const instance = chartApi.getChart('histogram');
    return { labels: instance.data.labels, bars: instance.data.datasets[0].data.length };
  });
  expect(chart.labels.map(Number)).toEqual(Array.from({ length: 256 }, (_, i) => i));
  expect(chart.bars).toBe(256);
});
