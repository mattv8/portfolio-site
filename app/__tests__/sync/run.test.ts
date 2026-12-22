/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const moduleUrl = pathToFileURL(resolve(process.cwd(), 'sync/run.ts')).href;

function runScript(script: string): void {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises';
    import { tmpdir } from 'node:os';
    import { join } from 'node:path';
    import { syncOnce, runLoop, runCli } from ${JSON.stringify(moduleUrl)};
    const dir = await mkdtemp(join(tmpdir(), 'running-sync-'));
    const archivePath = join(dir, 'archive.json');
    const now = new Date('2026-12-22T12:00:00.000Z');
    const point = (id, date, type = 'RUNNING') => ({
      dataPointName: 'points/' + id,
      exercise: { exerciseType: type, interval: { startTime: date, endTime: new Date(Date.parse(date) + 1800000).toISOString(), startUtcOffset: '0s', endUtcOffset: '0s' }, metricsSummary: { distanceMillimeters: 5000000 }, activeDuration: '1800s' }
    });
    try { ${script} } finally { await rm(dir, { recursive: true, force: true }); }
  `], { encoding: 'utf8' });
  expect({ status: result.status, stderr: result.stderr }).toEqual({ status: 0, stderr: '' });
}

it('does a full initial fetch and preserves unmatched legacy activities', () => {
  runScript(`
    const { toRunningActivity } = await import(${JSON.stringify(pathToFileURL(resolve(process.cwd(), 'sync/activities.ts')).href)});
    const legacy = { ...toRunningActivity(point(1, '2026-01-01T00:00:00Z'), []), id: 'legacy' };
    await writeFile(archivePath, JSON.stringify({ lastCacheDate: 'old', activities: [legacy] }));
    let since = 'not-called';
    const client = { listExercises: async (date) => { since = date; return [point(2, '2026-12-01T00:00:00Z')]; }, listHeartRate: async () => [] };
    await syncOnce({ client, archivePath, now });
    const saved = JSON.parse(await readFile(archivePath, 'utf8'));
    assert.equal(since, undefined);
    assert.deepEqual(saved.activities.map((item) => item.id), ['gh-2', 'legacy']);
    assert.equal(saved.lastCacheDate, now.toISOString());
  `);
});

it('uses a 30-day fetch and 29-day deletion boundary, but keeps everything on empty results', () => {
  runScript(`
    const { toRunningActivity } = await import(${JSON.stringify(pathToFileURL(resolve(process.cwd(), 'sync/activities.ts')).href)});
    const older = toRunningActivity(point(1, '2026-11-23T11:59:59Z'), []);
    const recent = toRunningActivity(point(2, '2026-11-23T12:00:00Z'), []);
    await writeFile(archivePath, JSON.stringify({ lastCacheDate: 'old', activities: [older, recent] }));
    let since;
    let exercises = [];
    const client = { listExercises: async (date) => { since = date; return exercises; }, listHeartRate: async () => [] };
    await syncOnce({ client, archivePath, now });
    assert.equal(since, '2026-11-22');
    assert.equal(JSON.parse(await readFile(archivePath, 'utf8')).activities.length, 2);
    exercises = [point(3, '2026-12-01T00:00:00Z', 'WALKING')];
    await syncOnce({ client, archivePath, now });
    assert.deepEqual(JSON.parse(await readFile(archivePath, 'utf8')).activities.map((item) => item.id), ['gh-1']);
  `);
});

it('fetches heart rate only for runs and leaves archive bytes unchanged on any failure', () => {
  runScript(`
    const { toRunningActivity } = await import(${JSON.stringify(pathToFileURL(resolve(process.cwd(), 'sync/activities.ts')).href)});
    const original = JSON.stringify({ lastCacheDate: 'old', activities: [toRunningActivity(point(9, '2026-01-01T00:00:00Z'), [])] });
    await writeFile(archivePath, original);
    let calls = 0;
    const client = {
      listExercises: async () => [point(1, '2026-12-01T00:00:00Z', 'WALKING'), point(2, '2026-12-02T00:00:00Z'), point(3, '2026-12-03T00:00:00Z')],
      listHeartRate: async () => { if (++calls === 2) throw new Error('private response'); return []; },
    };
    await assert.rejects(syncOnce({ client, archivePath, now }));
    assert.equal(calls, 2);
    assert.equal(await readFile(archivePath, 'utf8'), original);
  `);
});

it('rejects malformed run metrics and interval without overwriting the archive', () => {
  runScript(`
    const { toRunningActivity } = await import(${JSON.stringify(pathToFileURL(resolve(process.cwd(), 'sync/activities.ts')).href)});
    const original = JSON.stringify({ lastCacheDate: 'old', activities: [toRunningActivity(point(9, '2026-12-01T00:00:00Z'), [])] });
    await writeFile(archivePath, original);
    for (const change of [{ metricsSummary: [] }, { metricsSummary: null }, { metricsSummary: 'bad' }, { interval: 'bad' }]) {
      const bad = point(1, '2026-12-02T00:00:00Z');
      Object.assign(bad.exercise, change);
      const client = { listExercises: async () => [bad], listHeartRate: async () => [] };
      await assert.rejects(syncOnce({ client, archivePath, now }), /Invalid exercise data/);
      assert.equal(await readFile(archivePath, 'utf8'), original);
    }
    const reversed = point(9, '2026-12-01T00:00:00Z');
    delete reversed.exercise.activeDuration;
    reversed.exercise.interval.endTime = '2026-11-30T23:59:59Z';
    const mixedClient = {
      listExercises: async () => [point(2, '2026-12-02T00:00:00Z', 'WALKING'), reversed],
      listHeartRate: async () => [],
    };
    await assert.rejects(syncOnce({ client: mixedClient, archivePath, now }), /Invalid exercise data/);
    assert.equal(await readFile(archivePath, 'utf8'), original);
  `);
});

it('skips malformed heart rate samples without losing a run', () => {
  runScript(`
    const client = {
      listExercises: async () => [point(1, '2026-12-01T00:00:00Z')],
      listHeartRate: async () => [null, { heartRate: null }, { heartRate: 5 }, { heartRate: { sampleTime: 'bad' } }]
    };
    await syncOnce({ client, archivePath, now });
    assert.equal(JSON.parse(await readFile(archivePath, 'utf8')).activities[0].chartData, null);
  `);
});

it('touches the success marker only after success and hides unknown error details', () => {
  runScript(`
    const marker = join(dir, 'marker');
    const env = { GOOGLE_HEALTH_CLIENT_ID: 'id', GOOGLE_HEALTH_CLIENT_SECRET: 'secret', GOOGLE_HEALTH_REFRESH_TOKEN: 'refresh', RUNNING_ARCHIVE_PATH: archivePath, SYNC_SUCCESS_PATH: marker };
    const errors = [];
    console.error = (...parts) => errors.push(parts.join(' '));
    console.log = () => {};
    let fail = true;
    const client = { listExercises: async () => { if (fail) throw new Error('secret response body'); return [point(1, '2026-12-01T00:00:00Z')]; }, listHeartRate: async () => [] };
    assert.equal(await runCli({ env, once: true, client, now: () => now }), 1);
    await assert.rejects(stat(marker));
    assert.equal(errors.join(' ').includes('secret'), false);
    assert.equal(errors.join(' ').includes('response'), false);
    fail = false;
    assert.equal(await runCli({ env, once: true, client, now: () => now }), 0);
    const before = await stat(marker);
    const archive = await readFile(archivePath, 'utf8');
    fail = true;
    assert.equal(await runCli({ env, once: true, client, now: () => now }), 1);
    assert.equal((await stat(marker)).mtimeMs, before.mtimeMs);
    assert.equal(await readFile(archivePath, 'utf8'), archive);
  `);
});

it('reports only missing credential names and idles in loop mode', () => {
  runScript(`
    const errors = [];
    console.error = (...parts) => errors.push(parts.join(' '));
    const env = { GOOGLE_HEALTH_CLIENT_ID: 'sensitive-value', RUNNING_ARCHIVE_PATH: archivePath };
    assert.equal(await runCli({ env, once: true }), 1);
    assert.match(errors[0], /GOOGLE_HEALTH_CLIENT_SECRET/);
    assert.match(errors[0], /GOOGLE_HEALTH_REFRESH_TOKEN/);
    assert.doesNotMatch(errors[0], /GOOGLE_HEALTH_CLIENT_ID|sensitive-value/);
    assert.equal(await runCli({ env: {}, once: true }), 1);
    assert.match(errors[1], /GOOGLE_HEALTH_CLIENT_ID/);
    let waits = 0;
    const wait = async (ms) => { assert.equal(ms, 21600000); waits++; throw new Error('stop'); };
    await assert.rejects(runCli({ env: {}, once: false, wait }));
    await assert.rejects(runCli({ env, once: false, wait }));
    assert.equal(waits, 2);
    assert.match(errors[2], /GOOGLE_HEALTH_CLIENT_ID/);
    assert.doesNotMatch(errors[3], /GOOGLE_HEALTH_CLIENT_ID|sensitive-value/);
  `);
});

it('waits after failed and successful runs and never overlaps', () => {
  runScript(`
    console.error = () => {};
    let active = 0, calls = 0, waits = 0;
    const task = async () => {
      assert.equal(++active, 1);
      calls++;
      await Promise.resolve();
      active--;
      if (calls === 1) throw new Error('failure');
    };
    await assert.rejects(runLoop(task, async (ms) => {
      assert.equal(ms, 21600000);
      assert.equal(active, 0);
      if (++waits === 2) throw new Error('stop');
    }));
    assert.equal(calls, 2);
  `);
});

it('reports safe reasons without exposing filesystem paths or malformed archive content', () => {
  runScript(`
    const { AuthorizationRevokedError, GoogleHealthError, createGoogleHealthClient } = await import(${JSON.stringify(pathToFileURL(resolve(process.cwd(), 'sync/google-health.ts')).href)});
    const env = { GOOGLE_HEALTH_CLIENT_ID: 'id', GOOGLE_HEALTH_CLIENT_SECRET: 'secret', GOOGLE_HEALTH_REFRESH_TOKEN: 'refresh', RUNNING_ARCHIVE_PATH: archivePath };
    const errors = [];
    console.error = (...parts) => errors.push(parts.join(' '));
    const client = { listExercises: async () => { throw new AuthorizationRevokedError(); }, listHeartRate: async () => [] };
    assert.equal(await runCli({ env, once: true, client }), 1);
    assert.match(errors.pop(), /run the authorize command again/);
    await writeFile(archivePath, '{"secret-content":');
    assert.equal(await runCli({ env, once: true, client }), 1);
    const syntax = errors.pop();
    assert.match(syntax, /Invalid running archive/);
    assert.doesNotMatch(syntax, /secret-content/);
    await rm(archivePath);
    client.listExercises = async () => { const error = new Error('private path and secret'); error.code = 'EACCES'; throw error; };
    assert.equal(await runCli({ env, once: true, client }), 1);
    const filesystem = errors.pop();
    assert.match(filesystem, /EACCES/);
    assert.doesNotMatch(filesystem, /private|secret/);
    const api = createGoogleHealthClient({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh' }, {
      fetch: async () => new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }), { status: 403 })
    });
    assert.equal(await runCli({ env, once: true, client: api }), 1);
    assert.match(errors.pop(), /token HTTP 403 PERMISSION_DENIED/);
    for (const message of ['exercise request failed', 'heart-rate response invalid', 'exercise repeated page token']) {
      client.listExercises = async () => { throw new GoogleHealthError(message); };
      assert.equal(await runCli({ env, once: true, client }), 1);
      assert.ok(errors.pop().includes(message));
    }
    client.listExercises = async () => [{ dataPointName: 'private-secret', exercise: { exerciseType: 'RUNNING', interval: 'bad' } }];
    assert.equal(await runCli({ env, once: true, client }), 1);
    const invalidExercise = errors.pop();
    assert.match(invalidExercise, /Invalid exercise data/);
    assert.doesNotMatch(invalidExercise, /private-secret/);
    client.listExercises = async () => [point(1, '2026-12-01T00:00:00Z'), point(1, '2026-12-02T00:00:00Z')];
    client.listHeartRate = async () => [];
    assert.equal(await runCli({ env, once: true, client }), 1);
    assert.match(errors.pop(), /Conflicting duplicate activity/);
    await writeFile(archivePath, '{}');
    assert.equal(await runCli({ env, once: true, client }), 1);
    assert.match(errors.pop(), /Invalid running archive/);
  `);
});

it('reports that the archive was updated when the success marker cannot be written', () => {
  runScript(`
    const env = { GOOGLE_HEALTH_CLIENT_ID: 'id', GOOGLE_HEALTH_CLIENT_SECRET: 'secret', GOOGLE_HEALTH_REFRESH_TOKEN: 'refresh', RUNNING_ARCHIVE_PATH: archivePath, SYNC_SUCCESS_PATH: join(dir, 'missing', 'marker') };
    const errors = [];
    console.error = (...parts) => errors.push(parts.join(' '));
    const client = { listExercises: async () => [point(1, '2026-12-01T00:00:00Z')], listHeartRate: async () => [] };
    assert.equal(await runCli({ env, once: true, client, now: () => now }), 1);
    assert.match(errors[0], /archive.*(updated|succeeded)/i);
    assert.match(errors[0], /ENOENT/);
    assert.equal(JSON.parse(await readFile(archivePath, 'utf8')).lastCacheDate, now.toISOString());
  `);
});
