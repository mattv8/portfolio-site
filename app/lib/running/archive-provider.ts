import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { RunningActivityDetail, RunningActivityListItem, RunningActivityRepository, RunningArchiveFile } from '@/types/running';
import { DEFAULT_ACTIVITY_PAGE_SIZE, isValidActivityId } from './constants';

export class InvalidCursorError extends Error {}

let cached: { path: string; mtimeMs: number; archive: RunningArchiveFile } | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function hasFields(value: Record<string, unknown>, strings: string[], numbers: string[]): boolean {
  return strings.every((key) => typeof value[key] === 'string') &&
    numbers.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));
}

function isIntegerInRange(value: unknown, min: number, max = Infinity): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isPositiveNumber(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isPace(value: unknown): boolean {
  return value === null || (isRecord(value) && isStringArray(value.labels) &&
    Array.isArray(value.paceMinPerMile) && value.labels.length === value.paceMinPerMile.length &&
    value.paceMinPerMile.every((point) => point === null || isPositiveNumber(point)));
}

function isZones(value: unknown): boolean {
  return value === null || (isRecord(value) &&
    ['lightSeconds', 'moderateSeconds', 'vigorousSeconds', 'peakSeconds'].every((key) =>
      typeof value[key] === 'number' && Number.isFinite(value[key]) && (value[key] as number) >= 0));
}

function isSplit(value: unknown): boolean {
  return isRecord(value) && isIntegerInRange(value.mile, 1) &&
    isPositiveNumber(value.distanceMeters) && isPositiveNumber(value.durationSeconds) &&
    isPositiveNumber(value.paceMinPerMile) && typeof value.paceFormatted === 'string' &&
    value.paceFormatted.trim().length > 0 && (value.isPartial === undefined || typeof value.isPartial === 'boolean');
}

function isActivity(value: unknown): value is RunningActivityDetail {
  if (!isRecord(value) || !isValidActivityId(value.id) ||
      !hasFields(value, ['date', 'time', 'timestamp', 'paceFormatted', 'activityName', 'type'], ['distance', 'duration', 'pace', 'calories']) ||
      !isRecord(value.summary)) return false;
  if (!hasFields(value.summary, ['startTime', 'activityDate', 'durationFormatted', 'paceFormatted'],
    ['durationSeconds', 'distanceMeters', 'distanceMiles', 'calories', 'paceMinPerMile'])) return false;
  const summary = value.summary;
  if ((summary.averageHeartRate !== undefined && !isIntegerInRange(summary.averageHeartRate, 1, 300)) ||
      (summary.steps !== undefined && !isIntegerInRange(summary.steps, 0)) ||
      (summary.cadenceSpm !== undefined && !isIntegerInRange(summary.cadenceSpm, 1, 400)) ||
      (summary.elevationGainFeet !== undefined && !isIntegerInRange(summary.elevationGainFeet, 0)) ||
      (value.heartRateZones !== undefined && !isZones(value.heartRateZones)) ||
      (value.splits !== undefined && (!Array.isArray(value.splits) || !value.splits.every(isSplit)))) return false;
  const chart = value.chartData;
  return chart === null || (isRecord(chart) && isStringArray(chart.labels) &&
    (chart.elapsedLabels === undefined || (isStringArray(chart.elapsedLabels) && chart.elapsedLabels.length === chart.labels.length &&
      Array.isArray(chart.heartRate) && chart.elapsedLabels.length === chart.heartRate.length)) &&
    (chart.pace === undefined || isPace(chart.pace)) &&
    ['heartRate', 'spo2', 'temperature'].every((key) => Array.isArray(chart[key]) &&
      chart[key].every((point: unknown) => point === null || (typeof point === 'number' && Number.isFinite(point)))));
}

function projectActivity(activity: RunningActivityDetail): RunningActivityDetail {
  const { id, date, time, timestamp, distance, duration, pace, paceFormatted, activityName, type, calories, summary, chartData } = activity;
  return {
    id, date, time, timestamp, distance, duration, pace, paceFormatted, activityName, type, calories,
    summary: {
      startTime: summary.startTime, activityDate: summary.activityDate, durationSeconds: summary.durationSeconds,
      durationFormatted: summary.durationFormatted, distanceMeters: summary.distanceMeters, distanceMiles: summary.distanceMiles,
      calories: summary.calories, paceMinPerMile: summary.paceMinPerMile, paceFormatted: summary.paceFormatted,
      ...(summary.averageHeartRate !== undefined && { averageHeartRate: summary.averageHeartRate }),
      ...(summary.steps !== undefined && { steps: summary.steps }),
      ...(summary.cadenceSpm !== undefined && { cadenceSpm: summary.cadenceSpm }),
      ...(summary.elevationGainFeet !== undefined && { elevationGainFeet: summary.elevationGainFeet }),
    },
    chartData: chartData === null ? null : {
      labels: [...chartData.labels], heartRate: [...chartData.heartRate],
      spo2: [...chartData.spo2], temperature: [...chartData.temperature],
      ...(chartData.elapsedLabels !== undefined && { elapsedLabels: [...chartData.elapsedLabels] }),
      ...(chartData.pace !== undefined && { pace: chartData.pace === null ? null : {
        labels: [...chartData.pace.labels], paceMinPerMile: [...chartData.pace.paceMinPerMile],
      } }),
    },
    ...(activity.heartRateZones !== undefined && { heartRateZones: activity.heartRateZones === null ? null : {
      lightSeconds: activity.heartRateZones.lightSeconds, moderateSeconds: activity.heartRateZones.moderateSeconds,
      vigorousSeconds: activity.heartRateZones.vigorousSeconds, peakSeconds: activity.heartRateZones.peakSeconds,
    } }),
    ...(activity.splits !== undefined && { splits: activity.splits.map((split) => ({
      mile: split.mile, distanceMeters: split.distanceMeters, durationSeconds: split.durationSeconds,
      paceMinPerMile: split.paceMinPerMile, paceFormatted: split.paceFormatted,
      ...(split.isPartial !== undefined && { isPartial: split.isPartial }),
    })) }),
  };
}

function projectListItem(activity: RunningActivityDetail): RunningActivityListItem {
  const { id, date, time, timestamp, distance, duration, pace, paceFormatted, activityName, type, calories, summary } = activity;
  return { id, date, time, timestamp, distance, duration, pace, paceFormatted, activityName, type, calories, summary, chartData: null };
}

function archivePath(): string {
  const configured = process.env.RUNNING_ARCHIVE_PATH;
  if (configured) return path.resolve(configured);
  if (process.env.NODE_ENV === 'production') throw new Error('RUNNING_ARCHIVE_PATH not configured');
  return path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json');
}

async function loadArchive(): Promise<RunningArchiveFile> {
  const resolvedPath = archivePath();
  const info = await stat(/*turbopackIgnore: true*/ resolvedPath);
  if (cached?.path === resolvedPath && cached.mtimeMs === info.mtimeMs) return cached.archive;
  const archive: unknown = JSON.parse(await readFile(/*turbopackIgnore: true*/ resolvedPath, 'utf8'));
  if (!isRecord(archive) || !Array.isArray(archive.activities) ||
      (archive.schemaVersion !== undefined && !isIntegerInRange(archive.schemaVersion, 1)) ||
      typeof archive.lastCacheDate !== 'string' || !archive.activities.every(isActivity) ||
      new Set(archive.activities.map((activity: RunningActivityDetail) => activity.id)).size !== archive.activities.length) {
    throw new Error('Invalid running archive');
  }
  cached = { path: resolvedPath, mtimeMs: info.mtimeMs, archive: {
    lastCacheDate: archive.lastCacheDate, activities: archive.activities.map(projectActivity),
    ...(archive.schemaVersion !== undefined && { schemaVersion: archive.schemaVersion as number }),
  } };
  return cached.archive;
}

function decodeCursor(cursor: string): { afterId: string; lastCacheDate: string } {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error();
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!isRecord(parsed) || typeof parsed.afterId !== 'string' || !parsed.afterId ||
        typeof parsed.lastCacheDate !== 'string' || Object.keys(parsed).length !== 2 ||
        Buffer.from(JSON.stringify(parsed)).toString('base64url') !== cursor) throw new Error();
    return { afterId: parsed.afterId, lastCacheDate: parsed.lastCacheDate };
  } catch {
    throw new InvalidCursorError('Invalid cursor');
  }
}

export async function listActivitiesSnapshot(limit: number, cursor?: string): Promise<{ activities: RunningActivityListItem[]; nextCursor: string | null; lastCacheDate: string }> {
  const { activities, lastCacheDate } = await loadArchive();
  const decoded = cursor === undefined ? undefined : decodeCursor(cursor);
  const index = decoded === undefined ? -1 : activities.findIndex((item) => item.id === decoded.afterId);
  if (decoded && (decoded.lastCacheDate !== lastCacheDate || index === -1 || index === activities.length - 1)) throw new InvalidCursorError('Invalid cursor');
  const size = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.floor(limit))) : DEFAULT_ACTIVITY_PAGE_SIZE;
  const page = activities.slice(index + 1, index + 1 + size).map(projectListItem);
  const hasMore = index + 1 + page.length < activities.length;
  return { activities: page, nextCursor: hasMore ? Buffer.from(JSON.stringify({ afterId: page[page.length - 1].id, lastCacheDate })).toString('base64url') : null, lastCacheDate };
}

export const runningArchiveRepository: RunningActivityRepository = {
  async list(limit, cursor) {
    const { activities, nextCursor } = await listActivitiesSnapshot(limit, cursor);
    return { activities, nextCursor };
  },
  async get(id) {
    return (await loadArchive()).activities.find((item) => item.id === id) ?? null;
  },
};

export async function getArchiveHealth(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  try {
    const archive = await loadArchive();
    return { ok: true, count: archive.activities.length };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Archive unavailable' };
  }
}
