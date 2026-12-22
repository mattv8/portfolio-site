import type { NextApiRequest } from 'next';
import { createResponse, expectPrivateNoStore, mockUtf8ReadFile, saveEnvironment } from '../support/resume-api-test-helpers';
import sample from '../fixtures/film-resume.sample.json';
import handler, { config } from '@/pages/api/film-resume';

jest.mock('node:fs/promises', () => ({ readFile: jest.fn() }));

const file = mockUtf8ReadFile();
const environment = saveEnvironment();
const fetchMock = jest.fn();
let diagnostics: jest.SpyInstance;

async function invoke(body: unknown, method = 'POST', contentType = 'application/json') {
  const { result, response } = createResponse();
  await handler({ method, body, headers: { 'content-type': contentType } } as NextApiRequest, response);
  expectPrivateNoStore(result.headers);
  return result;
}

beforeEach(() => {
  diagnostics = jest.spyOn(console, 'error').mockImplementation(() => {});
  environment.reset({ TURNSTILE_SECRET_KEY: 'secret', TURNSTILE_ALLOWED_HOSTNAMES: 'example.test', FILM_RESUME_DATA_PATH: '/private/film.json' });
  global.fetch = fetchMock;
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ success: true, action: 'view_film_resume', hostname: 'example.test' }) });
  file.mockReset().mockResolvedValue(JSON.stringify(sample));
});
afterEach(() => { diagnostics.mockRestore(); environment.restore(); });

test('releases film data only for a valid film action', async () => {
  expect(await invoke({ token: 'valid' })).toMatchObject({ status: 200, body: { data: sample } });
  expect(file).toHaveBeenCalledWith('/private/film.json', 'utf8');
  expect(config.api.bodyParser.sizeLimit).toBe('4kb');
});

test('rejects a personal action without reading film data', async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true, action: 'view_resume', hostname: 'example.test' }) });
  expect((await invoke({ token: 'valid' })).status).toBe(403);
  expect(file).not.toHaveBeenCalled();
});

test.each(['configuration', 'verification', 'data'])('logs the fixed film %s failure category without sensitive details', async (failure) => {
  if (failure === 'configuration') delete process.env.FILM_RESUME_DATA_PATH;
  if (failure === 'verification') fetchMock.mockRejectedValue(new Error('secret token /private/film.json'));
  if (failure === 'data') file.mockRejectedValue(new Error('secret token /private/film.json'));
  expect((await invoke({ token: 'valid' })).status).toBe(503);
  expect(diagnostics).toHaveBeenCalledTimes(1);
  expect(diagnostics).toHaveBeenCalledWith(`Film resume service: ${failure} unavailable`);
});

test.each([null, undefined, {}, { token: '' }, { token: 3 }, { token: 'x'.repeat(2049) }])(
  'rejects invalid request %# without verification or file access', async (body) => {
    expect((await invoke(body)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(file).not.toHaveBeenCalled();
  },
);

test('rejects non-POST requests without reading film data', async () => {
  expect(await invoke(null, 'GET')).toMatchObject({ status: 405, headers: { allow: 'POST' } });
  expect(file).not.toHaveBeenCalled();
});

test.each(['https:example.test/projects', 'https:///example.test/projects', 'https://?path=example.test'])(
  'rejects film project URL without an absolute HTTPS authority: %s', async (url) => {
    file.mockResolvedValue(JSON.stringify({
      ...sample, projectGroups: [{ ...sample.projectGroups[0], url }],
    }));
    expect((await invoke({ token: 'valid' })).status).toBe(503);
  },
);

test.each([
  { ...sample, projectGroups: [{ ...sample.projectGroups[0], url: 'http://example.test' }] },
  { ...sample, projectGroups: [{ ...sample.projectGroups[0], id: 'bad' }] },
  { ...sample, projectGroups: [{ ...sample.projectGroups[0], projects: [{ ...sample.projectGroups[0].projects[0], videoId: '../bad' }] }] },
  { ...sample, extra: 'private' },
  { ...sample, contactEmail: 'editor\uD800@example.test' },
  { ...sample, experience: [{ ...sample.experience[0], extra: 'private' }] },
  { ...sample, projectGroups: [{ ...sample.projectGroups[0], projects: [{ ...sample.projectGroups[0].projects[0], extra: 'private' }] }] },
])('rejects unsafe or unexpected film data %#', async (data) => {
  file.mockResolvedValue(JSON.stringify(data));
  expect((await invoke({ token: 'valid' })).status).toBe(503);
});
