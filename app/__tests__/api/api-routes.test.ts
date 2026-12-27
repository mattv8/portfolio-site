import { SwrCache } from '@/lib/swr-cache';
import { access, mkdtemp, readFile, rename, rm, stat, writeFile, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import type { NextApiRequest, NextApiResponse } from 'next';
import { InfluxDB } from '@influxdata/influxdb-client';
import { proxy } from '@/proxy';
import { formatUptimeHR, getLiveServersSummary, getServerChartSeries, getServersAvailability30d, InvalidHostError } from '@/lib/influx/server-metrics';
import { EXCLUDED_HOSTS_FLUX_EXPR, isValidHostName } from '@/lib/influx/host-filter';
import { getArchiveHealth, listActivitiesSnapshot, runningArchiveRepository } from '@/lib/running/archive-provider';
import live from '@/pages/api/health/live';
import ready from '@/pages/api/health/ready';
import servers from '@/pages/api/servers';
import availability from '@/pages/api/servers/availability';
import chart from '@/pages/api/servers/[host]/chart';
import running from '@/pages/api/running';
import detail from '@/pages/api/running/[id]';

jest.mock('next/server', () => {
  class Response {
    status: number;
    headers: Headers;
    constructor(public body: string, init: { status: number; headers: Record<string, string> }) {
      this.status = init.status;
      this.headers = new Headers(init.headers);
    }
    static redirect(url: URL, status: number) { return { status, destination: url.toString() }; }
    static rewrite(url: URL) { return { status: 200, destination: url.toString() }; }
    static next() { return { status: 200 }; }
  }
  return { NextResponse: Response };
});

jest.mock('node:fs/promises', () => {
  const actual = jest.requireActual('node:fs/promises');
  return { ...actual, access: jest.fn(actual.access), stat: jest.fn(actual.stat) };
});

function request(url: string) {
  const parsed = new URL(url);
  return { nextUrl: Object.assign(parsed, { clone: () => new URL(parsed) }), url } as never;
}

function invoke(handler: (req: NextApiRequest, res: NextApiResponse) => unknown, query: NextApiRequest['query'] = {}, method = 'GET') {
  const result: { status?: number; body?: unknown; headers: Record<string, string> } = { headers: {} };
  const response = {
    setHeader(name: string, value: string) { result.headers[name.toLowerCase()] = value; return response; },
    status(status: number) { result.status = status; return response; },
    json(body: unknown) { result.body = body; return response; },
    end(body?: unknown) { result.body = body; return response; },
  };
  return Promise.resolve(handler({ method, query } as unknown as NextApiRequest, response as unknown as NextApiResponse)).then(() => result);
}

function listData(body: unknown): Array<{ id: string }> {
  if (!body || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data) ||
      !body.data.every((item: unknown) => item !== null && typeof item === 'object' && 'id' in item && typeof item.id === 'string')) {
    throw new Error('Expected a running list response');
  }
  return body.data;
}

const originalEnv = { ...process.env };
const originalTextDecoder = Object.getOwnPropertyDescriptor(globalThis, 'TextDecoder');
afterEach(() => {
  process.env = { ...originalEnv };
  if (originalTextDecoder) Object.defineProperty(globalThis, 'TextDecoder', originalTextDecoder);
  else Reflect.deleteProperty(globalThis, 'TextDecoder');
});

describe('legacy proxy', () => {
  test.each(Object.entries({ landing: '/', server: '/server', running: '/running', film: '/film', resume: '/resume', programming: '/programming', engineering: '/engineering' }))(
    'redirects %s and strips every parameter', (page, destination) => {
      for (const root of ['/', '/index.php']) {
        expect(proxy(request(`http://example.test${root}?page=${page}&extra=secret`))).toMatchObject({ status: 308, destination: `http://example.test${destination}` });
      }
    },
  );
  test('rewrites unknown pages and redirects bare index', () => {
    expect(proxy(request('http://example.test/?page=other&x=1'))).toMatchObject({ status: 200, destination: 'http://example.test/placeholder' });
    expect(proxy(request('http://example.test/index.php?x=1'))).toMatchObject({ status: 308, destination: 'http://example.test/' });
    expect(proxy(request('http://example.test/'))).toMatchObject({ status: 200 });
  });
  test.each(['/vault', '/vault/PWDatabase.kdbx', '/server.php', '/landing.php', '/running.php'])('retires %s', (route) => {
    const response = proxy(request(`http://example.test${route}`)) as unknown as { status: number; headers: Headers; body: string };
    expect(response.status).toBe(410);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toBe('Gone');
  });
});

test('cache reuses a fresh value', async () => {
  const cache = new SwrCache<number>({ freshTtlMs: 100, staleTtlMs: 1000, now: () => 0 });
  let resolve!: (value: number) => void;
  const fetcher = jest.fn(() => new Promise<number>((done) => { resolve = done; }));
  const first = cache.get(fetcher);
  await Promise.resolve();
  resolve(4);
  expect(await first).toBe(4);
  expect(await cache.get(fetcher)).toBe(4);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('cache coalesces concurrent requests and refreshes stale values in background', async () => {
  let now = 0;
  const cache = new SwrCache<number>({ freshTtlMs: 10, staleTtlMs: 100, now: () => now });
  let resolve!: (value: number) => void;
  const fetcher = jest.fn().mockImplementation(() => new Promise<number>((done) => { resolve = done; }));
  const first = cache.get(fetcher);
  const second = cache.get(fetcher);
  await Promise.resolve();
  expect(fetcher).toHaveBeenCalledTimes(1);
  resolve(1);
  expect(await Promise.all([first, second])).toEqual([1, 1]);
  now = 20;
  expect(await cache.get(fetcher)).toBe(1);
  await Promise.resolve();
  expect(fetcher).toHaveBeenCalledTimes(2);
  resolve(2);
  // A macrotask turn drains every pending microtask, so the background refresh has stored its value.
  await new Promise<void>((done) => setTimeout(done, 0));
  expect(await cache.get(fetcher)).toBe(2);
  now = 200;
  expect(await cache.get(() => Promise.reject(new Error('offline')))).toBe(2);
  cache.clear();
  await expect(cache.get(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
});

test('clearing a cache prevents an older fetch from repopulating it', async () => {
  const cache = new SwrCache<number>({ freshTtlMs: 10, staleTtlMs: 100, now: () => 0 });
  let resolve!: (value: number) => void;
  const oldFetch = cache.get(() => new Promise<number>((done) => { resolve = done; }));
  await Promise.resolve();
  cache.clear();
  resolve(1);
  expect(await oldFetch).toBe(1);
  const fresh = jest.fn().mockResolvedValue(2);
  expect(await cache.get(fresh)).toBe(2);
  expect(fresh).toHaveBeenCalledTimes(1);
});

test('a failed stale refresh retains the value and a subsequent request retries', async () => {
  let now = 0;
  const cache = new SwrCache<number>({ freshTtlMs: 10, staleTtlMs: 100, now: () => now });
  expect(await cache.get(async () => 1)).toBe(1);
  now = 20;
  const failed = jest.fn().mockRejectedValue(new Error('offline'));
  expect(await cache.get(failed)).toBe(1);
  await new Promise<void>((done) => setTimeout(done, 0));
  expect(failed).toHaveBeenCalledTimes(1);
  const retry = jest.fn().mockResolvedValue(2);
  expect(await cache.get(retry)).toBe(1);
  await new Promise<void>((done) => setTimeout(done, 0));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(await cache.get(retry)).toBe(2);
});

describe('server metrics', () => {
  test('preserves the exact Flux exclusion expression', () => {
    expect(EXCLUDED_HOSTS_FLUX_EXPR).toBe('r.host != "Janeway" and r.host != "Sisko" and r.host != "Picard" and r.host != "ceph" and r.host != "cephfs" and r.host != "shared-nfs"');
  });
  beforeEach(() => { delete process.env.INFLUX_URL; delete process.env.INFLUX_TOKEN; });
  test('formats legacy uptime and rejects excluded or injected hostnames', () => {
    expect(formatUptimeHR(90061)).toBe('1d 1h 1m');
    expect(isValidHostName('Janeway')).toBe(false);
    expect(isValidHostName('host") |> drop()')).toBe(false);
    expect(isValidHostName('Docker1')).toBe(true);
  });
  test('uses deterministic sample data and rejects unknown chart hosts', async () => {
    const summary = await getLiveServersSummary();
    expect(summary.source).toBe('sample');
    expect(summary.servers.find((server) => server.host === 'Buildserver1')?.status).toBe('stopped');
    await expect(getServerChartSeries('unknown')).rejects.toBeInstanceOf(InvalidHostError);
    expect((await getServerChartSeries('Docker1')).cpu[0].timestamp).toMatch(/Z$/);
  });
  test('unconfigured production fails closed', async () => {
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });
    expect((await invoke(servers)).status).toBe(503);
  });
  test('queries safe live, five availability slices, and bounded host chart', async () => {
    Object.assign(globalThis, { TextDecoder });
    process.env.INFLUX_URL = 'http://localhost:8086';
    process.env.INFLUX_TOKEN = 'test-token';
    const queries: string[] = [];
    const collectRows = jest.fn(async (query: { toString(): string }) => {
      const text = query.toString();
      queries.push(text);
      if (text.includes('duplicate(')) {
        return [
          { host: 'Docker1', state: 'running', _value: 100 },
          { host: 'Docker1', state: 'stopped', _value: 10 },
          { host: 'Docker2', state: 'stopped', _value: 10 },
          { host: 'Janeway', state: 'running', _value: 100 },
        ];
      }
      if (text.includes('range(start: -1h)')) {
        return [
          { _time: '2026-01-01T00:00:00Z', _field: 'cpu', _value: 0.2 },
          { _time: '2026-01-01T00:00:00Z', _field: 'mem', _value: 4 },
          { _time: '2026-01-01T00:00:00Z', _field: 'maxmem', _value: 8 },
          { _time: '2026-01-01T00:00:00Z', _field: 'disk', _value: 4 },
          { _time: '2026-01-01T00:00:00Z', _field: 'maxdisk', _value: 0 },
        ];
      }
      return [
        { host: 'Docker1', _field: 'status', _value: 'running' },
        { host: 'Docker1', _field: 'uptime', _value: 90061 },
        { host: 'Janeway', _field: 'status', _value: 'running' },
      ];
    });
    const spy = jest.spyOn(InfluxDB.prototype, 'getQueryApi').mockReturnValue({ collectRows } as unknown as ReturnType<InfluxDB['getQueryApi']>);
    try {
      expect(await getLiveServersSummary()).toMatchObject({ source: 'live', servers: [{ host: 'Docker1', uptimeHR: '1d 1h 1m' }] });
      expect(queries[0]).toContain('|> last()');
      expect(queries[0]).not.toContain('group(');
      expect(await getServersAvailability30d()).toEqual({ Docker1: { host: 'Docker1', availability: 0.0019 }, Docker2: { host: 'Docker2', availability: 0 } });
      expect(queries.filter((query) => query.includes('duplicate('))).toHaveLength(5);
      const series = await getServerChartSeries('Docker1');
      expect(series.mempercent[0].value).toBe(0.5);
      expect(series.diskpercent[0].value).toBe(0);
      expect(queries[6]).toContain('r.host == "Docker1"');
      expect(queries[6]).toContain('range(start: -1h)');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('archive repository', () => {
  test('loads legacy entries without a schema version or optional fields', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-legacy-'));
    try {
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      process.env.RUNNING_ARCHIVE_PATH = path.join(dir, 'archive.json');
      await writeFile(process.env.RUNNING_ARCHIVE_PATH, JSON.stringify({ lastCacheDate: archive.lastCacheDate, activities: [archive.activities[2]] }));
      expect(await invoke(running)).toMatchObject({ status: 200, body: { data: [{ id: 'sample-03', chartData: null }] } });
      expect((await invoke(detail, { id: 'sample-03' })).status).toBe(200);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('paginates 18 + 6 with stable cursor and rejects malformed cursor', async () => {
    delete process.env.RUNNING_ARCHIVE_PATH;
    const first = await runningArchiveRepository.list(18);
    expect(first.activities).toHaveLength(18);
    const second = await runningArchiveRepository.list(18, first.nextCursor!);
    expect(second.activities).toHaveLength(6);
    expect(second.nextCursor).toBeNull();
    await expect(runningArchiveRepository.list(18, 'not!base64')).rejects.toThrow('Invalid cursor');
  });
  test('reloads when archive mtime changes and fails closed when missing', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-test-'));
    try {
      const file = path.join(dir, 'archive.json');
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      await writeFile(file, JSON.stringify(archive));
      process.env.RUNNING_ARCHIVE_PATH = file;
      expect((await runningArchiveRepository.list(100)).activities).toHaveLength(24);
      archive.activities.pop();
      await writeFile(file, JSON.stringify(archive));
      const future = new Date(Date.now() + 5000);
      await utimes(file, future, future);
      expect((await runningArchiveRepository.list(100)).activities).toHaveLength(23);
      process.env.RUNNING_ARCHIVE_PATH = path.join(dir, 'missing');
      expect((await getArchiveHealth()).ok).toBe(false);
      delete process.env.RUNNING_ARCHIVE_PATH;
      Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });
      expect(await getArchiveHealth()).toEqual({ ok: false, error: 'RUNNING_ARCHIVE_PATH not configured' });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('retains the cached snapshot across same-mtime replacement until the timestamp changes', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-replacement-'));
    try {
      const file = path.join(dir, 'archive.json');
      const replacement = path.join(dir, 'replacement.json');
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      const timestamp = new Date('2020-01-01T00:00:00Z');
      await writeFile(file, JSON.stringify(archive));
      await utimes(file, timestamp, timestamp);
      process.env.RUNNING_ARCHIVE_PATH = file;
      expect((await runningArchiveRepository.list(100)).activities).toHaveLength(24);
      const ids = archive.activities.map((activity: { id: string }) => activity.id);
      const originalDate = archive.lastCacheDate;
      const replacementDate = 'replacement-revision';
      const cursor = (afterId: string, lastCacheDate = originalDate) =>
        Buffer.from(JSON.stringify({ afterId, lastCacheDate })).toString('base64url');
      const checkSnapshot = async (expectedIds: string[], revision = originalDate) => {
        for (const index of [0, 12, expectedIds.length - 1]) {
          expect((await invoke(detail, { id: expectedIds[index] })).body).toMatchObject({ data: { id: expectedIds[index] } });
        }
        expect((await invoke(detail, { id: 'unknown' })).status).toBe(404);
        const first = await invoke(running, { limit: '1' });
        expect(first.body).toMatchObject({ data: [{ id: expectedIds[0] }], nextCursor: cursor(expectedIds[0], revision) });
        expect((await invoke(running, { limit: '1', cursor: cursor(expectedIds[12], revision) })).body)
          .toMatchObject({ data: [{ id: expectedIds[13] }], nextCursor: cursor(expectedIds[13], revision) });
        for (const invalid of [cursor(expectedIds[expectedIds.length - 1], revision), cursor('unknown', revision), cursor(expectedIds[0], 'stale')]) {
          expect((await invoke(running, { cursor: invalid })).status).toBe(400);
        }
      };
      await checkSnapshot(ids);
      const oldCursor = (await runningArchiveRepository.list(13)).nextCursor!;
      expect(oldCursor).toBe(cursor(ids[12]));
      archive.activities.reverse();
      archive.activities.pop();
      archive.lastCacheDate = replacementDate;
      await writeFile(replacement, JSON.stringify(archive));
      await utimes(replacement, timestamp, timestamp);
      await rename(replacement, file);
      expect((await runningArchiveRepository.list(100)).activities).toHaveLength(24);
      await checkSnapshot(ids);
      expect(await invoke(running, { limit: '1', cursor: oldCursor })).toMatchObject({
        status: 200, body: { data: [{ id: ids[13] }] },
      });
      const later = new Date(timestamp.getTime() + 10000);
      await utimes(file, later, later);
      expect((await runningArchiveRepository.list(100)).activities).toHaveLength(23);
      const replacementIds = [...ids].reverse().slice(0, -1);
      await checkSnapshot(replacementIds, replacementDate);
      expect((await invoke(running, { cursor: oldCursor })).status).toBe(400);
      const newCursor = (await runningArchiveRepository.list(13)).nextCursor!;
      expect(newCursor).toBe(cursor(replacementIds[12], replacementDate));
      expect(await invoke(running, { limit: '1', cursor: newCursor })).toMatchObject({
        status: 200, body: { data: [{ id: replacementIds[13] }] },
      });
      expect((await invoke(detail, { id: ids[0] })).status).toBe(404);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('API routes', () => {
  test('rejects malformed optional archive fields', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-optional-'));
    try {
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      const mutations: Array<(entry: typeof archive) => void> = [
        (a) => { a.schemaVersion = 1.5; },
        (a) => { a.schemaVersion = Number.MAX_SAFE_INTEGER + 1; },
        (a) => { a.activities[0].summary.averageHeartRate = 154.5; },
        (a) => { a.activities[0].summary.averageHeartRate = 301; },
        (a) => { a.activities[0].summary.steps = -1; },
        (a) => { a.activities[0].summary.cadenceSpm = 401; },
        (a) => { a.activities[0].summary.elevationGainFeet = -1; },
        (a) => { a.activities[0].chartData.elapsedLabels = []; },
        (a) => { a.activities[0].chartData.labels = ['a', 'b']; a.activities[0].chartData.elapsedLabels = ['0:00', '1:00']; a.activities[0].chartData.heartRate = [150]; },
        (a) => { a.activities[0].chartData.pace.labels = []; },
        (a) => { a.activities[0].chartData.pace.paceMinPerMile[0] = 0; },
        (a) => { a.activities[0].heartRateZones.lightSeconds = -1; },
        (a) => { a.activities[0].splits[0].mile = 0; },
        (a) => { a.activities[0].splits[0].isPartial = 'yes'; },
      ];
      for (const [index, mutate] of mutations.entries()) {
        const invalid = JSON.parse(JSON.stringify(archive));
        mutate(invalid);
        process.env.RUNNING_ARCHIVE_PATH = path.join(dir, `${index}.json`);
        await writeFile(process.env.RUNNING_ARCHIVE_PATH, JSON.stringify(invalid));
        expect((await invoke(running)).status).toBe(503);
        expect((await invoke(detail, { id: 'sample-01' })).status).toBe(503);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  const handlers = [live, ready, servers, availability, chart, running, detail];
  test.each(handlers)('rejects non-GET without wildcard CORS', async (handler) => {
    const response = await invoke(handler, {}, 'POST');
    expect(response.status).toBe(405);
    expect(response.body).toBeUndefined();
    expect(response.headers.allow).toBeUndefined();
    expect(response.headers['cache-control']).toBe(handler === live || handler === ready ? 'no-store' : undefined);
    expect(response.headers['access-control-allow-origin']).not.toBe('*');
  });
  test('liveness and readiness return release and no-store', async () => {
    delete process.env.RUNNING_ARCHIVE_PATH;
    process.env.RELEASE_SHA = 'release1';
    const liveness = await invoke(live);
    expect(liveness).toMatchObject({ status: 200, body: { status: 'ok', release: 'release1' }, headers: { 'cache-control': 'no-store' } });
    const readiness = await invoke(ready);
    expect(readiness).toMatchObject({ status: 200, body: { status: 'ready', release: 'release1', archiveCount: 24 }, headers: { 'cache-control': 'no-store' } });
    process.env.RUNNING_ARCHIVE_PATH = '/nonexistent/archive.json';
    expect(await invoke(ready)).toMatchObject({ status: 503, body: { status: 'not_ready', release: 'release1', error: 'Readiness check failed' } });
  });
  test('readiness fails closed for empty archives and missing assets', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-ready-'));
    try {
      const file = path.join(dir, 'archive.json');
      process.env.RUNNING_ARCHIVE_PATH = file;
      await writeFile(file, JSON.stringify({ activities: [], lastCacheDate: '2026-01-01' }));
      expect(await getArchiveHealth()).toEqual({ ok: true, count: 0 });
      expect(await invoke(running)).toMatchObject({ status: 200, body: { data: [], hasMore: false } });
      expect(await invoke(ready)).toMatchObject({ status: 503, body: { status: 'not_ready', error: 'Readiness check failed' } });
      delete process.env.RUNNING_ARCHIVE_PATH;
      const diagnostic = jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.mocked(access).mockRejectedValueOnce(new Error('Logo missing'));
      expect(await invoke(ready)).toMatchObject({ status: 503, body: { status: 'not_ready', error: 'Readiness check failed' } });
      expect(diagnostic).toHaveBeenCalledWith('/api/health/ready: archive or asset failure', 'Error');
      expect(JSON.stringify(diagnostic.mock.calls)).not.toContain('Logo missing');
      diagnostic.mockRestore();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('malformed JSON fails closed while concurrent readers agree on a valid snapshot', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-concurrent-'));
    try {
      const file = path.join(dir, 'archive.json');
      process.env.RUNNING_ARCHIVE_PATH = file;
      await writeFile(file, '{');
      expect((await invoke(running)).status).toBe(503);
      expect((await invoke(ready)).status).toBe(503);
      const content = await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8');
      await writeFile(file, content);
      const pages = await Promise.all([runningArchiveRepository.list(18), runningArchiveRepository.list(18)]);
      expect(pages[0]).toEqual(pages[1]);
      expect(pages[0].activities).toHaveLength(18);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('rejects invalid archive entries on readiness and load', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-invalid-'));
    try {
      process.env.RUNNING_ARCHIVE_PATH = path.join(dir, 'archive.json');
      await writeFile(process.env.RUNNING_ARCHIVE_PATH, JSON.stringify({ lastCacheDate: 'date', activities: [null] }));
      await expect(runningArchiveRepository.list(18)).rejects.toThrow('Invalid running archive');
      expect(await invoke(ready)).toMatchObject({ status: 503, body: { error: 'Readiness check failed' } });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('rejects duplicate archive IDs', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-duplicates-'));
    try {
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      archive.activities.push(archive.activities[0]);
      process.env.RUNNING_ARCHIVE_PATH = path.join(dir, 'archive.json');
      await writeFile(process.env.RUNNING_ARCHIVE_PATH, JSON.stringify(archive));
      await expect(runningArchiveRepository.list(18)).rejects.toThrow('Invalid running archive');
      expect((await invoke(running)).status).toBe(503);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('rejects invalid IDs and malformed telemetry on readiness and load', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-invalid-fields-'));
    try {
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      const activity = archive.activities[0];
      const invalid = [
        { ...activity, id: 'bad/id' },
        { ...activity, chartData: { labels: 'oops' } },
        { ...activity, chartData: { labels: [], heartRate: 'bad', spo2: [], temperature: [] } },
        { ...activity, chartData: { labels: [], heartRate: [1e999], spo2: [], temperature: [] } },
      ];
      for (const [index, entry] of invalid.entries()) {
        process.env.RUNNING_ARCHIVE_PATH = path.join(dir, `${index}.json`);
        const content = JSON.stringify({ lastCacheDate: 'date', activities: [entry] });
        await writeFile(process.env.RUNNING_ARCHIVE_PATH, index === 3 ? content.replace('"heartRate":[null]', '"heartRate":[1e999]') : content);
        await expect(runningArchiveRepository.list(18)).rejects.toThrow('Invalid running archive');
        expect((await invoke(ready)).status).toBe(503);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('projects list telemetry while preserving detail and snapshot date', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'portfolio-snapshot-'));
    try {
      const archive = JSON.parse(await readFile(path.join(process.cwd(), '__tests__', 'fixtures', 'running-archive.sample.json'), 'utf8'));
      archive.lastCacheDate = 'snapshot-date';
      archive.activities[0].secret = 'private-record';
      archive.activities[0].summary.secret = 'private-summary';
      archive.activities[0].chartData.secret = 'private-chart';
      archive.activities[0].chartData.pace.secret = 'private-pace';
      archive.activities[0].heartRateZones.secret = 'private-zones';
      archive.activities[0].splits[0].secret = 'private-split';
      process.env.RUNNING_ARCHIVE_PATH = path.join(dir, 'archive.json');
      await writeFile(process.env.RUNNING_ARCHIVE_PATH, JSON.stringify(archive));
      expect(await listActivitiesSnapshot(1)).toMatchObject({ lastCacheDate: 'snapshot-date', activities: [{ id: archive.activities[0].id, chartData: null }] });
      jest.mocked(stat).mockClear();
      expect(await invoke(running, { limit: '1' })).toMatchObject({ body: { lastCacheDate: 'snapshot-date', data: [{ chartData: null }] } });
      expect(stat).toHaveBeenCalledTimes(1);
      const listResponse = await invoke(running, { limit: '1' });
      const detailResponse = await invoke(detail, { id: archive.activities[0].id });
      expect(listResponse).toMatchObject({ body: { data: [{ summary: { averageHeartRate: 154, steps: 4536, cadenceSpm: 168, elevationGainFeet: 184 }, chartData: null }] } });
      const [listItem] = listData(listResponse.body);
      expect(listItem).not.toHaveProperty('heartRateZones');
      expect(listItem).not.toHaveProperty('splits');
      expect(detailResponse).toMatchObject({ body: { data: { summary: { averageHeartRate: 154 }, chartData: { elapsedLabels: ['0:00', '10:00', '20:00'], pace: { paceMinPerMile: [9.2, 8.9, 8.6, null, 8.8, 9.1, 9] } }, heartRateZones: { lightSeconds: 180 }, splits: [{ mile: 1 }, { mile: 2 }, { mile: 3 }] } } });
      expect(JSON.stringify(listResponse.body)).not.toContain('private-');
      expect(JSON.stringify(detailResponse.body)).not.toContain('private-');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  test('rejects malformed, unknown, and repeated cursors', async () => {
    delete process.env.RUNNING_ARCHIVE_PATH;
    const { lastCacheDate, activities } = await listActivitiesSnapshot(100);
    for (const cursor of ['bad!', '', Buffer.from(JSON.stringify({ afterId: 'unknown', lastCacheDate })).toString('base64url'),
      Buffer.from(JSON.stringify({ afterId: activities[0].id, lastCacheDate: 'obsolete' })).toString('base64url'),
      Buffer.from(JSON.stringify({ afterId: activities[activities.length - 1].id, lastCacheDate })).toString('base64url')]) {
      expect(await invoke(running, { cursor })).toMatchObject({ status: 400, body: { success: false, error: 'Invalid cursor' } });
    }
    const repeated = await invoke(running, { cursor: ['a', 'b'] });
    expect(repeated).toMatchObject({ status: 400, body: { error: 'Invalid cursor' } });
  });
  test.each<[string | string[], number]>([
    ['', 1], [['1', '2'], 18], ['2.9', 2], ['-1', 1], ['101', 24], ['Infinity', 18], ['NaN', 18],
  ])('preserves limit %p behavior', async (limit, count) => {
    delete process.env.RUNNING_ARCHIVE_PATH;
    const response = await invoke(running, { limit });
    expect(response.status).toBe(200);
    expect(listData(response.body)).toHaveLength(count);
  });
  test('sanitizes operational failures across routes', async () => {
    process.env.RUNNING_ARCHIVE_PATH = '/private/secret/archive.json';
    for (const [handler, query] of [[ready, {}], [running, {}], [detail, { id: 'sample-01' }]] as const) {
      const response = await invoke(handler, query);
      expect(response.status).toBe(503);
      expect(JSON.stringify(response.body)).not.toContain('/private/secret');
    }
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });
    delete process.env.INFLUX_URL;
    delete process.env.INFLUX_TOKEN;
    for (const [handler, query] of [[servers, {}], [availability, {}], [chart, { host: 'Docker1' }]] as const) {
      expect(await invoke(handler, query)).toMatchObject({ status: 503, body: { error: 'Server metrics unavailable' } });
    }
  });
  test('server and running routes serve sample data and validate input', async () => {
    delete process.env.RUNNING_ARCHIVE_PATH;
    delete process.env.INFLUX_URL;
    delete process.env.INFLUX_TOKEN;
    expect(await invoke(servers)).toMatchObject({ status: 200, body: { success: true, data: { source: 'sample' } } });
    expect(await invoke(availability)).toMatchObject({ status: 200, body: { success: true } });
    expect((await invoke(chart, { host: 'Docker1', duration: '1000' })).status).toBe(200);
    expect((await invoke(chart, { host: 'unknown' })).status).toBe(400);
    expect((await invoke(chart, { host: 'bad")' })).status).toBe(400);
    const page = await invoke(running, { limit: '18' });
    expect(page).toMatchObject({ status: 200, body: { success: true, hasMore: true } });
    const activities = listData(page.body);
    expect(activities).toHaveLength(18);
    expect((await invoke(detail, { id: activities[0].id })).status).toBe(200);
    expect((await invoke(detail, { id: 'missing' })).status).toBe(404);
    expect((await invoke(detail, { id: '../bad' })).status).toBe(400);
    process.env.RUNNING_ARCHIVE_PATH = '/nonexistent/archive.json';
    expect((await invoke(running)).status).toBe(503);
    expect((await invoke(detail, { id: 'sample-01' })).status).toBe(503);
  });
});
