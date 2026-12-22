export interface RunningActivitySummary {
  startTime: string;
  activityDate: string;
  durationSeconds: number;
  durationFormatted: string;
  distanceMeters: number;
  distanceMiles: number;
  calories: number;
  paceMinPerMile: number;
  paceFormatted: string;
}

export interface RunningTelemetryPoint {
  timestamp: string;
  heartRate: number | null;
  spo2: number | null;
  temperature: number | null;
}

export interface RunningChartData {
  labels: string[];
  heartRate: (number | null)[];
  spo2: (number | null)[];
  temperature: (number | null)[];
}

export interface RunningActivityDetail {
  id: string;
  date: string;
  time: string;
  timestamp: string;
  distance: number;
  duration: number;
  pace: number;
  paceFormatted: string;
  activityName: string;
  type: string;
  calories: number;
  summary: RunningActivitySummary;
  chartData: RunningChartData | null;
}

export type RunningActivityListItem = Omit<RunningActivityDetail, 'chartData'> & { chartData: null };

export interface RunningActivityPage {
  activities: RunningActivityDetail[];
  nextCursor: string | null;
}

export interface RunningArchiveFile {
  lastCacheDate: string;
  activities: RunningActivityDetail[];
}

export interface RunningActivityRepository {
  list(limit: number, cursor?: string): Promise<RunningActivityPage>;
  get(id: string): Promise<RunningActivityDetail | null>;
}
