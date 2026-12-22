import type { RunningActivityDetail, RunningChartData } from '@/types/running';
import type { ExercisePoint, HeartRatePoint } from './google-health.ts';

const METERS_PER_MILE = 1609.344;
const MAX_CHART_POINTS = 600;
const MAX_PACE_MINUTES_PER_MILE = 20;
const DURATION_FORMAT = /^-?\d+(?:\.\d+)?s$/;
const RUN_TYPES = new Set(['RUNNING', 'TRAIL_RUN', 'TRACK_RUN', 'INCLINE_RUN', 'STROLLER_RUN', 'ULTRA_RUNNING', 'SKYRUNNING', 'TREADMILL']);

function validTime(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function validDuration(value: unknown): value is string {
  return typeof value === 'string' && DURATION_FORMAT.test(value) && Number.isFinite(Number(value.slice(0, -1)));
}

function isPlainObject(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function validateExercise(point: ExercisePoint): void {
  const exercise = point?.exercise;
  const interval = exercise?.interval;
  if (typeof exercise?.exerciseType !== 'string' || !exercise.exerciseType.trim() || !validTime(interval?.startTime)) {
    throw new Error('Invalid exercise data');
  }
  if (!RUN_TYPES.has(exercise.exerciseType)) return;
  const metrics = exercise.metricsSummary;
  if (!isPlainObject(interval) || (metrics !== undefined && !isPlainObject(metrics))) {
    throw new Error('Invalid exercise data');
  }
  const validMetric = (value: unknown) => value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
  if (!validTime(interval.endTime) || Date.parse(interval.endTime) < Date.parse(interval.startTime) ||
      !validDuration(interval.startUtcOffset) ||
      !Number.isFinite(new Date(Date.parse(interval.startTime) + Number(interval.startUtcOffset.slice(0, -1)) * 1000).getTime()) ||
      (exercise.activeDuration !== undefined && (!validDuration(exercise.activeDuration) || Number(exercise.activeDuration.slice(0, -1)) < 0)) ||
      !validMetric(metrics?.distanceMillimeters) || !validMetric(metrics?.caloriesKcal) ||
      typeof point.dataPointName !== 'string' || !/\d+$/.test(point.dataPointName)) {
    throw new Error('Invalid exercise data');
  }
}

function durationSeconds(point: ExercisePoint): number {
  const duration = point.exercise.activeDuration;
  return duration === undefined
    ? (Date.parse(point.exercise.interval.endTime) - Date.parse(point.exercise.interval.startTime)) / 1000
    : Number(duration.replace(/s$/, ''));
}

function localParts(timestamp: string, offset: string): { date: string; time: string } {
  const seconds = Number(offset.replace(/s$/, ''));
  const local = new Date(Date.parse(timestamp) + seconds * 1000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 19) };
}

function formattedDuration(seconds: number): string {
  const rounded = Math.round(seconds);
  return [Math.floor(rounded / 3600), Math.floor(rounded / 60) % 60, rounded % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

function parseSamples(points: HeartRatePoint[]): { time: number; offset: string; bpm: number }[] {
  return points.flatMap((point) => {
    const sample = point?.heartRate;
    const time = sample?.sampleTime?.physicalTime;
    const offset = sample?.sampleTime?.utcOffset;
    const bpm = sample?.beatsPerMinute;
    if (typeof time !== 'string' || !validDuration(offset) || typeof bpm !== 'string' || !/^\d+$/.test(bpm)) return [];
    const parsedTime = Date.parse(time);
    const parsedBpm = Number(bpm);
    if (!Number.isFinite(parsedTime) || parsedBpm < 1 || parsedBpm > 300 ||
        !Number.isFinite(new Date(parsedTime + Number(offset.slice(0, -1)) * 1000).getTime())) return [];
    return [{ time: parsedTime, offset, bpm: parsedBpm }];
  }).sort((a, b) => a.time - b.time);
}

function chartData(points: HeartRatePoint[]): RunningChartData | null {
  const samples = parseSamples(points);
  if (!samples.length) return null;
  const labels: string[] = [];
  const heartRate: number[] = [];
  const bucketSize = Math.ceil(samples.length / MAX_CHART_POINTS);
  for (let i = 0; i < samples.length; i += bucketSize) {
    const bucket = samples.slice(i, i + bucketSize);
    labels.push(localParts(new Date(bucket[0].time).toISOString(), bucket[0].offset).time);
    heartRate.push(Math.round(bucket.reduce((sum, sample) => sum + sample.bpm, 0) / bucket.length));
  }
  return { labels, heartRate, spo2: labels.map(() => null), temperature: labels.map(() => null) };
}

export function isPublishableRun(point: ExercisePoint): boolean {
  validateExercise(point);
  if (!RUN_TYPES.has(point.exercise.exerciseType)) return false;
  const distance = (point.exercise.metricsSummary?.distanceMillimeters ?? 0) / 1000;
  const duration = durationSeconds(point);
  return Number.isFinite(distance) && Number.isFinite(duration) &&
    distance > 0 && duration > 0 && duration / 60 / (distance / METERS_PER_MILE) <= MAX_PACE_MINUTES_PER_MILE;
}

export function toRunningActivity(point: ExercisePoint, heartRate: HeartRatePoint[]): RunningActivityDetail {
  validateExercise(point);
  const id = point.dataPointName.match(/(\d+)$/)?.[1];
  if (!id) throw new Error('Exercise point has no numeric id');
  const { interval, metricsSummary, exerciseType } = point.exercise;
  const timestamp = new Date(interval.startTime).toISOString();
  const { date, time } = localParts(timestamp, interval.startUtcOffset);
  const duration = durationSeconds(point);
  const distanceMeters = (metricsSummary?.distanceMillimeters ?? 0) / 1000;
  const miles = distanceMeters / METERS_PER_MILE;
  const distance = Math.round(miles * 100) / 100;
  const pace = duration / 60 / miles;
  const paceSeconds = Math.round(pace * 60);
  const paceFormatted = `${Math.floor(paceSeconds / 60)}:${String(paceSeconds % 60).padStart(2, '0')}`;
  const calories = Math.round(metricsSummary?.caloriesKcal ?? 0);
  const activityName = exerciseType === 'TREADMILL' ? 'Treadmill run' : 'Run';
  return {
    id: `gh-${id}`, date, time, timestamp, distance, duration, pace, paceFormatted, activityName, type: activityName, calories,
    summary: { startTime: timestamp, activityDate: date, durationSeconds: duration, durationFormatted: formattedDuration(duration),
      distanceMeters, distanceMiles: distance, calories, paceMinPerMile: pace, paceFormatted },
    chartData: chartData(heartRate),
  };
}
