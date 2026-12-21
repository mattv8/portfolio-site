import type { NextApiRequest, NextApiResponse } from 'next';
import { readFile } from 'node:fs/promises';
import sample from '../fixtures/resume.sample.json';
import handler, { config } from '@/pages/api/resume';

jest.mock('node:fs/promises', () => ({ readFile: jest.fn() }));

const file = jest.mocked(readFile);
const originalEnv = process.env;
const originalFetch = global.fetch;
const fetchMock = jest.fn();
let diagnostics: jest.SpyInstance;

async function invoke(body: unknown = { token: 'valid' }, method = 'POST', contentType = 'application/json') {
  const result: { status?: number; body?: unknown; headers: Record<string, string> } = { headers: {} };
  const response = {
    setHeader(name: string, value: string) { result.headers[name.toLowerCase()] = value; return response; },
    status(status: number) { result.status = status; return response; },
    json(value: unknown) { result.body = value; return response; },
  };
  await handler({ method, body, headers: { 'content-type': contentType } } as NextApiRequest, response as unknown as NextApiResponse);
  expect(result.headers['cache-control']).toBe('private, no-store');
  return result;
}

beforeEach(() => {
  diagnostics = jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env = { ...originalEnv, TURNSTILE_SECRET_KEY: 'secret', TURNSTILE_ALLOWED_HOSTNAMES: 'example.test, other.test', RESUME_DATA_PATH: '/private/resume.json' };
  global.fetch = fetchMock;
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ success: true, action: 'view_resume', hostname: 'example.test' }) });
  file.mockReset().mockResolvedValue(JSON.stringify(sample) as never);
});
afterEach(() => { diagnostics.mockRestore(); });
afterAll(() => { process.env = originalEnv; global.fetch = originalFetch; });

test('releases validated data only after verification', async () => {
  expect(await invoke()).toMatchObject({ status: 200, body: { data: sample } });
  expect(fetchMock).toHaveBeenCalledWith('https://challenges.cloudflare.com/turnstile/v0/siteverify', expect.objectContaining({
    method: 'POST', body: new URLSearchParams({ secret: 'secret', response: 'valid' }), signal: expect.any(AbortSignal),
  }));
  expect(file).toHaveBeenCalledWith('/private/resume.json', 'utf8');
  expect(config.api.bodyParser.sizeLimit).toBe('4kb');
});

test('rejects other methods', async () => {
  expect(await invoke({}, 'GET')).toMatchObject({ status: 405, headers: { allow: 'POST' } });
  expect(file).not.toHaveBeenCalled();
});

test.each([null, {}, { token: '' }, { token: ' '.repeat(2) }, { token: 1 }, { token: 'x'.repeat(2049) }, 'bad'])('rejects invalid input %#', async (body) => {
  expect((await invoke(body)).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(file).not.toHaveBeenCalled();
});

test('rejects non-JSON content', async () => {
  expect((await invoke({ token: 'valid' }, 'POST', 'text/plain')).status).toBe(400);
  expect(file).not.toHaveBeenCalled();
});

test.each([
  { success: false, action: 'view_resume', hostname: 'example.test' },
  { success: true, action: 'other', hostname: 'example.test' },
  { success: true, action: 'view_resume', hostname: 'evil.example.test' },
])('rejects untrusted verification %#', async (verification) => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => verification });
  expect((await invoke()).status).toBe(403);
  expect(file).not.toHaveBeenCalled();
});

test.each(['internal-error', 'missing-input-secret', 'invalid-input-secret', 'bad-request'])('treats provider code %s as unavailable', async (code) => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: false, 'error-codes': [code] }) });
  expect((await invoke()).status).toBe(503);
  expect(file).not.toHaveBeenCalled();
});

test('treats an invalid token response as rejected', async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }) });
  expect((await invoke()).status).toBe(403);
});

test.each([{}, { success: 'true' }, { success: true }, { success: false, 'error-codes': 'bad' }, { success: false, 'error-codes': [2] }])(
  'treats malformed provider payload %# as unavailable', async (payload) => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => payload });
    expect((await invoke()).status).toBe(503);
    expect(file).not.toHaveBeenCalled();
  },
);

test.each(['network', 'http', 'parse', 'timeout'])('handles provider %s failure', async (failure) => {
  if (failure === 'http') fetchMock.mockResolvedValue({ ok: false });
  else if (failure === 'parse') fetchMock.mockResolvedValue({ ok: true, json: async () => { throw new Error('parse'); } });
  else fetchMock.mockRejectedValue(new Error(failure));
  expect((await invoke()).status).toBe(503);
  expect(file).not.toHaveBeenCalled();
});

test.each(['TURNSTILE_SECRET_KEY', 'TURNSTILE_ALLOWED_HOSTNAMES', 'RESUME_DATA_PATH'])('handles missing %s', async (key) => {
  delete process.env[key];
  expect((await invoke()).status).toBe(503);
  expect(file).not.toHaveBeenCalled();
});

test('handles unavailable file', async () => {
  file.mockRejectedValue(new Error('missing'));
  expect((await invoke()).status).toBe(503);
});

test('logs only fixed categories for dependency failures, not sensitive details', async () => {
  file.mockRejectedValue(new Error('secret /private/resume.json valid'));
  await invoke();
  expect(diagnostics).toHaveBeenCalledWith('Resume service: data unavailable');
  expect(diagnostics).toHaveBeenCalledTimes(1);
});

test('does not log visitor rejection', async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: false }) });
  await invoke();
  expect(diagnostics).not.toHaveBeenCalled();
});

test.each([
  { ...sample, contactEmail: 'person@example.test\nBcc: other@example.test' },
  { ...sample, jobs: [{ ...sample.jobs[0], id: '../bad' }] },
  { ...sample, jobs: [{ ...sample.jobs[0], bullets: 'bad' }] },
  { ...sample, projectGroups: [{ name: 'x', projects: [{ ...sample.projectGroups[0].projects[0], url: 'http://example.test' }] }] },
  { ...sample, extra: 'private' },
])('rejects invalid or unexpected data %#', async (data) => {
  file.mockResolvedValue(JSON.stringify(data) as never);
  expect((await invoke()).status).toBe(503);
});

test('rejects duplicate IDs across rendered entries', async () => {
  file.mockResolvedValue(JSON.stringify({ ...sample, jobs: [sample.jobs[0], sample.jobs[0]] }) as never);
  expect((await invoke()).status).toBe(503);
});

test.each([
  { ...sample, jobs: [{ ...sample.jobs[0], id: 'resume-content' }] },
  { ...sample, projectGroups: [{ ...sample.projectGroups[0], projects: [{ ...sample.projectGroups[0].projects[0], id: 'job-one-bullets' }] }] },
  { ...sample, education: { ...sample.education, id: 'resume-education' } },
])('rejects IDs outside their entry namespace %#', async (data) => {
  file.mockResolvedValue(JSON.stringify(data) as never);
  expect((await invoke()).status).toBe(503);
});

test('rejects control characters in email', async () => {
  file.mockResolvedValue(JSON.stringify({ ...sample, contactEmail: 'person\u0000@example.test' }) as never);
  expect((await invoke()).status).toBe(503);
});
