/** @jest-environment node */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sample from '../fixtures/running-archive.sample.json';
import { getArchiveHealth, runningArchiveRepository } from '../../lib/running/archive-provider';
import { readArchive, writeArchive } from '../../sync/archive';
import type { RunningArchiveFile } from '../../types/running';

type Activity = Record<string, unknown> & { summary: Record<string, unknown>; chartData: Record<string, unknown> };

describe('persisted archive boundaries', () => {
  let directory: string;
  const previousPath = process.env.RUNNING_ARCHIVE_PATH;

  beforeAll(async () => { directory = await mkdtemp(path.join(os.tmpdir(), 'archive-schema-')); });
  afterAll(async () => {
    if (previousPath === undefined) delete process.env.RUNNING_ARCHIVE_PATH;
    else process.env.RUNNING_ARCHIVE_PATH = previousPath;
    await rm(directory, { recursive: true, force: true });
  });

  const cases: [string, (archive: Record<string, unknown>, activity: Activity) => void, boolean][] = [
    ['v1', (a) => { a.schemaVersion = 1; }, true],
    ['v2', (a) => { a.schemaVersion = 2; }, true],
    ['missing version', (a) => { delete a.schemaVersion; }, true],
    ['no rows', (a) => { a.activities = []; }, true],
    ['duplicate ids', (a, row) => { a.activities = [row, row]; }, false],
    ['optional fields absent', (_a, row) => { delete row.summary.steps; delete row.heartRateZones; delete row.splits; delete row.chartData.pace; }, true],
    ['nullable fields null', (_a, row) => { row.heartRateZones = null; row.chartData.pace = null; }, true],
    ['optional integer null', (_a, row) => { row.summary.steps = null; }, false],
    ['boolean number', (_a, row) => { row.distance = true; }, false],
    ['blank id', (_a, row) => { row.id = ''; }, false],
    ['malformed id', (_a, row) => { row.id = 'bad/id'; }, false],
    ['unsafe integer', (_a, row) => { row.summary.steps = Number.MAX_SAFE_INTEGER + 1; }, false],
    ['mismatched labels', (_a, row) => { row.chartData.elapsedLabels = []; }, false],
    ['extra fields', (a, row) => { a.extra = 'private'; row.extra = 'private'; row.summary.extra = 'private'; }, true],
    ['non-finite JSON number', (_a, row) => { row.distance = '__OVERFLOW__'; }, false],
  ];

  test.each(cases)('%s: worker and web agree', async (name, mutate, accepted) => {
    const archive = JSON.parse(JSON.stringify(sample)) as Record<string, unknown>;
    const activity = (archive.activities as Activity[])[0];
    archive.activities = [activity];
    mutate(archive, activity);
    const content = JSON.stringify(archive).replace('"__OVERFLOW__"', '1e400');
    const file = path.join(directory, `${name}.json`);
    await writeFile(file, content);
    process.env.RUNNING_ARCHIVE_PATH = file;

    if (accepted) {
      await expect(readArchive(file)).resolves.toEqual(JSON.parse(content));
      await expect(getArchiveHealth()).resolves.toEqual({ ok: true, count: (archive.activities as unknown[]).length });
    } else {
      await expect(readArchive(file)).rejects.toThrow('Invalid running archive');
      await expect(getArchiveHealth()).resolves.toEqual({ ok: false, error: 'Invalid running archive' });
    }
  });

  test('write serializes before validation and web projects extra fields', async () => {
    const archive = JSON.parse(JSON.stringify(sample)) as RunningArchiveFile & { extra?: string };
    archive.activities = [archive.activities[0]];
    archive.extra = 'private';
    Object.assign(archive.activities[0], { extra: 'private' });
    Object.assign(archive.activities[0].summary, { extra: 'private' });
    archive.activities[0].chartData!.heartRate[0] = Infinity;
    const file = path.join(directory, 'projection.json');
    await writeArchive(file, archive);
    const serialized = await readFile(file, 'utf8');
    expect(serialized).toBe(JSON.stringify(archive, null, 2));
    expect(JSON.parse(serialized).activities[0].chartData.heartRate[0]).toBeNull();
    process.env.RUNNING_ARCHIVE_PATH = file;
    const detail = await runningArchiveRepository.get(archive.activities[0].id);
    expect(detail).not.toHaveProperty('extra');
    expect(detail?.summary).not.toHaveProperty('extra');
    const list = await runningArchiveRepository.list(10);
    expect(list.activities[0]).toMatchObject({ id: detail?.id, summary: detail?.summary, chartData: null });
    expect(list.activities[0]).not.toHaveProperty('heartRateZones');
    expect(list.activities[0]).not.toHaveProperty('splits');
    await expect(writeArchive(file, { lastCacheDate: '', activities: [] })).rejects.toThrow('Invalid running archive');
  });
});
