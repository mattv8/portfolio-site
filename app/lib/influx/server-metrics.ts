import { InfluxDB, flux } from '@influxdata/influxdb-client';
import { SwrCache } from '@/lib/swr-cache';
import { isValidHostName } from '@/types/server';
import type { ServerAvailabilityMap, ServerChartSeries, ServerLiveSummary, ServerStatus } from '@/types/server';

export class ServerMetricsConfigError extends Error {}
export class InvalidHostError extends Error {}

const EXPECTED_30D_SAMPLES = 30 * 86_400 / 10;
const liveCache = new SwrCache<ServerLiveSummary>({ freshTtlMs: 30_000, staleTtlMs: 600_000 });
const availabilityCache = new SwrCache<ServerAvailabilityMap>({ freshTtlMs: 900_000, staleTtlMs: 21_600_000 });
const chartCaches = new Map<string, SwrCache<ServerChartSeries>>();
const sampleHosts = ['Docker1', 'Docker2', 'Harbor', 'Metrics', 'Proxy', 'UCS', 'Buildserver1'];
type MetricRow = { host: string; _field: string; _value: unknown; _time: string; state?: string };

export function isInfluxConfigured(): boolean {
  return Boolean(process.env.INFLUX_URL && process.env.INFLUX_TOKEN);
}

export function formatUptimeHR(seconds: number): string {
  const total = Math.floor(Math.abs(seconds));
  return `${Math.floor(total / 86400)}d ${Math.floor(total % 86400 / 3600)}h ${Math.floor(total % 3600 / 60)}m`;
}

function isSampleMode(): boolean {
  if (isInfluxConfigured()) return false;
  if (process.env.NODE_ENV !== 'production') return true;
  throw new ServerMetricsConfigError('InfluxDB not configured');
}

function queryApi() {
  return new InfluxDB({ url: process.env.INFLUX_URL!, token: process.env.INFLUX_TOKEN!, timeout: 30_000 })
    .getQueryApi(process.env.INFLUX_ORG || 'GalaxyClass');
}

function sampleSummary(): ServerLiveSummary {
  return { source: 'sample', servers: sampleHosts.map((host, index) => ({
    host, status: host === 'Buildserver1' ? 'stopped' : 'running',
    cpu: 0.05 + index * 0.02, mem: 2_000_000_000, maxmem: 8_000_000_000,
    disk: 12_000_000_000, maxdisk: 50_000_000_000, uptime: 864_000,
    uptimeHR: formatUptimeHR(864_000),
  })) };
}

export async function getLiveServersSummary(): Promise<ServerLiveSummary> {
  if (isSampleMode()) return sampleSummary();
  return liveCache.get(async () => {
    const bucket = process.env.INFLUX_BUCKET || 'proxmox';
    const rows = await queryApi().collectRows<MetricRow>(flux`from(bucket: ${bucket})
      |> range(start: -5m)
      |> filter(fn: (r) => r._measurement == "system")
      |> filter(fn: (r) => r.host != "Janeway" and r.host != "Sisko" and r.host != "Picard" and r.host != "ceph" and r.host != "cephfs" and r.host != "shared-nfs")
      |> last()`);
    const hosts = new Map<string, ServerStatus>();
    for (const row of rows) {
      if (!isValidHostName(row.host)) continue;
      let server = hosts.get(row.host);
      if (!server) {
        server = { host: row.host, status: 'stopped', cpu: 0, mem: 0, maxmem: 0, disk: 0, maxdisk: 0, uptime: 0, uptimeHR: '0d 0h 0m' };
        hosts.set(row.host, server);
      }
      if (row._field === 'status') server.status = row._value === 'running' ? 'running' : 'stopped';
      if (['cpu', 'mem', 'maxmem', 'disk', 'maxdisk', 'uptime'].includes(row._field)) {
        const key = row._field as 'cpu' | 'mem' | 'maxmem' | 'disk' | 'maxdisk' | 'uptime';
        const value = Number(row._value);
        server[key] = Number.isFinite(value) ? value : 0;
      }
    }
    for (const server of hosts.values()) server.uptimeHR = formatUptimeHR(server.uptime);
    return { source: 'live', servers: Array.from(hosts.values()) };
  });
}

export async function getServersAvailability30d(): Promise<ServerAvailabilityMap> {
  if (isSampleMode()) return Object.fromEntries(sampleHosts.map((host) => [host, { host, availability: host === 'Buildserver1' ? 0.72 : 0.999 }]));
  return availabilityCache.get(async () => {
    const bucket = process.env.INFLUX_BUCKET || 'proxmox';
    const now = Date.now();
    const day = 86_400_000;
    const api = queryApi();
    const slices = await Promise.all(Array.from({ length: 5 }, (_, index) => {
      const start = new Date(now - (30 - index * 6) * day).toISOString();
      const stop = new Date(now - (24 - index * 6) * day).toISOString();
      return api.collectRows<MetricRow>(flux`from(bucket: ${bucket})
        |> range(start: time(v: ${start}), stop: time(v: ${stop}))
        |> filter(fn: (r) => r._measurement == "system" and r._field == "status")
        |> filter(fn: (r) => r.host != "Janeway" and r.host != "Sisko" and r.host != "Picard" and r.host != "ceph" and r.host != "cephfs" and r.host != "shared-nfs")
        |> duplicate(column: "_value", as: "state")
        |> group(columns: ["host", "state"])
        |> count()`);
    }));
    const totals = new Map<string, { running: number; stopped: number }>();
    for (const row of slices.flat()) {
      if (!isValidHostName(row.host) || (row.state !== 'running' && row.state !== 'stopped')) continue;
      const counts = totals.get(row.host) ?? { running: 0, stopped: 0 };
      counts[row.state] += Number(row._value) || 0;
      totals.set(row.host, counts);
    }
    return Object.fromEntries(Array.from(totals, ([host, { running, stopped }]) => {
      const total = running + stopped;
      return [host, { host, availability: Number((running / Math.max(total, EXPECTED_30D_SAMPLES)).toFixed(4)) }];
    }));
  });
}

export async function getServerChartSeries(host: string): Promise<ServerChartSeries> {
  if (!isValidHostName(host)) throw new InvalidHostError('Invalid host');
  const summary = await getLiveServersSummary();
  if (!summary.servers.some((server) => server.host === host)) throw new InvalidHostError('Invalid host');
  if (summary.source === 'sample') {
    const timestamp = '2026-12-01T00:00:00.000Z';
    return { cpu: [{ timestamp, value: 0.2 }], mempercent: [{ timestamp, value: 0.4 }], diskpercent: [{ timestamp, value: 0.6 }] };
  }
  let cache = chartCaches.get(host);
  if (!cache) {
    cache = new SwrCache<ServerChartSeries>({ freshTtlMs: 60_000, staleTtlMs: 600_000 });
    chartCaches.set(host, cache);
  }
  return cache.get(async () => {
    const bucket = process.env.INFLUX_BUCKET || 'proxmox';
    const rows = await queryApi().collectRows<MetricRow>(flux`from(bucket: ${bucket})
      |> range(start: -1h)
      |> filter(fn: (r) => r._measurement == "system" and r.host == ${host})`);
    const byTime = new Map<string, Record<string, number>>();
    for (const row of rows) {
      const time = new Date(row._time);
      const value = Number(row._value);
      if (!Number.isFinite(time.getTime()) || !Number.isFinite(value)) continue;
      const timestamp = time.toISOString();
      const fields = byTime.get(timestamp) ?? {};
      fields[row._field] = value;
      byTime.set(timestamp, fields);
    }
    const result: ServerChartSeries = { cpu: [], mempercent: [], diskpercent: [] };
    for (const [timestamp, fields] of Array.from(byTime).sort(([a], [b]) => a.localeCompare(b))) {
      if (fields.cpu !== undefined) result.cpu.push({ timestamp, value: fields.cpu });
      if (fields.mem !== undefined) result.mempercent.push({ timestamp, value: fields.maxmem > 0 ? fields.mem / fields.maxmem : 0 });
      if (fields.disk !== undefined) result.diskpercent.push({ timestamp, value: fields.maxdisk > 0 ? fields.disk / fields.maxdisk : 0 });
    }
    return result;
  });
}
