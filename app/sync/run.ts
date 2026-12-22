import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { getSystemErrorMap } from 'node:util';
import { isPublishableRun, toRunningActivity } from './activities.ts';
import { mergeActivities, readArchive, writeArchive } from './archive.ts';
import { GoogleHealthError, createGoogleHealthClient } from './google-health.ts';
import type { GoogleHealthClient } from './google-health.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 6 * 60 * 60 * 1000;
const CREDENTIAL_NAMES = ['GOOGLE_HEALTH_CLIENT_ID', 'GOOGLE_HEALTH_CLIENT_SECRET', 'GOOGLE_HEALTH_REFRESH_TOKEN'] as const;
const SYSTEM_ERROR_CODES = new Set([...getSystemErrorMap().values()].map(([code]) => code));
const ERROR_NAMES = new Set(['Error', 'SyntaxError', 'TypeError', 'RangeError', 'ReferenceError', 'URIError', 'EvalError', 'AggregateError']);
const SAFE_ERROR_MESSAGES = new Set(['Invalid running archive', 'Invalid exercise data', 'Conflicting duplicate activity']);

class MarkerWriteError extends Error {
  original: unknown;
  constructor(original: unknown) {
    super('Archive updated, but success marker write failed');
    this.original = original;
  }
}

function errorReason(error: unknown): string {
  if (error instanceof MarkerWriteError) return `${error.message}: ${errorReason(error.original)}`;
  if (error instanceof GoogleHealthError) return error.message;
  if (!(error instanceof Error)) return 'Unknown error';
  const code = (error as NodeJS.ErrnoException).code;
  if (code && SYSTEM_ERROR_CODES.has(code)) return code;
  if (SAFE_ERROR_MESSAGES.has(error.message)) return error.message;
  return ERROR_NAMES.has(error.name) ? error.name : 'Error';
}

function logFailure(error: unknown): void {
  console.error(`Sync failed: ${errorReason(error)}`);
}

export async function syncOnce({ client, archivePath, now, forceFull }: {
  client: GoogleHealthClient; archivePath: string; now: Date; forceFull?: boolean;
}): Promise<{ exercises: number; runs: number }> {
  const archive = await readArchive(archivePath);
  const hasGoogleRuns = archive.activities.some((activity) => activity.id.startsWith('gh-'));
  const needsBackfill = Boolean(forceFull) || (archive.schemaVersion ?? 1) < 2;
  const incremental = hasGoogleRuns && !needsBackfill;
  const since = incremental ? new Date(now.getTime() - 30 * DAY_MS).toISOString().slice(0, 10) : undefined;
  const exercises = await client.listExercises(since);
  const fetched = [];
  for (const point of exercises) {
    if (!isPublishableRun(point)) continue;
    const { startTime, endTime } = point.exercise.interval;
    const heartRate = await client.listHeartRate(startTime, endTime);
    const distance = await client.listDistance(startTime, endTime);
    fetched.push(toRunningActivity(point, heartRate, distance));
  }
  const removableSince = incremental && exercises.length ? new Date(now.getTime() - 29 * DAY_MS).toISOString() : null;
  const activities = mergeActivities({ existing: archive.activities, fetched, removableSince });
  await writeArchive(archivePath, { schemaVersion: 2, activities, lastCacheDate: now.toISOString() });
  return { exercises: exercises.length, runs: fetched.length };
}

type Sleep = (ms: number) => Promise<void>;
const sleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runLoop(task: () => Promise<void>, wait: Sleep = sleep): Promise<void> {
  for (;;) {
    try {
      await task();
    } catch (error) {
      logFailure(error);
    }
    await wait(INTERVAL_MS);
  }
}

export async function runCli(options: {
  env: NodeJS.ProcessEnv; once: boolean; wait?: Sleep; client?: GoogleHealthClient; now?: () => Date; forceFull?: boolean;
}): Promise<number> {
  const { env, once } = options;
  const missing = CREDENTIAL_NAMES.filter((name) => !env[name]?.trim());
  if (missing.length || !env.RUNNING_ARCHIVE_PATH) {
    console.error(missing.length ? `Missing credentials: ${missing.join(', ')}` : 'Missing RUNNING_ARCHIVE_PATH');
    if (once) return 1;
    for (;;) await (options.wait ?? sleep)(INTERVAL_MS);
  }
  const client = options.client ?? createGoogleHealthClient({
    clientId: env.GOOGLE_HEALTH_CLIENT_ID!, clientSecret: env.GOOGLE_HEALTH_CLIENT_SECRET!,
    refreshToken: env.GOOGLE_HEALTH_REFRESH_TOKEN!,
  });
  const archivePath = env.RUNNING_ARCHIVE_PATH;
  const task = async () => {
    const start = Date.now();
    const counts = await syncOnce({ client, archivePath, now: (options.now ?? (() => new Date()))(), forceFull: options.forceFull });
    if (env.SYNC_SUCCESS_PATH) {
      try {
        await writeFile(env.SYNC_SUCCESS_PATH, '');
      } catch (error) {
        throw new MarkerWriteError(error);
      }
    }
    console.log(`Sync complete: ${counts.exercises} exercises, ${counts.runs} runs, ${Date.now() - start}ms`);
  };
  if (!once) {
    await runLoop(task, options.wait);
    return 0;
  }
  try {
    await task();
    return 0;
  } catch (error) {
    logFailure(error);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runCli({ env: process.env, once: process.argv.includes('--once'), forceFull: process.argv.includes('--full') }).then((code) => { process.exitCode = code; });
}
