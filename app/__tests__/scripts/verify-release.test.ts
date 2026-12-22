import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.resolve('scripts/verify-release.mjs');
let root: string;

beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'release-check-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

function put(name: string, contents = 'private-value') {
  const file = path.join(root, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, contents);
}

function verify(input?: string) {
  return spawnSync(process.execPath, [script, input === undefined ? root : '--image-env'], { input, encoding: 'utf8' });
}

test('accepts a clean tree and ignores dependency files', () => {
  put('node_modules/example/.env');
  put('node_modules/example/data/resume.json');
  expect(verify().status).toBe(0);
});

test.each([
  '.env', 'nested/.env.production', 'data/resume.json', 'data/film-resume.json',
  'data/running-archive.json', '__tests__/fixtures/resume.sample.json',
  '__tests__/fixtures/film-resume.sample.json', '__tests__/fixtures/running-archive.sample.json',
])('rejects private runtime file %s without logging contents', (name) => {
  put(name);
  const result = verify();
  expect(result.status).not.toBe(0);
  expect(result.stdout + result.stderr).not.toContain('private-value');
});

test.each(['public/assets/file.js', 'public/node_modules/file.js', '.next/static/chunks/file.js', '.next/server/pages/index.html'])('rejects synthetic marker in %s', (name) => {
  put(name, 'PORTFOLIO_RELEASE_CANARY_6e8c47d2');
  expect(verify().status).not.toBe(0);
});

test('rejects symlinks in public outputs rather than skipping their contents', () => {
  put('secret', 'PORTFOLIO_RELEASE_CANARY_6e8c47d2');
  mkdirSync(path.join(root, 'public'));
  symlinkSync(path.join(root, 'secret'), path.join(root, 'public/link'));
  expect(verify().status).not.toBe(0);
});

test('rejects runtime secret image env names without printing values', () => {
  const result = verify(JSON.stringify(['INFLUX_TOKEN=private-value']));
  expect(result.status).not.toBe(0);
  expect(result.stdout + result.stderr).not.toContain('private-value');
  expect(verify(JSON.stringify(['NODE_ENV=production', 'RUNNING_ARCHIVE_PATH=/app/data/running-archive.json'])).status).toBe(0);
});

test('production workflow verifies the built image before push and signing', () => {
  const workflow = readFileSync(path.resolve('../.github/workflows/deploy-production.yml'), 'utf8');
  const build = workflow.indexOf('docker build ');
  const check = workflow.indexOf('docker run --rm --network none');
  const push = workflow.indexOf('docker push ');
  const sign = workflow.indexOf('cosign sign ');
  expect(build).toBeGreaterThan(-1);
  expect(check).toBeGreaterThan(build);
  expect(push).toBeGreaterThan(check);
  expect(sign).toBeGreaterThan(push);
  expect(workflow).toContain('verify-release.mjs');
});
