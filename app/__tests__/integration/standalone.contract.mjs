// Run from app/ after `npm run build`: node __tests__/integration/standalone.contract.mjs
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import fs, { copyFile, mkdtemp, readFile, rm, symlink, utimes } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { syncOnce } from '../../sync/run.ts';

const app = resolve(import.meta.dirname, '../..');
const fixture = (name) => join(app, `__tests__/fixtures/${name}.sample.json`);
const host = '127.0.0.1';

async function serveFixture() {
  // Only the isolated child substitutes the external provider. Next serves the real built routes.
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(options.method, 'POST');
    const action = options.body.get('response');
    return Response.json({ success: true, action, hostname: 'portfolio.test' });
  };
  await import(pathToFileURL(resolve('server.js')));
}

async function freePort() {
  const listener = createServer().listen(0, host);
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((done) => listener.close(done));
  return port;
}

async function waitForServer(child, request) {
  const deadline = Date.now() + 15_000;
  while (child.exitCode === null && Date.now() < deadline) {
    const response = await request('/api/health/live').catch(() => null);
    if (response?.ok && (await response.json()).release === 'contract-test') return;
    await delay(100);
  }
  throw new Error('Standalone fixture server did not start');
}

async function checkArchive(request, archivePath) {
  async function count() {
    const response = await request('/api/health/ready');
    assert.equal(response.status, 200);
    return (await response.json()).archiveCount;
  }

  assert.equal(await count(), 24);
  const { nextCursor } = await (await request('/api/running?limit=1')).json();
  assert.ok(nextCursor);

  const startTime = '2026-12-28T08:00:00Z';
  const client = {
    listExercises: async () => [{
      dataPointName: 'points/777',
      exercise: {
        exerciseType: 'RUNNING', activeDuration: '1700.2s',
        interval: { startTime, endTime: '2026-12-28T08:30:00Z', startUtcOffset: '0s', endUtcOffset: '0s' },
        metricsSummary: { distanceMillimeters: 5_000_000, steps: '3000' },
      },
    }],
    listHeartRate: async () => [],
    listDistance: async () => [{
      distance: { interval: { startTime, endTime: '2026-12-28T08:01:00Z' }, millimeters: '175000' },
    }],
  };
  const list = async () => (await request('/api/running?limit=100')).json();
  const original = await list();
  const rename = fs.rename;
  let published = false;
  // Hold the real worker immediately before publication, not at an arbitrary point in a timer race.
  fs.rename = async (source, target) => {
    assert.equal(target, archivePath);
    assert.equal(JSON.parse(await readFile(source, 'utf8')).activities.length, 25);
    assert.equal(await count(), 24);
    assert.deepEqual(await list(), original);
    await rename(source, target);
    published = true;
  };
  syncBuiltinESMExports();
  try {
    await syncOnce({ client, archivePath, now: new Date('2026-12-29T00:00:00Z') });
  } finally {
    fs.rename = rename;
    syncBuiltinESMExports();
  }
  assert.ok(published);
  assert.equal(await count(), 25);
  const { data } = await list();
  assert.equal(data.length, 25);
  assert.equal(data[0].id, 'gh-777');
  assert.equal(data[0].chartData, null);
  const detail = await (await request('/api/running/gh-777')).json();
  assert.equal(detail.data.summary.steps, 3000);
  assert.equal(detail.data.chartData.pace.paceMinPerMile.length, 1);
  assert.equal((await request(`/api/running?cursor=${nextCursor}`)).status, 400);
}

async function checkDocument(request, name, action) {
  const response = await request(`/api/${name}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: action }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), { data: JSON.parse(await readFile(fixture(name), 'utf8')) });
}

async function run(directory) {
  const build = join(app, '.next/standalone');
  const archivePath = join(directory, 'running-archive.json');
  await copyFile(join(build, 'server.js'), join(directory, 'server.js'));
  for (const folder of ['.next', 'node_modules']) {
    await symlink(join(build, folder), join(directory, folder), 'dir');
  }
  await symlink(join(app, 'public'), join(directory, 'public'), 'dir');
  await copyFile(fixture('running-archive'), archivePath);
  await utimes(archivePath, 1, 1); // The first worker write must change the snapshot mtime.
  const port = await freePort();
  const request = (path, init) => fetch(`http://${host}:${port}${path}`, { ...init, signal: AbortSignal.timeout(5000) });
  const child = fork(import.meta.filename, ['serve'], {
    cwd: directory,
    env: {
      HOSTNAME: host, PORT: String(port), RELEASE_SHA: 'contract-test', NEXT_TELEMETRY_DISABLED: '1',
      RUNNING_ARCHIVE_PATH: archivePath, RESUME_DATA_PATH: fixture('resume'), FILM_RESUME_DATA_PATH: fixture('film-resume'),
      TURNSTILE_SECRET_KEY: 'synthetic', TURNSTILE_ALLOWED_HOSTNAMES: 'portfolio.test',
    },
  });
  try {
    await waitForServer(child, request);
    await checkArchive(request, archivePath);
    await checkDocument(request, 'resume', 'view_resume');
    await checkDocument(request, 'film-resume', 'view_film_resume');
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
}

if (process.send && process.argv[2] === 'serve') {
  await serveFixture();
} else {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-contract-'));
  try {
    await run(directory);
    console.log('Standalone archive and document contracts passed');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
