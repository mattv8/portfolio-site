import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { RunningActivityDetail, RunningActivityListItem, RunningActivityRepository, RunningArchiveFile } from '@/types/running';
import { DEFAULT_ACTIVITY_PAGE_SIZE } from './constants';
import { isRunningArchive } from '../../sync/archive-schema.ts';

export class InvalidCursorError extends Error {}

type ArchiveSnapshot = { archive: RunningArchiveFile; positions: Map<string, number> };
let cached: ({ path: string; mtimeMs: number } & ArchiveSnapshot) | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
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

async function loadArchive(): Promise<ArchiveSnapshot> {
  const resolvedPath = archivePath();
  const info = await stat(/*turbopackIgnore: true*/ resolvedPath);
  if (cached?.path === resolvedPath && cached.mtimeMs === info.mtimeMs) return cached;
  const archive: unknown = JSON.parse(await readFile(/*turbopackIgnore: true*/ resolvedPath, 'utf8'));
  if (!isRunningArchive(archive)) {
    throw new Error('Invalid running archive');
  }
  const projectedArchive: RunningArchiveFile = {
    lastCacheDate: archive.lastCacheDate, activities: archive.activities.map(projectActivity),
    ...(archive.schemaVersion !== undefined && { schemaVersion: archive.schemaVersion as number }),
  };
  const positions = new Map(projectedArchive.activities.map((activity, index) => [activity.id, index]));
  cached = { path: resolvedPath, mtimeMs: info.mtimeMs, archive: projectedArchive, positions };
  return cached;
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
  const { archive: { activities, lastCacheDate }, positions } = await loadArchive();
  const decoded = cursor === undefined ? undefined : decodeCursor(cursor);
  const index = decoded === undefined ? -1 : positions.get(decoded.afterId) ?? -1;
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
    const { archive, positions } = await loadArchive();
    const index = positions.get(id);
    return index === undefined ? null : archive.activities[index];
  },
};

export async function getArchiveHealth(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  try {
    const { archive } = await loadArchive();
    return { ok: true, count: archive.activities.length };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Archive unavailable' };
  }
}
