import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

const chartUrl = 'https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js';
const statisticsUrl = 'https://cdnjs.cloudflare.com/ajax/libs/jstat/1.9.6/jstat.min.js';

async function routeLocalChart(page: Page) {
  await page.route(chartUrl, route => route.fulfill({
    path: path.resolve(__dirname, '../../node_modules/chart.js/dist/chart.umd.min.js'),
    contentType: 'application/javascript; charset=utf-8',
    headers: { 'access-control-allow-origin': '*' },
  }));
}

test('new sign rows retain the original field contract and independent identities', async ({ page }) => {
  await page.goto('/pub/chrome-sign-builder.html');
  await page.locator('#url1').fill('https://example.com/edited');
  await page.locator('#duration1').fill('12');
  await page.getByRole('button', { name: 'Add Another URL' }).click();
  await expect(page.locator('#url2')).toHaveValue('');
  await expect(page.locator('#duration2')).toHaveValue('');
  const fields = await page.locator('[data-url-row] input').evaluateAll(inputs =>
    inputs.map(input => {
      const field = input as HTMLInputElement;
      return { type: field.type, name: field.name, placeholder: field.placeholder, required: field.required, min: field.min, className: field.className };
    }));
  expect(fields.slice(2)).toEqual(fields.slice(0, 2));
  await expect(page.getByLabel('URL 2:')).toHaveAttribute('id', 'url2');
  await expect(page.getByLabel('Duration (minutes) 2:')).toHaveAttribute('id', 'duration2');
  await page.locator('[data-url-row="2"]').evaluate(row => row.remove());
  await page.getByRole('button', { name: 'Add Another URL' }).click();
  await expect(page.getByLabel('URL 3:')).toHaveValue('');
  await expect(page.getByLabel('Duration (minutes) 3:')).toHaveValue('');
  expect(await page.locator('[id]').evaluateAll(elements => {
    const ids = elements.map(element => element.id);
    return ids.length === new Set(ids).size;
  })).toBe(true);
  await expect(page.locator('#schedule-times')).toHaveCount(1);
});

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

test.describe('fixed schedule', () => {
  test.use({ timezoneId: 'UTC' });

  for (const [zone, starts, duration] of [
    ['America/New_York', ['03:00:00', '03:02:00'], '2.5'],
    ['America/Los_Angeles', ['00:00:00', '00:02:00'], '2'],
  ] as const) {
    test(`serializes both row forms in ${zone}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-07-04T12:00:00Z'));
      await page.goto('/pub/chrome-sign-builder.html');
      await page.locator('#url1').fill('https://example.com/a');
      await page.locator('#duration1').fill(duration);
      await page.getByRole('button', { name: 'Add Another URL' }).click();
      await page.locator('#url2').fill('https://example.com/b');
      await page.locator('#duration2').fill('3');
      await page.locator('#startTime').fill('07:00:00');
      await page.locator('#endTime').fill('07:05:00');
      await page.locator('#timezone').selectOption(zone);
      expect(await page.locator('#scheduleForm').evaluate((form: HTMLFormElement) => form.checkValidity())).toBe(duration === '2');
      await page.getByRole('button', { name: 'Generate JSON' }).click();
      const output = await page.locator('#jsonOutput').inputValue();
      const common = {
        autoReload: 600000, cachePolicy: 'forever', repetition: 'd', zoneHeight: '100%',
        zoneWidth: '100%', zone: 'fs', zoneXOffset: '0', zoneYOffset: '0',
      };
      expect(output).toBe(JSON.stringify({ schedule: { Value: [{ name: 'Feb 2024', items: [
        { ...common, content: 'https://example.com/a', duration: 120000, start: `Sat Jul 04 2026 ${starts[0]} UTC` },
        { ...common, content: 'https://example.com/b', duration: 180000, start: `Sat Jul 04 2026 ${starts[1]} UTC` },
      ] }] } }, null, 2));
    });
  }
});

test('copy reports success even when the copy command returns false', async ({ page }) => {
  await page.goto('/pub/chrome-sign-builder.html');
  await page.evaluate(() => { document.execCommand = () => false; });
  let message = '';
  page.once('dialog', async (dialog) => {
    message = dialog.message();
    await dialog.accept();
  });
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  expect(message).toBe('JSON copied to clipboard!');
});

test('zero minutes reaches one non-advancing iteration', async ({ page }) => {
  await page.goto('/pub/chrome-sign-builder.html');
  await page.locator('#url1').fill('https://example.com/');
  await page.locator('#duration1').fill('0');
  expect(await page.locator('#duration1').evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
  await page.evaluate(() => {
    Date.prototype.setMilliseconds = function (value: number) {
      (window as Window & { observedMilliseconds?: number }).observedMilliseconds = value;
      throw new Error('stop after first iteration');
    };
  });
  const error = page.waitForEvent('pageerror');
  await page.getByRole('button', { name: 'Generate JSON' }).click();
  expect((await error).message).toContain('stop after first iteration');
  expect(await page.evaluate(() => (window as Window & { observedMilliseconds?: number }).observedMilliseconds)).toBe(0);
});

for (const engine of ['WASM', 'JS fallback'] as const) {
  test(`PRNG page uses ${engine} and plots both histograms`, async ({ page }) => {
    await routeLocalChart(page);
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
      const chartApi = (window as unknown as { Chart: { getChart: (id: string) => { data: { labels: number[]; datasets: { label: string; data: number[] }[] } } } }).Chart;
      return chartApi.getChart('histogram').data;
    });
    expect(chart.labels.map(Number)).toEqual(Array.from({ length: 256 }, (_, i) => i));
    expect(chart.datasets).toHaveLength(2);
    expect(chart.datasets.map((dataset) => dataset.label)).toEqual([
      'PRNG Distribution (seededPRNG)', 'PRNG Distribution (splitmix32)',
    ]);
    for (const dataset of chart.datasets) {
      expect(dataset.data).toHaveLength(256);
      expect(dataset.data.reduce((sum, value) => sum + value, 0)).toBe(100000);
    }
    for (const [seed, start, end] of [
      ['-0.5', '-0.5', '99998.5'], ['42.5suffix', '42.5', '100041.5'], ['0x10', '0', '99999'],
    ]) {
      await page.locator('#seedInput').fill(seed);
      await page.getByRole('button', { name: 'Regenerate Chart' }).click();
      await expect(page.locator('#seedStart')).toHaveText(start);
      await expect(page.locator('#seedsTested')).toHaveText(end);
    }
    if (engine === 'WASM') {
      await page.evaluate(() => { delete (window as unknown as { Chart?: unknown }).Chart; });
      await page.locator('#seedInput').fill('123');
      const error = page.waitForEvent('pageerror');
      await page.getByRole('button', { name: 'Regenerate Chart' }).click();
      expect((await error).message).toContain('Chart');
      await expect(page.locator('#seedStart')).toHaveText('123');
      await expect(page.locator('#seedsTested')).toHaveText('100122');
    }
  });
}

test('seed validation is isolated from chart and statistics dependencies', async ({ page }) => {
  await page.route(chartUrl, route => route.abort());
  await page.route(statisticsUrl, route => route.abort());
  await page.goto('/pub/prng-tests.html');
  const results = await page.evaluate(() => {
    const validate = (window as unknown as { validateInput: (seed: unknown) => number }).validateInput;
    return [' -0.5 ', '42.5suffix', '0x10'].map(validate);
  });
  expect(results).toEqual([-0.5, 42.5, 16]);
});

test('missing statistics dependency stops before the range is displayed', async ({ page }) => {
  await routeLocalChart(page);
  await page.route(statisticsUrl, route => route.abort());
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/pub/prng-tests.html');
  await expect(page.locator('#engineStatus')).toHaveText('WASM');
  await expect.poll(() => errors.some(message => message.includes('jStat'))).toBe(true);
  await expect(page.locator('#seedStart')).toBeEmpty();
  await expect(page.locator('#seedsTested')).toBeEmpty();
});
