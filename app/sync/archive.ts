import { open, readFile, rename, unlink } from 'node:fs/promises';
import type { RunningActivityDetail, RunningArchiveFile, RunningChartData } from '@/types/running';

const MAX_MATCH_DIFFERENCE_MS = 60_000;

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
  if (!isRecord(value) || typeof value.id !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(value.id) ||
      !hasFields(value, ['date', 'time', 'timestamp', 'paceFormatted', 'activityName', 'type'], ['distance', 'duration', 'pace', 'calories']) ||
      !isRecord(value.summary) || !hasFields(value.summary, ['startTime', 'activityDate', 'durationFormatted', 'paceFormatted'],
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

function validateArchive(value: unknown, requireActivity = false): asserts value is RunningArchiveFile {
  if (!isRecord(value) || typeof value.lastCacheDate !== 'string' || !Array.isArray(value.activities) ||
      (value.schemaVersion !== undefined && !isIntegerInRange(value.schemaVersion, 1)) ||
      (requireActivity && value.activities.length === 0) || !value.activities.every(isActivity) ||
      new Set(value.activities.map((activity: RunningActivityDetail) => activity.id)).size !== value.activities.length) {
    throw new Error('Invalid running archive');
  }
}

export async function readArchive(path: string): Promise<RunningArchiveFile> {
  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { lastCacheDate: '', activities: [] };
    throw error;
  }
  let archive: unknown;
  try {
    archive = JSON.parse(content);
  } catch {
    throw new Error('Invalid running archive');
  }
  validateArchive(archive);
  return archive;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && deepEqual(a[key], b[key]));
  }
  return false;
}

function deduplicateFetched(fetched: RunningActivityDetail[]): RunningActivityDetail[] {
  const byId = new Map<string, RunningActivityDetail>();
  for (const activity of fetched) {
    const existing = byId.get(activity.id);
    if (!existing) {
      byId.set(activity.id, activity);
      continue;
    }
    if (!deepEqual({ ...existing, chartData: null }, { ...activity, chartData: null })) {
      throw new Error('Conflicting duplicate activity');
    }
    if (existing.chartData === null) {
      byId.set(activity.id, activity);
    } else if (activity.chartData !== null && !deepEqual(existing.chartData, activity.chartData)) {
      throw new Error('Conflicting duplicate activity');
    }
  }
  return [...byId.values()];
}

function hasSeries(series: (number | null)[]): boolean {
  return series.some((value) => value !== null);
}

function mergeChartData(existingChart: RunningChartData | null, fetchedChart: RunningChartData | null): RunningChartData | null {
  if (fetchedChart === null) return existingChart;
  if (existingChart === null) return fetchedChart;
  const hasPrimarySeries = (chart: RunningChartData) => [chart.heartRate, chart.spo2, chart.temperature].some(hasSeries);
  const primary = hasPrimarySeries(fetchedChart) || !hasPrimarySeries(existingChart) ? fetchedChart : existingChart;
  const sameLabels = deepEqual(existingChart.labels, fetchedChart.labels);
  const keepStored = (key: 'spo2' | 'temperature') =>
    primary === fetchedChart && sameLabels && !hasSeries(fetchedChart[key]) && hasSeries(existingChart[key])
      ? existingChart[key] : primary[key];
  const { labels, heartRate, elapsedLabels } = primary;
  const pace = fetchedChart.pace != null ? fetchedChart.pace : existingChart.pace;
  return { labels, heartRate, spo2: keepStored('spo2'), temperature: keepStored('temperature'),
    ...(elapsedLabels !== undefined && { elapsedLabels }), ...(pace !== undefined && { pace }) };
}

export function mergeActivities({ existing, fetched, removableSince }: {
  existing: RunningActivityDetail[]; fetched: RunningActivityDetail[]; removableSince: string | null;
}): RunningActivityDetail[] {
  const uniqueFetched = deduplicateFetched(fetched);
  const used = new Set<number>();
  const matches = new Map<number, number>();
  const fetchedIds = new Set(uniqueFetched.map((activity) => activity.id));
  uniqueFetched.forEach((activity, fetchedIndex) => {
    const index = existing.findIndex((item, i) => !used.has(i) && item.id === activity.id);
    if (index >= 0) {
      used.add(index);
      matches.set(fetchedIndex, index);
    }
  });
  const pairs: { fetchedIndex: number; existingIndex: number; difference: number }[] = [];
  uniqueFetched.forEach((activity, fetchedIndex) => {
    if (matches.has(fetchedIndex)) return;
    existing.forEach((item, existingIndex) => {
      if (used.has(existingIndex) || item.id.startsWith('gh-')) return;
      const difference = Math.abs(Date.parse(item.timestamp) - Date.parse(activity.timestamp));
      if (difference <= MAX_MATCH_DIFFERENCE_MS) pairs.push({ fetchedIndex, existingIndex, difference });
    });
  });
  pairs.sort((a, b) => a.difference - b.difference ||
    uniqueFetched[a.fetchedIndex].id.localeCompare(uniqueFetched[b.fetchedIndex].id) ||
    existing[a.existingIndex].id.localeCompare(existing[b.existingIndex].id));
  for (const pair of pairs) {
    if (matches.has(pair.fetchedIndex) || used.has(pair.existingIndex)) continue;
    matches.set(pair.fetchedIndex, pair.existingIndex);
    used.add(pair.existingIndex);
  }
  const merged = uniqueFetched.map((activity, index) => {
    const matched = matches.get(index);
    return matched !== undefined
      ? { ...activity, chartData: mergeChartData(existing[matched].chartData, activity.chartData) } : activity;
  });
  existing.forEach((activity, i) => {
    if (used.has(i) || fetchedIds.has(activity.id)) return;
    if (activity.id.startsWith('gh-') && removableSince !== null &&
        Date.parse(activity.timestamp) >= Date.parse(removableSince)) return;
    merged.push(activity);
  });
  return [...new Map(merged.map((activity) => [activity.id, activity])).values()]
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || a.id.localeCompare(b.id));
}

export async function writeArchive(path: string, archive: RunningArchiveFile): Promise<void> {
  const serialized = JSON.stringify(archive, null, 2);
  validateArchive(JSON.parse(serialized), true);
  const temporaryPath = `${path}.tmp`;
  let created = false;
  try {
    await unlink(temporaryPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    const file = await open(temporaryPath, 'wx', 0o644);
    created = true;
    try {
      await file.chmod(0o644);
      await file.writeFile(serialized);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporaryPath, path);
  } catch (error) {
    if (created) await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}
