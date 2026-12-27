import type { RunningActivityDetail, RunningArchiveFile } from '../types/running';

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

export function isRunningArchive(value: unknown): value is RunningArchiveFile {
  return isRecord(value) && typeof value.lastCacheDate === 'string' && Array.isArray(value.activities) &&
    (value.schemaVersion === undefined || isIntegerInRange(value.schemaVersion, 1)) &&
    value.activities.every(isActivity) &&
    new Set(value.activities.map((activity: RunningActivityDetail) => activity.id)).size === value.activities.length;
}
