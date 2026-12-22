import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { LANDING_MANIFEST } from '@/generated/landing-manifest';
import { LANDING_CATEGORIES } from '@/types/hex';

const categories = LANDING_CATEGORIES;

test('generated categories match the public landing categories', () => {
  expect(Object.keys(LANDING_MANIFEST.categories).sort()).toEqual([...LANDING_CATEGORIES].sort());
  const script = readFileSync(path.join(process.cwd(), 'scripts/build-landing-manifest.mjs'), 'utf8');
  const declaration = script.match(/const categories = \[([^\]]+)\];/);
  expect(declaration).not.toBeNull();
  const generatedCategories = [...declaration![1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  expect(generatedCategories.sort()).toEqual([...LANDING_CATEGORIES].sort());
});

test('contains all landing images with their generated formats and RGB palettes', () => {
  let total = 0;
  for (const category of categories) {
    const entries = LANDING_MANIFEST.categories[category] ?? [];
    expect(entries.length).toBeGreaterThan(0);
    total += entries.length;
    for (const entry of entries) {
      for (const asset of [entry.src, entry.webp, entry.avif]) {
        expect(existsSync(path.join(process.cwd(), 'public', asset))).toBe(true);
      }
      expect(entry.palette).toHaveLength(5);
      for (const color of entry.palette) {
        expect(color).toHaveLength(3);
        for (const channel of color) {
          expect(Number.isInteger(channel)).toBe(true);
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(255);
        }
      }
    }
  }
  expect(total).toBe(32);
  expect(LANDING_MANIFEST.updatedAt).toMatch(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
});

test('formats the build date override in UTC without changing the manifest', () => {
  const result = execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    "import { getUpdatedAt } from './scripts/build-landing-manifest.mjs'; console.log(getUpdatedAt());",
  ], {
    cwd: process.cwd(),
    env: { ...process.env, BUILD_UPDATED_AT: '2026-07-04T12:00:00Z' },
    encoding: 'utf8',
  });
  expect(result.trim()).toBe('July 4, 2026');
});
