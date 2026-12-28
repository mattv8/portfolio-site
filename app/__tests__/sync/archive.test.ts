/** @jest-environment node */
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink, link, lstat } from 'node:fs/promises';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mergeActivities, readArchive, writeArchive } from '@/sync/archive.ts';
import { runningArchiveRepository } from '@/lib/running/archive-provider';
import type { RunningActivityDetail, RunningArchiveFile } from '@/types/running';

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

test('preserves primary telemetry when a pace-only refresh arrives', () => {
  const base = activity('gh-1', '2026-01-01T00:00:00Z');
  const chart = { labels: ['start'], elapsedLabels: ['0:00'], heartRate: [120], spo2: [null], temperature: [null] };
  const pace = { labels: ['0:00'], paceMinPerMile: [10] };
  const refreshed = { labels: [], elapsedLabels: [], heartRate: [], spo2: [], temperature: [], pace };
  const result = mergeActivities({ existing: [{ ...base, chartData: chart }], fetched: [{ ...base, chartData: refreshed }], removableSince: null });
  expect(result[0].chartData).toEqual({ ...chart, pace });
});

test('preserves pace when a heart-rate-only refresh arrives', () => {
  const base = activity('gh-1', '2026-01-01T00:00:00Z');
  const pace = { labels: ['0:00'], paceMinPerMile: [10] };
  const chart = { labels: ['new'], elapsedLabels: ['0:30'], heartRate: [140], spo2: [null], temperature: [null] };
  const old = { labels: ['old'], elapsedLabels: ['0:00'], heartRate: [120], spo2: [null], temperature: [null], pace };
  const result = mergeActivities({ existing: [{ ...base, chartData: old }], fetched: [{ ...base, chartData: chart }], removableSince: null });
  expect(result[0].chartData).toEqual({ ...chart, pace });
});

test.each([0, 30])('retains stored pace with a %i second start shift and missing fetched pace', (shift) => {
  const base = activity('gh-1', '2026-01-01T00:00:00Z');
  const pace = { labels: ['0:00', '1:00'], paceMinPerMile: [10, null] };
  const old = { labels: ['old'], heartRate: [120], spo2: [null], temperature: [null], pace };
  const refreshed = { labels: ['new'], heartRate: [140], spo2: [null], temperature: [null] };
  const timestamp = new Date(Date.parse(base.timestamp) + shift * 1000).toISOString();
  const result = mergeActivities({
    existing: [{ ...base, chartData: old }],
    fetched: [{ ...base, timestamp, chartData: refreshed }],
    removableSince: null,
  });
  expect(result[0].timestamp).toBe(timestamp);
  expect(result[0].chartData).toEqual({ ...refreshed, pace });
});

test('preserves stored spo2 and temperature when a heart-rate-only refresh has matching labels', () => {
  const base = activity('gh-1', '2026-01-01T00:00:00Z');
  const old = { labels: ['0:00'], elapsedLabels: ['0:00'], heartRate: [120], spo2: [97], temperature: [36.5] };
  const refreshed = { labels: ['0:00'], elapsedLabels: ['0:00'], heartRate: [125], spo2: [null], temperature: [null] };
  const result = mergeActivities({ existing: [{ ...base, chartData: old }], fetched: [{ ...base, chartData: refreshed }], removableSince: null });
  expect(result[0].chartData).toEqual({ ...refreshed, spo2: [97], temperature: [36.5] });
});

test('does not graft spo2 or temperature when a heart-rate-only refresh has different labels', () => {
  const base = activity('gh-1', '2026-01-01T00:00:00Z');
  const old = { labels: ['0:00'], elapsedLabels: ['0:00'], heartRate: [120], spo2: [97], temperature: [36.5] };
  const refreshed = { labels: ['1:00'], elapsedLabels: ['1:00'], heartRate: [125], spo2: [null], temperature: [null] };
  const result = mergeActivities({ existing: [{ ...base, chartData: old }], fetched: [{ ...base, chartData: refreshed }], removableSince: null });
  expect(result[0].chartData).toEqual(refreshed);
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

test('preserves first duplicate legacy candidate on an equidistant tie, including malformed dates', () => {
  const chart = (bpm: number) => ({ labels: ['x'], heartRate: [bpm], spo2: [null], temperature: [null] });
  const existing = [
    { ...activity('legacy', '2026-01-01T00:01:00Z'), chartData: chart(101) },
    { ...activity('legacy', '2025-12-31T23:59:00Z'), chartData: chart(102) },
    activity('invalid', 'not-a-date'),
    activity('gh-other', '2026-01-01T00:00:00Z'),
  ];
  const fetched = [activity('provider-new', '2026-01-01T00:00:00Z')];
  const result = mergeActivities({ existing, fetched, removableSince: null });
  expect(result.find((item) => item.id === 'provider-new')?.chartData).toEqual(chart(101));
  expect(result.find((item) => item.id === 'legacy')?.chartData).toEqual(chart(102));
  expect(result.some((item) => item.id === 'invalid')).toBe(true);
  expect(result.some((item) => item.id === 'gh-other')).toBe(true);
});

test('matches dense reordered candidates by the global comparator', () => {
  const chart = (bpm: number) => ({ labels: ['x'], heartRate: [bpm], spo2: [null], temperature: [null] });
  const existing = ['c', 'a', 'b'].map((id, index) => ({
    ...activity(id, '2026-01-01T00:00:00Z'), chartData: chart(100 + index),
  }));
  const fetched = ['gh-c', 'gh-a', 'gh-b'].map((id) => activity(id, '2026-01-01T00:00:00Z'));
  const result = mergeActivities({ existing, fetched, removableSince: null });
  expect(result.map((item) => [item.id, item.chartData?.heartRate[0]])).toEqual([
    ['gh-a', 101], ['gh-b', 102], ['gh-c', 100],
  ]);
});

test('matches sparse reordered history without repeatedly parsing every legacy timestamp', () => {
  const start = Date.parse('2026-01-01T00:00:00Z');
  const chart = (index: number) => ({ labels: ['x'], heartRate: [index], spo2: [null], temperature: [null] });
  const existing = Array.from({ length: 120 }, (_, index) => ({
    ...activity(`legacy-${index}`, new Date(start + index * 180_000).toISOString()), chartData: chart(index),
  })).reverse();
  const fetched = Array.from({ length: 120 }, (_, index) =>
    activity(`gh-${index}`, new Date(start + index * 180_000 + 60_000).toISOString()));
  const parse = jest.spyOn(Date, 'parse');
  try {
    const result = mergeActivities({ existing, fetched, removableSince: null });
    const expected = fetched.map((item, index) => ({ ...item, chartData: chart(index) })).reverse();
    expect(JSON.stringify(result)).toBe(JSON.stringify(expected));
    expect(parse.mock.calls.length).toBeLessThan(120 * 30);
  } finally {
    parse.mockRestore();
  }
});

test.each(['empty', 'exact'])('does not parse legacy timestamps for matching when fetched rows are %s', (scenario) => {
  const legacy = activity('legacy', '2026-01-01T00:00:00Z');
  const exact = activity('gh-exact', '2026-01-02T00:00:00Z');
  const parse = jest.spyOn(Date, 'parse');
  try {
    const existing = scenario === 'empty' ? [legacy] : [legacy, exact];
    const fetched = scenario === 'empty' ? [] : [exact];
    const result = mergeActivities({ existing, fetched, removableSince: null });
    expect(result).toEqual(scenario === 'empty' ? [legacy] : [exact, legacy]);
    expect(parse.mock.calls.filter(([value]) => value === legacy.timestamp)).toHaveLength(scenario === 'empty' ? 0 : 1);
  } finally {
    parse.mockRestore();
  }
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

function enrichedArchive(): RunningArchiveFile {
  const base = activity('gh-enriched', '2026-01-01T00:00:00Z');
  return {
    schemaVersion: 2, lastCacheDate: '2026-01-01', activities: [{
      ...base,
      summary: { ...base.summary, averageHeartRate: 150, steps: 1000, cadenceSpm: 170, elevationGainFeet: 40 },
      chartData: {
        labels: ['start', 'end'], elapsedLabels: ['0:00', '1:00'], heartRate: [100, 150],
        spo2: [null, null], temperature: [null, null],
        pace: { labels: ['0:00', '1:00'], paceMinPerMile: [null, 10] },
      },
      heartRateZones: { lightSeconds: 0, moderateSeconds: 10, vigorousSeconds: 20, peakSeconds: 30 },
      splits: [{ mile: 1, distanceMeters: 1609.344, durationSeconds: 600, paceMinPerMile: 10, paceFormatted: '10:00', isPartial: false }],
    }],
  };
}

test('round-trips enriched archives through sync and the repository', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'running-archive-'));
  const file = path.join(dir, 'archive.json');
  const originalEnv = process.env.RUNNING_ARCHIVE_PATH;
  try {
    const archive = enrichedArchive();
    await writeArchive(file, archive);
    expect(await readArchive(file)).toEqual(archive);
    process.env.RUNNING_ARCHIVE_PATH = file;
    expect(await runningArchiveRepository.get('gh-enriched')).toEqual(archive.activities[0]);
    const merged = mergeActivities({
      existing: archive.activities, fetched: [{ ...archive.activities[0], chartData: null }], removableSince: null,
    });
    expect(merged[0].chartData).toEqual(archive.activities[0].chartData);
  } finally {
    if (originalEnv === undefined) delete process.env.RUNNING_ARCHIVE_PATH;
    else process.env.RUNNING_ARCHIVE_PATH = originalEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test.each([
  ['schemaVersion', (a: RunningArchiveFile) => { a.schemaVersion = 0; }],
  ['unsafe schemaVersion', (a: RunningArchiveFile) => { a.schemaVersion = 9007199254740992; }],
  ['averageHeartRate', (a: RunningArchiveFile) => { a.activities[0].summary.averageHeartRate = 301; }],
  ['steps', (a: RunningArchiveFile) => { a.activities[0].summary.steps = -1; }],
  ['cadenceSpm', (a: RunningArchiveFile) => { a.activities[0].summary.cadenceSpm = 401; }],
  ['elevationGainFeet', (a: RunningArchiveFile) => { a.activities[0].summary.elevationGainFeet = -1; }],
  ['elapsedLabels', (a: RunningArchiveFile) => { a.activities[0].chartData!.elapsedLabels = []; }],
  ['elapsedLabels and heartRate lengths', (a: RunningArchiveFile) => { a.activities[0].chartData!.heartRate = [100]; }],
  ['pace lengths', (a: RunningArchiveFile) => { a.activities[0].chartData!.pace!.labels = []; }],
  ['pace value', (a: RunningArchiveFile) => { a.activities[0].chartData!.pace!.paceMinPerMile = [null, 0]; }],
  ['zone duration', (a: RunningArchiveFile) => { a.activities[0].heartRateZones!.peakSeconds = -1; }],
  ['split', (a: RunningArchiveFile) => { a.activities[0].splits![0].paceFormatted = '  '; }],
])('rejects malformed %s on read and write', async (_name, mutate) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'running-archive-'));
  const file = path.join(dir, 'archive.json');
  try {
    const archive = enrichedArchive();
    mutate(archive);
    await expect(writeArchive(file, archive)).rejects.toThrow('Invalid running archive');
    await writeFile(file, JSON.stringify(archive));
    await expect(readArchive(file)).rejects.toThrow('Invalid running archive');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
