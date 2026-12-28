/** @jest-environment node */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isPublishableRun, toRunningActivity } from '@/sync/activities.ts';
import { writeArchive } from '@/sync/archive.ts';
import type { ExercisePoint, HeartRatePoint } from '@/sync/google-health.ts';
import type { DistancePoint } from '@/sync/google-health.ts';

const run: ExercisePoint = {
  dataPointName: 'users/1/dataTypes/exercise/dataPoints/123',
  exercise: {
    interval: { startTime: '2026-01-01T02:00:00Z', startUtcOffset: '-25200s', endTime: '2026-01-01T02:10:00Z', endUtcOffset: '-25200s' },
    exerciseType: 'TREADMILL',
    metricsSummary: { distanceMillimeters: 1609344 },
    activeDuration: '599.6s',
  },
};

const distancePoint = (start: string, end: string, millimeters: string | number): DistancePoint => ({
  distance: { interval: { startTime: start, endTime: end }, millimeters },
});

test('treats raw paces just above 40 min/mi as pauses even when they round to 40.00', () => {
  const points = [
    distancePoint('2026-01-01T02:01:00Z', '2026-01-01T02:02:00Z', 160000),
    distancePoint('2026-01-01T02:02:00Z', '2026-01-01T02:03:00Z', 40230),
  ];
  expect(toRunningActivity(run, [], points).chartData?.pace).toEqual({ labels: ['1:00', '2:00'], paceMinPerMile: [10.06, null] });
});

test('creates elapsed labels and pace series from sorted clipped distance buckets', () => {
  const samples = ['2026-01-01T02:00:00Z', '2026-01-01T03:05:00Z'].map((physicalTime) => ({
    heartRate: { sampleTime: { physicalTime, utcOffset: '0s' }, beatsPerMinute: '140' },
  }));
  const points = [
    distancePoint('2026-01-01T02:09:30Z', '2026-01-01T02:10:00Z', '80000'),
    distancePoint('2026-01-01T02:01:00Z', '2026-01-01T02:02:00Z', 1000),
    distancePoint('2026-01-01T01:59:30Z', '2026-01-01T02:00:30Z', 160000),
    distancePoint('bad', '2026-01-01T02:03:00Z', 50000),
  ];
  const chart = toRunningActivity(run, samples, points).chartData;
  expect(chart?.elapsedLabels).toEqual(['0:00', '1:05:00']);
  expect(chart?.pace).toEqual({ labels: ['0:00', '1:00', '9:30'], paceMinPerMile: [10.06, null, 10.06] });
});

test('drops boundary slivers and invalid rounded paces before writing the archive', async () => {
  const points = [
    distancePoint('2026-01-01T02:01:00Z', '2026-01-01T02:02:00Z', 160000),
    distancePoint('2026-01-01T02:02:00Z', '2026-01-01T02:03:00Z', 1e9),
    distancePoint('2026-01-01T02:09:59.990Z', '2026-01-01T02:10:59.990Z', 160000),
  ];
  const activity = toRunningActivity(run, [], points);
  expect(activity.chartData?.pace).toEqual({ labels: ['1:00', '2:00'], paceMinPerMile: [10.06, null] });
  const directory = await mkdtemp(join(tmpdir(), 'running-pace-'));
  try {
    await expect(writeArchive(join(directory, 'archive.json'), {
      lastCacheDate: '2026-01-01T02:10:00Z', activities: [activity],
    })).resolves.toBeUndefined();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('handles pace-only, all-pause, and capped distance series', () => {
  const pause = distancePoint('2026-01-01T02:00:00Z', '2026-01-01T02:01:00Z', 1000);
  expect(toRunningActivity(run, [], [pause]).chartData).toBeNull();
  const points = Array.from({ length: 601 }, (_, index) => distancePoint(
    new Date(Date.parse(run.exercise.interval.startTime) + index * 1000).toISOString(),
    new Date(Date.parse(run.exercise.interval.startTime) + (index + 1) * 1000).toISOString(), 3000));
  const chart = toRunningActivity(run, [], points).chartData;
  expect(chart?.heartRate).toEqual([]);
  expect(chart?.elapsedLabels).toEqual([]);
  expect(chart?.pace?.labels.length).toBeLessThanOrEqual(600);
  expect(chart?.pace?.paceMinPerMile[0]).not.toBeNull();
});

test('extracts optional statistics, zones and valid splits', () => {
  const enriched: ExercisePoint = { ...run, exercise: { ...run.exercise,
    metricsSummary: { ...run.exercise.metricsSummary, averageHeartRateBeatsPerMinute: '155', steps: '1600',
      elevationGainMillimeters: 3048, heartRateZoneDurations: { lightTime: '60s', peakTime: '30s' } },
    splits: [
      { splitType: 'DISTANCE', activeDuration: '599.6s', metricsSummary: { distanceMillimeters: 1609344 } },
      { activeDuration: '300s', metricsSummary: { distanceMillimeters: 804672 } },
      { splitType: 'TIME', activeDuration: '30s', metricsSummary: { distanceMillimeters: 10000 } },
      { activeDuration: 'bad', metricsSummary: { distanceMillimeters: 10000 } },
    ],
  } };
  const activity = toRunningActivity(enriched, []);
  expect(activity.summary).toMatchObject({ averageHeartRate: 155, steps: 1600, cadenceSpm: 160, elevationGainFeet: 10 });
  expect(activity.heartRateZones).toEqual({ lightSeconds: 60, moderateSeconds: 0, vigorousSeconds: 0, peakSeconds: 30 });
  expect(activity.splits).toMatchObject([{ mile: 1, paceFormatted: '10:00' }, { mile: 2, isPartial: true }]);
  expect(activity.splits?.[0]).not.toHaveProperty('isPartial');
});

test('numbers the usable distance split after one missing metrics', () => {
  const point: ExercisePoint = { ...run, exercise: { ...run.exercise, splits: [
    { splitType: 'DISTANCE', activeDuration: '600s' },
    { splitType: 'DISTANCE', activeDuration: '600s', metricsSummary: { distanceMillimeters: 1609344 } },
  ] } };
  expect(toRunningActivity(point, []).splits).toMatchObject([{ mile: 1, paceFormatted: '10:00' }]);
});

test('uses active duration for summary while pace buckets retain elapsed pause gaps', () => {
  const point = { ...run, exercise: { ...run.exercise, activeDuration: '480s' } };
  const points = [
    distancePoint('2026-01-01T02:00:00Z', '2026-01-01T02:01:00Z', 160000),
    distancePoint('2026-01-01T02:01:00Z', '2026-01-01T02:02:00Z', 1000),
    distancePoint('2026-01-01T02:02:00Z', '2026-01-01T02:03:00Z', 160000),
  ];
  const activity = toRunningActivity(point, [], points);
  expect(activity.duration).toBe(480);
  expect(activity.summary.durationSeconds).toBe(480);
  expect(activity.chartData?.pace).toEqual({ labels: ['0:00', '1:00', '2:00'], paceMinPerMile: [10.06, null, 10.06] });
});

test('omits invalid optional stats and falls back to sample heart rate', () => {
  const sample = (bpm: string): HeartRatePoint => ({ heartRate: {
    sampleTime: { physicalTime: '2026-01-01T02:00:00Z', utcOffset: '0s' }, beatsPerMinute: bpm,
  } });
  for (const heartRateZoneDurations of [{ lightTime: '0s' }, { lightTime: 'bad' }]) {
    const point: ExercisePoint = { ...run, exercise: { ...run.exercise, metricsSummary: {
      ...run.exercise.metricsSummary, steps: '-1', elevationGainMillimeters: 0, heartRateZoneDurations,
    } } };
    const activity = toRunningActivity(point, [sample('120'), sample('141')]);
    expect(activity.summary.averageHeartRate).toBe(131);
    expect(activity.summary).not.toHaveProperty('steps');
    expect(activity.summary).not.toHaveProperty('elevationGainFeet');
    expect(activity).not.toHaveProperty('heartRateZones');
  }
});

test('converts local date, treadmill, missing calories and rounded pace', () => {
  expect(isPublishableRun(run)).toBe(true);
  const activity = toRunningActivity(run, []);
  expect(activity).toMatchObject({ id: 'gh-123', date: '2025-12-31', time: '19:00:00', activityName: 'Treadmill run', calories: 0, paceFormatted: '10:00', chartData: null });
  expect(isPublishableRun({ ...run, exercise: { ...run.exercise, metricsSummary: {} } })).toBe(false);
});

test('sorts and averages heart rate into no more than 600 buckets', () => {
  const samples: HeartRatePoint[] = Array.from({ length: 1200 }, (_, i) => ({
    heartRate: { sampleTime: { physicalTime: new Date(Date.UTC(2026, 0, 1, 2, 0, 1199 - i)).toISOString(), utcOffset: '-25200s' }, beatsPerMinute: String((1199 - i) % 2 ? 102 : 100) },
  }));
  const chart = toRunningActivity(run, samples).chartData!;
  expect(chart.labels).toHaveLength(600);
  expect(chart.labels[0]).toBe('19:00:00');
  expect(chart.heartRate[0]).toBe(101);
  expect(chart.spo2).toEqual(Array(600).fill(null));
});

test('filters invalid samples, rejects invalid identifiers and falls back to elapsed time', () => {
  const withoutDuration = { ...run, exercise: { ...run.exercise, activeDuration: undefined } };
  expect(toRunningActivity(withoutDuration, []).duration).toBe(600);
  expect(() => toRunningActivity({ ...run, dataPointName: 'missing' }, [])).toThrow();
  expect(toRunningActivity(run, [{ heartRate: { sampleTime: { physicalTime: 'bad', utcOffset: '0s' }, beatsPerMinute: '100' } }]).chartData).toBeNull();
  expect(isPublishableRun({ ...run, exercise: { ...run.exercise, activeDuration: '1201s' } })).toBe(false);
});

test('rejects malformed run data before classifying, with a fixed error', () => {
  const invalid: ExercisePoint[] = [
    { ...run, dataPointName: 'private-data' },
    { ...run, exercise: { ...run.exercise, exerciseType: '' } },
    { ...run, exercise: { ...run.exercise, interval: { ...run.exercise.interval, startTime: 'bad' } } },
    { ...run, exercise: { ...run.exercise, interval: { ...run.exercise.interval, endTime: 'bad' } } },
    { ...run, exercise: { ...run.exercise, activeDuration: undefined, interval: { ...run.exercise.interval, endTime: '2026-01-01T01:59:59Z' } } },
    { ...run, exercise: { ...run.exercise, interval: { ...run.exercise.interval, startUtcOffset: '12' } } },
    { ...run, exercise: { ...run.exercise, activeDuration: '-2s' } },
    { ...run, exercise: { ...run.exercise, activeDuration: '1.s' } },
    { ...run, exercise: { ...run.exercise, metricsSummary: { distanceMillimeters: -1 } } },
    { ...run, exercise: { ...run.exercise, metricsSummary: { caloriesKcal: NaN } } },
  ];
  for (const point of invalid) expect(() => isPublishableRun(point)).toThrow('Invalid exercise data');
  expect(isPublishableRun({ ...run, dataPointName: '', exercise: { ...run.exercise, exerciseType: 'WALKING', interval: { ...run.exercise.interval, endTime: 'bad' }, activeDuration: '-1s' } })).toBe(false);
});

test('ignores malformed heart rate samples without losing valid neighbours', () => {
  const sample = (bpm: unknown, offset: unknown, time = '2026-01-01T02:00:00Z') =>
    ({ heartRate: { sampleTime: { physicalTime: time, utcOffset: offset }, beatsPerMinute: bpm } }) as HeartRatePoint;
  const samples = [sample('120', '0s'), sample('120.5', '0s'), sample('301', '0s'), sample('0', '0s'),
    sample(100, '0s'), sample('100', null), sample('100', '1'), sample('100', '0s', 'bad'), sample('140', '-1s')];
  expect(toRunningActivity(run, samples).chartData?.heartRate).toEqual([120, 140]);
});
