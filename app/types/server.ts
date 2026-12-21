export const EXCLUDED_PROXMOX_HOSTS = ['Janeway', 'Sisko', 'Picard', 'ceph', 'cephfs', 'shared-nfs'] as const;

export function isValidHostName(host: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(host) &&
    !EXCLUDED_PROXMOX_HOSTS.some((excluded) => excluded === host);
}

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
