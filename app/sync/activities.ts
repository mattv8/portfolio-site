import type { RunningActivityDetail, RunningChartData, RunningHeartRateZones, RunningPaceSeries, RunningSplit } from '@/types/running';
import type { DistancePoint, ExercisePoint, HeartRatePoint } from './google-health.ts';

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

function parseNonNegInt(value: unknown): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function parseNonNegDuration(value: unknown): number | undefined {
  if (!validDuration(value)) return undefined;
  const seconds = Number(value.slice(0, -1));
  return seconds >= 0 ? seconds : undefined;
}

function formatPace(pace: number): string {
  const seconds = Math.round(pace * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatElapsed(seconds: number): string {
  const rounded = Math.round(Math.max(0, seconds));
  const minutes = Math.floor(rounded / 60);
  const rest = String(rounded % 60).padStart(2, '0');
  return rounded >= 3600 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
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

function paceSeries(points: DistancePoint[], start: number, end: number): RunningPaceSeries | null {
  const clipped = points.flatMap((point) => {
    const distance = point?.distance;
    const startMs = validTime(distance?.interval?.startTime) ? Date.parse(distance.interval.startTime) : NaN;
    const endMs = validTime(distance?.interval?.endTime) ? Date.parse(distance.interval.endTime) : NaN;
    const raw = distance?.millimeters;
    if ((typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+(?:\.\d+)?$/.test(raw))) ||
        !Number.isFinite(Number(raw)) || Number(raw) < 0 || !Number.isFinite(startMs) || !Number.isFinite(endMs) ||
        endMs <= startMs || endMs <= start || startMs >= end) return [];
    const bucketSeconds = (endMs - startMs) / 1000;
    const effectiveStart = Math.max(startMs, start);
    const effectiveSeconds = (Math.min(endMs, end) - effectiveStart) / 1000;
    if (effectiveSeconds < 1) return [];
    const distanceMeters = (Number(raw) / 1000) * (effectiveSeconds / bucketSeconds);
    const pace = effectiveSeconds / 60 / (distanceMeters / METERS_PER_MILE);
    const rounded = Math.round(pace * 100) / 100;
    return [{ startMs, effectiveStart, effectiveSeconds, distanceMeters,
      pause: distanceMeters * 60 / effectiveSeconds < 40 || !Number.isFinite(pace) || pace > 40 || rounded <= 0 }];
  }).sort((a, b) => a.startMs - b.startMs);
  const labels: string[] = [];
  const paceMinPerMile: (number | null)[] = [];
  const bucketSize = Math.ceil(clipped.length / MAX_CHART_POINTS);
  for (let i = 0; i < clipped.length; i += bucketSize) {
    const group = clipped.slice(i, i + bucketSize);
    const moving = group.filter((item) => !item.pause);
    const seconds = moving.reduce((sum, item) => sum + item.effectiveSeconds, 0);
    const meters = moving.reduce((sum, item) => sum + item.distanceMeters, 0);
    const pace = seconds / 60 / (meters / METERS_PER_MILE);
    const rounded = Math.round(pace * 100) / 100;
    labels.push(formatElapsed((group[0].effectiveStart - start) / 1000));
    paceMinPerMile.push(Number.isFinite(pace) && pace <= 40 && rounded > 0 ? rounded : null);
  }
  return paceMinPerMile.some((value) => value !== null) ? { labels, paceMinPerMile } : null;
}

function chartData(samples: ReturnType<typeof parseSamples>, pace: RunningPaceSeries | null, start: number): RunningChartData | null {
  if (!samples.length && !pace) return null;
  const labels: string[] = [];
  const elapsedLabels: string[] = [];
  const heartRate: number[] = [];
  const bucketSize = Math.ceil(samples.length / MAX_CHART_POINTS);
  for (let i = 0; i < samples.length; i += bucketSize) {
    const bucket = samples.slice(i, i + bucketSize);
    labels.push(localParts(new Date(bucket[0].time).toISOString(), bucket[0].offset).time);
    elapsedLabels.push(formatElapsed((bucket[0].time - start) / 1000));
    heartRate.push(Math.round(bucket.reduce((sum, sample) => sum + sample.bpm, 0) / bucket.length));
  }
  return { labels, heartRate, spo2: labels.map(() => null), temperature: labels.map(() => null), elapsedLabels, ...(pace && { pace }) };
}

function parseZones(value: unknown): RunningHeartRateZones | undefined {
  if (!isPlainObject(value)) return undefined;
  const zones = value as Record<string, unknown>;
  const values = ['lightTime', 'moderateTime', 'vigorousTime', 'peakTime'].map((key) =>
    Object.hasOwn(zones, key) ? parseNonNegDuration(zones[key]) : 0);
  if (values.some((item) => item === undefined)) return undefined;
  const [lightSeconds, moderateSeconds, vigorousSeconds, peakSeconds] = values as number[];
  return lightSeconds + moderateSeconds + vigorousSeconds + peakSeconds > 0
    ? { lightSeconds, moderateSeconds, vigorousSeconds, peakSeconds } : undefined;
}

function parseSplits(value: unknown): RunningSplit[] {
  if (!Array.isArray(value)) return [];
  const splits: RunningSplit[] = [];
  for (const item of value) {
    if (!isPlainObject(item) || (item.splitType !== undefined && item.splitType !== 'DISTANCE') || !isPlainObject(item.metricsSummary)) continue;
    const millimeters = item.metricsSummary.distanceMillimeters;
    if (typeof millimeters !== 'number' || !Number.isFinite(millimeters) || millimeters <= 0) continue;
    const distanceMeters = millimeters / 1000;
    const durationSeconds = parseNonNegDuration(item.activeDuration) ??
      (validTime(item.startTime) && validTime(item.endTime) ? (Date.parse(item.endTime) - Date.parse(item.startTime)) / 1000 : NaN);
    const paceMinPerMile = durationSeconds / 60 / (distanceMeters / METERS_PER_MILE);
    if (!(durationSeconds > 0) || !Number.isFinite(paceMinPerMile) || paceMinPerMile <= 0) continue;
    splits.push({ mile: splits.length + 1, distanceMeters, durationSeconds, paceMinPerMile,
      paceFormatted: formatPace(paceMinPerMile), ...(distanceMeters < 0.98 * METERS_PER_MILE && { isPartial: true }) });
  }
  return splits;
}

export function isPublishableRun(point: ExercisePoint): boolean {
  validateExercise(point);
  if (!RUN_TYPES.has(point.exercise.exerciseType)) return false;
  const distance = (point.exercise.metricsSummary?.distanceMillimeters ?? 0) / 1000;
  const duration = durationSeconds(point);
  return Number.isFinite(distance) && Number.isFinite(duration) &&
    distance > 0 && duration > 0 && duration / 60 / (distance / METERS_PER_MILE) <= MAX_PACE_MINUTES_PER_MILE;
}

export function toRunningActivity(point: ExercisePoint, heartRate: HeartRatePoint[], distancePoints: DistancePoint[] = []): RunningActivityDetail {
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
  const paceFormatted = formatPace(pace);
  const calories = Math.round(metricsSummary?.caloriesKcal ?? 0);
  const activityName = exerciseType === 'TREADMILL' ? 'Treadmill run' : 'Run';
  const samples = parseSamples(heartRate);
  const specifiedHeartRate = parseNonNegInt(metricsSummary?.averageHeartRateBeatsPerMinute);
  const averageHeartRate = specifiedHeartRate && specifiedHeartRate <= 300 ? specifiedHeartRate
    : samples.length ? Math.round(samples.reduce((sum, sample) => sum + sample.bpm, 0) / samples.length) : undefined;
  const steps = parseNonNegInt(metricsSummary?.steps);
  const cadence = steps && duration > 0 ? Math.round(steps / (duration / 60)) : 0;
  const elevation = metricsSummary?.elevationGainMillimeters;
  const elevationGainFeet = typeof elevation === 'number' && Number.isFinite(elevation) && elevation > 0 ? Math.round(elevation / 304.8) : 0;
  const heartRateZones = parseZones(metricsSummary?.heartRateZoneDurations);
  const splits = parseSplits(point.exercise.splits);
  const start = Date.parse(interval.startTime);
  const series = paceSeries(distancePoints, start, Date.parse(interval.endTime));
  return {
    id: `gh-${id}`, date, time, timestamp, distance, duration, pace, paceFormatted, activityName, type: activityName, calories,
    summary: { startTime: timestamp, activityDate: date, durationSeconds: duration, durationFormatted: formattedDuration(duration),
      distanceMeters, distanceMiles: distance, calories, paceMinPerMile: pace, paceFormatted,
      ...(averageHeartRate !== undefined && { averageHeartRate }), ...(steps !== undefined && { steps }),
      ...(cadence >= 1 && cadence <= 400 && { cadenceSpm: cadence }), ...(elevationGainFeet > 0 && { elevationGainFeet }) },
    chartData: chartData(samples, series, start),
    ...(heartRateZones && { heartRateZones }), ...(splits.length > 0 && { splits }),
  };
}
