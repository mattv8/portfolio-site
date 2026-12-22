/** @jest-environment node */
import { isPublishableRun, toRunningActivity } from '@/sync/activities.ts';
import type { ExercisePoint, HeartRatePoint } from '@/sync/google-health.ts';

const run: ExercisePoint = {
  dataPointName: 'users/1/dataTypes/exercise/dataPoints/123',
  exercise: {
    interval: { startTime: '2026-01-01T02:00:00Z', startUtcOffset: '-25200s', endTime: '2026-01-01T02:10:00Z', endUtcOffset: '-25200s' },
    exerciseType: 'TREADMILL',
    metricsSummary: { distanceMillimeters: 1609344 },
    activeDuration: '599.6s',
  },
};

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
