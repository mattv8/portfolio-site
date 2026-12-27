import { open, readFile, rename, unlink } from 'node:fs/promises';
import type { RunningActivityDetail, RunningArchiveFile, RunningChartData } from '@/types/running';
import { isRunningArchive } from './archive-schema.ts';

const MAX_MATCH_DIFFERENCE_MS = 60_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function validateArchive(value: unknown, requireActivity = false): asserts value is RunningArchiveFile {
  if (!isRunningArchive(value) || (requireActivity && value.activities.length === 0)) {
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
  const existingById = new Map<string, number>();
  existing.forEach((activity, index) => {
    if (!existingById.has(activity.id)) existingById.set(activity.id, index);
  });
  uniqueFetched.forEach((activity, fetchedIndex) => {
    const index = existingById.get(activity.id);
    if (index !== undefined) {
      used.add(index);
      matches.set(fetchedIndex, index);
    }
  });
  const legacy = matches.size === uniqueFetched.length ? [] : existing.flatMap((item, index) => {
    if (used.has(index) || item.id.startsWith('gh-')) return [];
    const timestamp = Date.parse(item.timestamp);
    return Number.isNaN(timestamp) ? [] : [{ index, timestamp }];
  }).sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);
  const pairs: { fetchedIndex: number; existingIndex: number; difference: number }[] = [];
  uniqueFetched.forEach((activity, fetchedIndex) => {
    if (matches.has(fetchedIndex)) return;
    const timestamp = Date.parse(activity.timestamp);
    if (Number.isNaN(timestamp)) return;
    let low = 0;
    let high = legacy.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (legacy[middle].timestamp < timestamp - MAX_MATCH_DIFFERENCE_MS) low = middle + 1;
      else high = middle;
    }
    for (let i = low; i < legacy.length && legacy[i].timestamp <= timestamp + MAX_MATCH_DIFFERENCE_MS; i++) {
      pairs.push({ fetchedIndex, existingIndex: legacy[i].index, difference: Math.abs(legacy[i].timestamp - timestamp) });
    }
  });
  pairs.sort((a, b) => a.difference - b.difference ||
    uniqueFetched[a.fetchedIndex].id.localeCompare(uniqueFetched[b.fetchedIndex].id) ||
    existing[a.existingIndex].id.localeCompare(existing[b.existingIndex].id) ||
    a.fetchedIndex - b.fetchedIndex || a.existingIndex - b.existingIndex);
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
