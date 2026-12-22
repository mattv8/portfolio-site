export interface GoogleHealthCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}
export interface ExerciseSplitPoint {
  startTime?: string;
  startUtcOffset?: string;
  endTime?: string;
  endUtcOffset?: string;
  activeDuration?: string; // duration string e.g. "520s"
  metricsSummary?: {
    distanceMillimeters?: number;
    averagePaceSecondsPerMeter?: number;
  };
  splitType?: string; // e.g. "DISTANCE"
}
export interface HeartRateZoneDurationsPoint {
  lightTime?: string; // duration-s e.g. "300s"
  moderateTime?: string;
  vigorousTime?: string;
  peakTime?: string;
}
export interface ExercisePoint {
  dataPointName: string;
  exercise: {
    interval: { startTime: string; startUtcOffset: string; endTime: string; endUtcOffset: string };
    exerciseType: string;
    metricsSummary?: {
      caloriesKcal?: number;
      distanceMillimeters?: number;
      steps?: string | number; // live wire is int-string e.g. "7468"
      averageHeartRateBeatsPerMinute?: string | number; // live wire is int-string e.g. "150"
      elevationGainMillimeters?: number; // number (double)
      activeZoneMinutes?: string | number; // int-string
      heartRateZoneDurations?: HeartRateZoneDurationsPoint;
    };
    splits?: ExerciseSplitPoint[];
    activeDuration?: string;
  };
}
export interface HeartRatePoint {
  heartRate: { sampleTime: { physicalTime: string; utcOffset: string }; beatsPerMinute: string };
}
export interface DistancePoint {
  distance: {
    interval: { startTime: string; startUtcOffset?: string; endTime: string; endUtcOffset?: string };
    millimeters: string | number; // live wire is int-string e.g. "175000"
  };
}
export interface GoogleHealthClient {
  listExercises(sinceDate?: string): Promise<ExercisePoint[]>;
  listHeartRate(startTime: string, endTime: string): Promise<HeartRatePoint[]>;
  listDistance(startTime: string, endTime: string): Promise<DistancePoint[]>;
}

const MAX_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 30_000;
const EXPIRY_MARGIN_MS = 60_000;
const MAX_RETRY_AFTER_SECONDS = 60;
const EXERCISE_PAGE_SIZE = 25;
const HEART_RATE_PAGE_SIZE = 10000;
const DISTANCE_PAGE_SIZE = 1000;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function floorToMinuteIso(timestamp: string): string {
  const ms = Date.parse(timestamp);
  return Number.isFinite(ms) ? new Date(Math.floor(ms / 60_000) * 60_000).toISOString() : timestamp;
}

export class GoogleHealthError extends Error {}

class HttpError extends GoogleHealthError {
  status: number;
  constructor(kind: string, status: number, googleStatus: string) {
    super(`${kind} HTTP ${status}${googleStatus}`);
    this.status = status;
  }
}

export class AuthorizationRevokedError extends GoogleHealthError {
  constructor() {
    super('Google Health authorization revoked; run the authorize command again.');
    this.name = 'AuthorizationRevokedError';
  }
}

export function createGoogleHealthClient(
  credentials: GoogleHealthCredentials,
  dependencies: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void> } = {},
): GoogleHealthClient {
  const requestFetch = dependencies.fetch ?? fetch;
  const sleep = dependencies.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let token = '';
  let expiresAt = 0;

  async function request(url: string, kind: string, options: RequestInit = {}): Promise<Record<string, unknown>> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      let response: Response;
      let body: unknown;
      try {
        response = await requestFetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        body = response.ok ? await response.json() : await response.json().catch(() => ({}));
      } catch {
        if (attempt === MAX_ATTEMPTS - 1) throw new GoogleHealthError(`${kind} request failed`);
        await sleep(2 ** attempt * 1000 + Math.random() * 1000);
        continue;
      }
      const object = body !== null && typeof body === 'object' && !Array.isArray(body)
        ? body as Record<string, unknown> : null;
      if (response.ok) {
        if (!object) throw new GoogleHealthError(`${kind} response invalid`);
        return object;
      }
      if (kind === 'token' && object?.error === 'invalid_grant') throw new AuthorizationRevokedError();
      if (RETRYABLE_STATUSES.has(response.status) && attempt < MAX_ATTEMPTS - 1) {
        const retryAfter = response.headers.get('retry-after');
        const seconds = retryAfter !== null && /^\d+(?:\.\d+)?$/.test(retryAfter)
          ? Math.min(Number(retryAfter), MAX_RETRY_AFTER_SECONDS) : null;
        await sleep(seconds === null ? 2 ** attempt * 1000 + Math.random() * 1000 : seconds * 1000);
        continue;
      }
      const error = object?.error;
      const status = error && typeof error === 'object' && 'status' in error
        && typeof error.status === 'string' && /^[A-Z_]+$/.test(error.status) ? ` ${error.status}` : '';
      throw new HttpError(kind, response.status, status);
    }
    throw new GoogleHealthError(`${kind} request failed`);
  }

  async function accessToken(force = false): Promise<string> {
    if (!force && token && Date.now() < expiresAt) return token;
    const body = await request('https://oauth2.googleapis.com/token', 'token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: credentials.clientId, client_secret: credentials.clientSecret,
        refresh_token: credentials.refreshToken, grant_type: 'refresh_token',
      }),
    });
    if (typeof body.access_token !== 'string' || !body.access_token.trim() ||
        typeof body.expires_in !== 'number' || !Number.isFinite(body.expires_in) || body.expires_in <= 0) {
      throw new GoogleHealthError('token response invalid');
    }
    const nextExpiresAt = Date.now() + Math.max(0, body.expires_in * 1000 - EXPIRY_MARGIN_MS);
    if (!Number.isFinite(nextExpiresAt)) throw new GoogleHealthError('token response invalid');
    token = body.access_token;
    expiresAt = nextExpiresAt;
    return token;
  }

  async function pages<T>(type: string, pageSize: number, filter?: string): Promise<T[]> {
    const points: T[] = [];
    const seen = new Set<string>();
    let pageToken = '';
    do {
      const query = new URLSearchParams({ pageSize: String(pageSize) });
      if (filter) query.set('filter', filter);
      if (pageToken) query.set('pageToken', pageToken);
      const url = `https://health.googleapis.com/v4/users/me/dataTypes/${type}/dataPoints:reconcile?${query}`;
      let access = await accessToken();
      let body: Record<string, unknown>;
      try {
        body = await request(url, type, { headers: { Authorization: `Bearer ${access}` } });
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 401) throw error;
        access = await accessToken(true);
        body = await request(url, type, { headers: { Authorization: `Bearer ${access}` } });
      }
      if ('error' in body || ('dataPoints' in body && !Array.isArray(body.dataPoints)) ||
          ('nextPageToken' in body && typeof body.nextPageToken !== 'string')) {
        throw new GoogleHealthError(`${type} response invalid`);
      }
      if (type === 'exercise' && Array.isArray(body.dataPoints) && body.dataPoints.some((point) =>
        !point || typeof point !== 'object' || Array.isArray(point) ||
        !point.exercise || typeof point.exercise !== 'object' || Array.isArray(point.exercise))) {
        throw new GoogleHealthError(`${type} response invalid`);
      }
      if (Array.isArray(body.dataPoints)) points.push(...body.dataPoints as T[]);
      pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : '';
      if (pageToken && seen.has(pageToken)) throw new GoogleHealthError(`${type} repeated page token`);
      if (pageToken) seen.add(pageToken);
    } while (pageToken);
    return points;
  }

  return {
    listExercises: (sinceDate) => pages<ExercisePoint>(
      'exercise', EXERCISE_PAGE_SIZE, sinceDate ? `exercise.interval.civil_start_time >= "${sinceDate}"` : undefined,
    ),
    listHeartRate: (startTime, endTime) => pages<HeartRatePoint>(
      'heart-rate', HEART_RATE_PAGE_SIZE,
      `heart_rate.sample_time.physical_time >= "${startTime}" AND heart_rate.sample_time.physical_time < "${endTime}"`,
    ),
    listDistance: (startTime, endTime) => pages<DistancePoint>(
      'distance', DISTANCE_PAGE_SIZE,
      `distance.interval.start_time >= "${floorToMinuteIso(startTime)}" AND distance.interval.start_time < "${endTime}"`,
    ),
  };
}
