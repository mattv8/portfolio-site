/** @jest-environment node */
import { AuthorizationRevokedError, createGoogleHealthClient } from '@/sync/google-health.ts';

const credentials = { clientId: 'client', clientSecret: 'secret', refreshToken: 'refresh' };
const json = (body: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(body), { status, headers });

describe('Google Health client', () => {
  it('includes the clock-minute bucket containing the start', async () => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: [] }));
    await createGoogleHealthClient(credentials, { fetch: fake })
      .listDistance('2026-01-01T02:00:35.500Z', '2026-01-01T02:10:15.000Z');
    expect(new URL(fake.mock.calls[1][0]).searchParams.get('filter')).toBe(
      'distance.interval.start_time >= "2026-01-01T02:00:00.000Z" AND distance.interval.start_time < "2026-01-01T02:10:15.000Z"',
    );
  });

  it('refreshes once and follows pages with the exercise filter', async () => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: [{ dataPointName: 'one', exercise: {} }], nextPageToken: 'next' }))
      .mockResolvedValueOnce(json({ dataPoints: [{ dataPointName: 'two', exercise: {} }] }));
    const client = createGoogleHealthClient(credentials, { fetch: fake });
    expect(await client.listExercises('2026-01-01')).toHaveLength(2);
    expect(fake).toHaveBeenCalledTimes(3);
    expect(new URL(fake.mock.calls[1][0]).searchParams.get('filter')).toBe('exercise.interval.civil_start_time >= "2026-01-01"');
    expect(new URL(fake.mock.calls[2][0]).searchParams.get('pageToken')).toBe('next');
  });

  it('refreshes and retries once after unauthorized', async () => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'first', expires_in: 3600 }))
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ access_token: 'second', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: [] }));
    await createGoogleHealthClient(credentials, { fetch: fake }).listHeartRate('start', 'end');
    expect(fake.mock.calls[3][1].headers.Authorization).toBe('Bearer second');
    expect(new URL(fake.mock.calls[3][0]).searchParams.get('filter')).toBe(
      'heart_rate.sample_time.physical_time >= "start" AND heart_rate.sample_time.physical_time < "end"',
    );
  });

  it('throws after a second unauthorized response', async () => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'first', expires_in: 3600 }))
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ access_token: 'second', expires_in: 3600 }))
      .mockResolvedValueOnce(json({}, 401));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listExercises()).rejects.toThrow('exercise HTTP 401');
    expect(fake).toHaveBeenCalledTimes(4);
  });

  it('refreshes shortly before expiry', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    try {
      const fake = jest.fn()
        .mockResolvedValueOnce(json({ access_token: 'first', expires_in: 120 }))
        .mockResolvedValueOnce(json({}))
        .mockResolvedValueOnce(json({ access_token: 'second', expires_in: 120 }))
        .mockResolvedValueOnce(json({}));
      const client = createGoogleHealthClient(credentials, { fetch: fake });
      await client.listExercises();
      now.mockReturnValue(60_000);
      await client.listExercises();
      expect(fake.mock.calls[3][1].headers.Authorization).toBe('Bearer second');
    } finally {
      now.mockRestore();
    }
  });

  it.each([null, [], 'bad', 123])('rejects a non-object successful list body: %p', async (body) => {
    const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json(body));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listExercises()).rejects.toThrow('response invalid');
  });

  it('rejects non-array dataPoints and permits missing dataPoints', async () => {
    const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: null })).mockResolvedValueOnce(json({}));
    const client = createGoogleHealthClient(credentials, { fetch: fake });
    await expect(client.listExercises()).rejects.toThrow('response invalid');
    await expect(client.listExercises()).resolves.toEqual([]);
  });

  it.each(['malformed', 'body failure'])('retries and rejects %s on page two', async (failure) => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: [{ dataPointName: 'first', exercise: {} }], nextPageToken: 'next' }))
      .mockImplementation(async () => failure === 'malformed'
        ? new Response('{', { status: 200 })
        : { ok: true, json: async () => { throw new Error('body timeout'); } });
    const sleep = jest.fn().mockResolvedValue(undefined);
    await expect(createGoogleHealthClient(credentials, { fetch: fake, sleep }).listExercises()).rejects.toThrow('exercise request failed');
    expect(fake).toHaveBeenCalledTimes(7);
    expect(sleep).toHaveBeenCalledTimes(4);
  });

  it.each([{ nextPageToken: null }, { nextPageToken: 5 }, { error: { status: 'PRIVATE' } }])(
    'rejects malformed page two: %p', async (secondPage) => {
      const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
        .mockResolvedValueOnce(json({ dataPoints: [{ exercise: {} }], nextPageToken: 'next' }))
        .mockResolvedValueOnce(json(secondPage));
      await expect(createGoogleHealthClient(credentials, { fetch: fake }).listExercises()).rejects.toThrow('exercise response invalid');
    },
  );

  it.each([null, 3, {}, { exercise: null }, { exercise: [] }, { exercise: 'bad' }])(
    'rejects malformed exercise point %p', async (point) => {
      const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
        .mockResolvedValueOnce(json({ dataPoints: [point] }));
      await expect(createGoogleHealthClient(credentials, { fetch: fake }).listExercises()).rejects.toThrow('response invalid');
    },
  );

  it('retains malformed heart-rate samples for conversion to skip', async () => {
    const points = [{ heartRate: null }, { heartRate: 'bad' }, { heartRate: { sampleTime: null } }];
    const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: points }));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listHeartRate('start', 'end')).resolves.toEqual(points);
  });

  it('lists distance with the page size, exact filter, and page token', async () => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: [{ distance: {} }], nextPageToken: 'next' }))
      .mockResolvedValueOnce(json({ dataPoints: [{ distance: {} }] }));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listDistance('start', 'end')).resolves.toHaveLength(2);
    const first = new URL(fake.mock.calls[1][0]);
    expect(first.searchParams.get('pageSize')).toBe('1000');
    expect(first.searchParams.get('filter')).toBe('distance.interval.start_time >= "start" AND distance.interval.start_time < "end"');
    expect(new URL(fake.mock.calls[2][0]).searchParams.get('pageToken')).toBe('next');
  });

  it('refreshes and retries distance once after unauthorized', async () => {
    const fake = jest.fn()
      .mockResolvedValueOnce(json({ access_token: 'first', expires_in: 3600 }))
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ access_token: 'second', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: [] }));
    await createGoogleHealthClient(credentials, { fetch: fake }).listDistance('start', 'end');
    expect(fake).toHaveBeenCalledTimes(4);
    expect(fake.mock.calls[3][1].headers.Authorization).toBe('Bearer second');
  });

  it.each([{ error: { status: 'PRIVATE' } }, { dataPoints: 'bad' }, { dataPoints: [], nextPageToken: 5 }])(
    'rejects malformed distance body %p', async (body) => {
      const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
        .mockResolvedValueOnce(json(body));
      await expect(createGoogleHealthClient(credentials, { fetch: fake }).listDistance('start', 'end')).rejects.toThrow('distance response invalid');
    },
  );

  it('rejects a repeated distance page token', async () => {
    const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockImplementation(async () => json({ nextPageToken: 'same' }));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listDistance('start', 'end')).rejects.toThrow('distance repeated page token');
  });

  it('retains malformed distance points for conversion to skip', async () => {
    const points = [{ distance: null }, { distance: 'bad' }, { distance: { interval: null } }];
    const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ dataPoints: points }));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listDistance('start', 'end')).resolves.toEqual(points);
  });

  it.each([
    JSON.stringify({ access_token: '', expires_in: 10 }),
    JSON.stringify({ access_token: '   ', expires_in: 10 }),
    JSON.stringify({ access_token: 'a', expires_in: 0 }),
    JSON.stringify({ access_token: 'a', expires_in: -1 }),
    JSON.stringify({ access_token: 'a', expires_in: 1e308 }),
    '{"access_token":"a","expires_in":1e400}',
  ])('rejects invalid token %s', async (rawBody) => {
    const fake = jest.fn().mockResolvedValueOnce(new Response(rawBody, { status: 200 }));
    await expect(createGoogleHealthClient(credentials, { fetch: fake }).listExercises()).rejects.toThrow('token response invalid');
  });

  it('detects revoked credentials and repeated pages', async () => {
    const revoked = jest.fn().mockResolvedValue(json({ error: 'invalid_grant' }, 400));
    await expect(createGoogleHealthClient(credentials, { fetch: revoked }).listExercises()).rejects.toBeInstanceOf(AuthorizationRevokedError);
    const repeated = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockImplementation(async () => json({ nextPageToken: 'same' }));
    await expect(createGoogleHealthClient(credentials, { fetch: repeated }).listExercises()).rejects.toThrow('repeated page token');
  });

  it('honors capped retry-after and sanitizes errors', async () => {
    const fake = jest.fn().mockResolvedValueOnce(json({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(json({}, 429, { 'Retry-After': '120' }))
      .mockResolvedValueOnce(json({ error: { status: 'PERMISSION_DENIED', message: 'private' } }, 403));
    const sleep = jest.fn().mockResolvedValue(undefined);
    await expect(createGoogleHealthClient(credentials, { fetch: fake, sleep }).listExercises()).rejects.toThrow('exercise HTTP 403 PERMISSION_DENIED');
    expect(sleep).toHaveBeenCalledWith(60000);
  });
});
