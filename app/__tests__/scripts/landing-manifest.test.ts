import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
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

test('isolated generation retains removed images and override date until rebuilt', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'landing-manifest-'));
  try {
    const images = path.join(root, 'public/assets/images/landing');
    mkdirSync(images, { recursive: true });
    mkdirSync(path.join(root, 'scripts'));
    copyFileSync('scripts/build-landing-manifest.mjs', path.join(root, 'scripts/build-landing-manifest.mjs'));
    symlinkSync(path.join(process.cwd(), 'node_modules'), path.join(root, 'node_modules'), 'dir');
    for (const name of ['server_10.jpg', 'server_2.jpg']) {
      await sharp({ create: { width: 2, height: 2, channels: 3, background: '#336699' } }).jpeg().toFile(path.join(images, name));
    }
    const bin = path.join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'git'), '#!/bin/sh\n[ "$*" = "log -1 --format=%cI" ] || exit 1\nprintf "2020-01-02T12:00:00Z\\n"\n', { mode: 0o755 });
    const build = (date?: string) => {
      execFileSync(process.execPath, ['scripts/build-landing-manifest.mjs'], {
        cwd: root, env: { ...process.env, PATH: bin, BUILD_UPDATED_AT: date },
      });
    };
    const manifestPath = path.join(root, 'generated/landing-manifest.ts');
    build('2026-07-04T12:00:00Z');
    const original = readFileSync(manifestPath, 'utf8');
    expect(original).toContain("updatedAt: 'July 4, 2026'");
    expect([...original.matchAll(/src: '[^']*\/(server_\d+\.jpg)'/g)].map(match => match[1])).toEqual(['server_2.jpg', 'server_10.jpg']);
    expect(existsSync(path.join(images, 'server_2.webp'))).toBe(true);
    expect(existsSync(path.join(images, 'server_2.avif'))).toBe(true);
    rmSync(path.join(images, 'server_2.jpg'));
    build();
    expect(readFileSync(manifestPath, 'utf8')).toBe(original);
    rmSync(manifestPath);
    build();
    const rebuilt = readFileSync(manifestPath, 'utf8');
    expect(rebuilt).toContain("updatedAt: 'January 2, 2020'");
    expect(rebuilt).not.toContain('server_2.jpg');
    expect(rebuilt).toContain('server_10.jpg');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
