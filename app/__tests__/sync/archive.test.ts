/** @jest-environment node */
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink, link, lstat } from 'node:fs/promises';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mergeActivities, readArchive, writeArchive } from '@/sync/archive.ts';
import { runningArchiveRepository } from '@/lib/running/archive-provider';
import type { RunningActivityDetail } from '@/types/running';

jest.mock('node:fs/promises', () => {
  const actual = jest.requireActual<typeof import('node:fs/promises')>('node:fs/promises');
  return { ...actual, rename: jest.fn(actual.rename) };
});

const activity = (id: string, timestamp: string): RunningActivityDetail => ({
  id, timestamp, date: '2026-01-01', time: '00:00:00', distance: 1, duration: 600, pace: 10, paceFormatted: '10:00',
  activityName: 'Run', type: 'Run', calories: 0,
  summary: { startTime: timestamp, activityDate: '2026-01-01', durationSeconds: 600, durationFormatted: '00:10:00', distanceMeters: 1609.344, distanceMiles: 1, calories: 0, paceMinPerMile: 10, paceFormatted: '10:00' },
  chartData: null,
});

test('replaces closest legacy match, keeps chart and deletes only recent missing Google runs', () => {
  const chart = { labels: ['00:00:00'], heartRate: [100], spo2: [null], temperature: [null] };
  const existing = [
    { ...activity('legacy', '2026-01-02T00:00:10Z'), chartData: chart },
    activity('legacy-other', '2026-01-03T00:00:00Z'),
    activity('gh-old', '2025-12-01T00:00:00Z'),
    activity('gh-deleted', '2026-01-04T00:00:00Z'),
  ];
  const result = mergeActivities({ existing, fetched: [activity('gh-1', '2026-01-02T00:00:00Z')], removableSince: '2026-01-01T00:00:00Z' });
  expect(result.map((a) => a.id)).toEqual(['legacy-other', 'gh-1', 'gh-old']);
  expect(result[1].chartData).toEqual(chart);
});

test('matches each legacy run once, prefers ids, and deduplicates fetched ids', () => {
  const existing = [activity('legacy', '2026-01-01T00:00:30Z'), activity('gh-2', '2026-01-01T00:00:00Z')];
  const fetched = [activity('gh-1', '2026-01-01T00:00:00Z'), activity('gh-2', '2026-01-01T00:00:00Z'), activity('gh-1', '2026-01-01T00:00:00Z')];
  expect(mergeActivities({ existing, fetched, removableSince: null }).map((item) => item.id).sort()).toEqual(['gh-1', 'gh-2']);
  expect(mergeActivities({ existing, fetched: [], removableSince: null })).toHaveLength(2);
});

test('replaces the closest legacy run within one minute only', () => {
  const existing = [
    activity('far', '2026-01-01T00:00:59Z'),
    activity('near', '2026-01-01T00:00:20Z'),
    activity('outside', '2026-01-01T00:01:01Z'),
  ];
  const merged = mergeActivities({ existing, fetched: [activity('gh-1', '2026-01-01T00:00:00Z')], removableSince: null });
  expect(merged.map((item) => item.id).sort()).toEqual(['far', 'gh-1', 'outside']);
});

test('greedily matches global closest pairs regardless of input order', () => {
  const chart = (bpm: number) => ({ labels: ['x'], heartRate: [bpm], spo2: [null], temperature: [null] });
  const existing = [
    { ...activity('legacy-0', '2026-01-01T00:00:00Z'), chartData: chart(100) },
    { ...activity('legacy-50', '2026-01-01T00:00:50Z'), chartData: chart(150) },
  ];
  const fetched = [activity('gh-40', '2026-01-01T00:00:40Z'), activity('gh-100', '2026-01-01T00:01:40Z')];
  for (const old of [existing, [...existing].reverse()]) for (const fresh of [fetched, [...fetched].reverse()]) {
    const result = mergeActivities({ existing: old, fetched: fresh, removableSince: null });
    expect(result.find((item) => item.id === 'gh-40')?.chartData).toEqual(chart(150));
    expect(result.find((item) => item.id === 'gh-100')?.chartData).toBeNull();
    expect(result.some((item) => item.id === 'legacy-0')).toBe(true);
  }
});

test('honours inclusive deletion and matching boundaries and preserves exact-id charts', () => {
  const chart = { labels: ['x'], heartRate: [100], spo2: [null], temperature: [null] };
  const existing = [
    activity('gh-before', '2025-12-31T23:59:59.999Z'), activity('gh-at', '2026-01-01T00:00:00Z'),
    { ...activity('gh-exact', '2026-01-02T00:00:00Z'), chartData: chart },
    { ...activity('legacy', '2026-01-03T00:01:00Z'), chartData: chart },
  ];
  const fetched = [activity('gh-exact', '2026-01-02T00:00:00Z'), activity('gh-new', '2026-01-03T00:00:00Z')];
  const result = mergeActivities({ existing, fetched, removableSince: '2026-01-01T00:00:00Z' });
  expect(result.map((item) => item.id).sort()).toEqual(['gh-before', 'gh-exact', 'gh-new']);
  expect(result.find((item) => item.id === 'gh-exact')?.chartData).toEqual(chart);
  expect(result.find((item) => item.id === 'gh-new')?.chartData).toEqual(chart);
});

test('reserves exact legacy ids before pairing nearby fetched runs', () => {
  const chart = { labels: ['x'], heartRate: [100], spo2: [null], temperature: [null] };
  const existing = [{ ...activity('legacy', '2026-01-01T00:00:00Z'), chartData: chart }];
  const fetched = [activity('gh-new', '2026-01-01T00:00:00Z'), activity('legacy', '2026-01-01T00:00:00Z')];
  const result = mergeActivities({ existing, fetched, removableSince: null });
  expect(result.find((item) => item.id === 'legacy')?.chartData).toEqual(chart);
  expect(result.find((item) => item.id === 'gh-new')?.chartData).toBeNull();
});

test('rejects conflicting duplicate fetched ids and keeps non-null chart on compatible duplicates', () => {
  const chartA = { labels: ['x'], heartRate: [110], spo2: [null], temperature: [null] };
  const chartB = { labels: ['x'], heartRate: [120], spo2: [null], temperature: [null] };
  const first = activity('gh-1', '2026-01-01T00:00:00Z');
  const second = activity('gh-1', '2026-01-01T00:01:00Z');
  for (const pair of [[first, second], [second, first]]) {
    expect(() => mergeActivities({ existing: [], fetched: pair, removableSince: null }))
      .toThrow('Conflicting duplicate activity');
  }
  const withChartA = { ...first, chartData: chartA };
  const withChartB = { ...first, chartData: chartB };
  for (const pair of [[withChartA, withChartB], [withChartB, withChartA]]) {
    expect(() => mergeActivities({ existing: [], fetched: pair, removableSince: null }))
      .toThrow('Conflicting duplicate activity');
  }
  for (const pair of [[first, withChartA], [withChartA, first]]) {
    const result = mergeActivities({ existing: [], fetched: pair, removableSince: null });
    expect(result).toHaveLength(1);
    expect(result[0].chartData).toEqual(chartA);
  }
});

test('unlinks a stale temp symlink before writing and cleans up after rename failure', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'running-archive-'));
  const file = path.join(dir, 'archive.json');
  const archive = { lastCacheDate: '2026-01-01', activities: [activity('gh-1', '2026-01-01T00:00:00Z')] };
  try {
    await writeArchive(file, archive);
    await symlink(file, `${file}.tmp`);
    await writeArchive(file, archive);
    await link(file, `${file}.tmp`);
    await writeArchive(file, archive);
    const original = await readFile(file, 'utf8');
    jest.mocked(fs.rename).mockRejectedValueOnce(new Error('simulated rename failure'));
    await expect(writeArchive(file, archive)).rejects.toThrow('simulated rename failure');
    expect(await readFile(file, 'utf8')).toBe(original);
    await expect(lstat(`${file}.tmp`)).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    jest.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  }
});

test('reads safely and writes archives compatible with the real provider', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'running-archive-'));
  const file = path.join(dir, 'archive.json');
  const originalEnv = process.env.RUNNING_ARCHIVE_PATH;
  try {
    expect((await readArchive(file)).activities).toEqual([]);
    const archive = { lastCacheDate: '2026-01-01', activities: [activity('gh-1', '2026-01-01T00:00:00Z')] };
    await writeArchive(file, archive);
    process.env.RUNNING_ARCHIVE_PATH = file;
    expect((await runningArchiveRepository.get('gh-1'))?.id).toBe('gh-1');
    const original = await readFile(file, 'utf8');
    await mkdir(`${file}.tmp`);
    await expect(writeArchive(file, archive)).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe(original);
    await rm(`${file}.tmp`, { recursive: true });
    await expect(writeArchive(file, { ...archive, activities: [] })).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe(original);
    await writeFile(file, '{bad');
    await expect(readArchive(file)).rejects.toEqual(new Error('Invalid running archive'));
    const error = await readArchive(file).catch((failure: unknown) => failure);
    expect(Object.hasOwn(error as object, 'cause')).toBe(false);
    expect(await readFile(file, 'utf8')).toBe('{bad');
  } finally {
    if (originalEnv === undefined) delete process.env.RUNNING_ARCHIVE_PATH;
    else process.env.RUNNING_ARCHIVE_PATH = originalEnv;
    await rm(dir, { recursive: true, force: true });
  }
});
