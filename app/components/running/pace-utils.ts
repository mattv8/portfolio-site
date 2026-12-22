export function formatPace(minPerMile: number): string {
  const seconds = Math.round(minPerMile * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function smoothPaceSeries(values: (number | null)[]): (number | null)[] {
  return values.map((value, index) => {
    if (value === null) return null;
    const neighbors = [value];
    if (index > 0 && values[index - 1] !== null && Number.isFinite(values[index - 1])) neighbors.push(values[index - 1] as number);
    if (index + 1 < values.length && values[index + 1] !== null && Number.isFinite(values[index + 1])) neighbors.push(values[index + 1] as number);
    if (neighbors.length < 3) return value;
    neighbors.sort((a, b) => a - b);
    const middle = Math.floor(neighbors.length / 2);
    return neighbors.length % 2 ? neighbors[middle] : (neighbors[middle - 1] + neighbors[middle]) / 2;
  });
}

export function computePaceBounds(values: (number | null)[], avgPace?: number): { min: number; max: number; stepSize: number } {
  const sorted = values.filter((value): value is number => value !== null && Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length && avgPace !== undefined && Number.isFinite(avgPace)) sorted.push(avgPace);
  if (!sorted.length) return { min: 0, max: 1, stepSize: 0.5 };
  const percentile = (p: number) => {
    const position = (sorted.length - 1) * p;
    const lower = Math.floor(position);
    return sorted[lower] + (sorted[Math.ceil(position)] - sorted[lower]) * (position - lower);
  };
  let min = Math.max(0, percentile(0.05) - 0.25);
  let max = percentile(0.95) + 0.25;
  if (max - min < 1) {
    const midpoint = (min + max) / 2;
    min = Math.max(0, midpoint - 0.5);
    max = Math.max(min + 1, midpoint + 0.5);
  }
  const stepSize = max - min > 4 ? 1 : 0.5;
  const snappedMin = Math.max(0, Math.floor(min / stepSize) * stepSize);
  const snappedMax = Math.max(snappedMin + 1, Math.ceil(max / stepSize) * stepSize);
  return { min: snappedMin, max: snappedMax, stepSize };
}

export function formatZoneDuration(seconds: number): string {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}
