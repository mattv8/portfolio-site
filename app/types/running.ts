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
  averageHeartRate?: number;
  steps?: number;
  cadenceSpm?: number;
  elevationGainFeet?: number;
}

export interface RunningPaceSeries {
  labels: string[];
  paceMinPerMile: (number | null)[];
}

export interface RunningHeartRateZones {
  lightSeconds: number;
  moderateSeconds: number;
  vigorousSeconds: number;
  peakSeconds: number;
}

export interface RunningSplit {
  mile: number;
  distanceMeters: number;
  durationSeconds: number;
  paceMinPerMile: number;
  paceFormatted: string;
  isPartial?: boolean;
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
  elapsedLabels?: string[];
  pace?: RunningPaceSeries | null;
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
  heartRateZones?: RunningHeartRateZones | null;
  splits?: RunningSplit[];
}

export type RunningActivityListItem = Omit<RunningActivityDetail, 'chartData' | 'heartRateZones' | 'splits'> & { chartData: null };

export interface RunningActivityPage {
  activities: RunningActivityDetail[];
  nextCursor: string | null;
}

export interface RunningArchiveFile {
  schemaVersion?: number;
  lastCacheDate: string;
  activities: RunningActivityDetail[];
}

export interface RunningActivityRepository {
  list(limit: number, cursor?: string): Promise<RunningActivityPage>;
  get(id: string): Promise<RunningActivityDetail | null>;
}
