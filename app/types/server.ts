export interface ServerStatus {
  host: string;
  status: 'running' | 'stopped';
  cpu: number;
  mem: number;
  maxmem: number;
  disk: number;
  maxdisk: number;
  uptime: number;
  uptimeHR: string;
}

export interface ServerLiveSummary {
  servers: ServerStatus[];
  source: 'live' | 'sample';
}

export interface ServerAvailabilityEntry {
  host: string;
  availability: number;
}

export type ServerAvailabilityMap = Record<string, ServerAvailabilityEntry>;

export interface ServerChartPoint {
  timestamp: string;
  value: number;
}

export interface ServerChartSeries {
  cpu: ServerChartPoint[];
  mempercent: ServerChartPoint[];
  diskpercent: ServerChartPoint[];
}
