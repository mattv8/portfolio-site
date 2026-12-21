import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const passphrase = 'test-passphrase';
let directory: string;

function encrypt(content: string): string {
  const iv = randomBytes(16);
  const key = createHash('sha256').update(passphrase, 'utf8').digest();
  const cipher = createCipheriv('aes-256-cbc', key, iv);
  const ciphertext = Buffer.concat([cipher.update(content, 'utf8'), cipher.final()]).toString('base64');
  return Buffer.concat([iv, Buffer.from(ciphertext, 'ascii')]).toString('base64');
}

afterEach(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

test('exports newest cache with timezone-aware telemetry and no private fields', () => {
  directory = mkdtempSync(join(tmpdir(), 'fitbit-export-'));
  const output = join(directory, 'output.json');
  const run = (logId: number, startTime: string) => ({
    logId, startTime, activityName: 'Morning Run', distance: 5, duration: 1800000, calories: 200,
    tcxLink: 'https://api.fitbit.com/private', encodedId: 'user', user_id: 'private', access_token: 'secret',
  });
  const activities = [
    run(101, '2025-01-02T16:04:05Z'), run(102, '2025-01-01T15:02:03Z'),
    { ...run(103, '2025-01-01T15:02:03Z'), activityName: 'Walk' },
    { ...run(104, '2025-01-01T15:02:03Z'), duration: 9000000 },
  ];
  const latest = join(directory, 'activities_all_100.json');
  writeFileSync(latest, encrypt(JSON.stringify({ activities })));
  const old = join(directory, 'activities_old.json');
  writeFileSync(old, JSON.stringify({ activities: [run(999, '2025-01-01T00:00:00Z')] }));
  utimesSync(old, new Date('2024-01-01T00:00:00Z'), new Date('2024-01-01T00:00:00Z'));
  utimesSync(latest, new Date('2025-02-01T00:00:00Z'), new Date('2025-02-01T00:00:00Z'));
  writeFileSync(join(directory, 'activities_main_list.cache'), 'a:1:{s:12:"access_token";s:6:"secret";}');
  writeFileSync(join(directory, '101.tcx'), encrypt(`<tcx:TrainingCenterDatabase xmlns:tcx="urn:tcx">
    <tcx:Lap><tcx:TotalTimeSeconds>1200</tcx:TotalTimeSeconds><tcx:DistanceMeters>3000</tcx:DistanceMeters><tcx:Calories>120</tcx:Calories></tcx:Lap>
    <tcx:Lap><tcx:TotalTimeSeconds>600</tcx:TotalTimeSeconds><tcx:DistanceMeters>2000</tcx:DistanceMeters><tcx:Calories>80</tcx:Calories>
    <tcx:Trackpoint><tcx:Time>2025-01-02T16:04:05Z</tcx:Time><tcx:Position><tcx:LatitudeDegrees>40.7608</tcx:LatitudeDegrees><tcx:LongitudeDegrees>-111.8910</tcx:LongitudeDegrees></tcx:Position><tcx:HeartRateBpm><tcx:Value>145</tcx:Value></tcx:HeartRateBpm><tcx:SpO2Percentage>97</tcx:SpO2Percentage><tcx:Temperature>36.5</tcx:Temperature></tcx:Trackpoint></tcx:Lap>
    </tcx:TrainingCenterDatabase>`));
  writeFileSync(join(directory, '102.tcx'), '<Trackpoint><Time>2025-01-01T15:02:03Z</Time><HeartRateBpm><Value>130</Value></HeartRateBpm></Trackpoint>');
  execFileSync(process.execPath, [resolve(__dirname, '../../../scripts/export-fitbit-archive.mjs'), '--cache-dir', directory, '--key-env', 'TEST_FITBIT_KEY', '--timezone', 'America/Denver', '--out', output], { env: { ...process.env, TEST_FITBIT_KEY: passphrase } });
  const serialized = readFileSync(output, 'utf8');
  const archive = JSON.parse(serialized);
  expect(archive.lastCacheDate).toBe(statSync(latest).mtime.toISOString());
  expect(archive.activities.map((activity: { id: string }) => activity.id)).toEqual(['101', '102']);
  expect(Object.keys(archive.activities[0]).sort()).toEqual([
    'activityName', 'calories', 'chartData', 'date', 'distance', 'duration', 'id', 'pace', 'paceFormatted', 'summary', 'time', 'timestamp', 'type',
  ].sort());
  expect(Object.keys(archive.activities[0].summary).sort()).toEqual([
    'activityDate', 'calories', 'distanceMeters', 'distanceMiles', 'durationFormatted', 'durationSeconds', 'paceFormatted', 'paceMinPerMile', 'startTime',
  ].sort());
  expect(archive.activities[0]).toMatchObject({
    date: '2025-01-02', time: '09:04:05', duration: 1800, calories: 200,
    summary: { durationSeconds: 1800, durationFormatted: '00:30:00', distanceMeters: 5000, calories: 200 },
    chartData: { labels: ['09:04:05'], heartRate: [145], spo2: [97], temperature: [36.5] },
  });
  expect(archive.activities[1].chartData).toEqual({ labels: ['08:02:03'], heartRate: [130], spo2: [null], temperature: [null] });
  for (const poison of ['tcxLink', 'encodedId', 'LatitudeDegrees', 'LongitudeDegrees', '40.7608', '-111.8910', 'Position', 'access_token', 'api.fitbit.com']) {
    expect(serialized).not.toContain(poison);
  }
  expect(statSync(output).mode & 0o777).toBe(0o644);
});

test('rejects a wrong passphrase without exposing cache contents', () => {
  directory = mkdtempSync(join(tmpdir(), 'fitbit-export-'));
  writeFileSync(join(directory, 'activities_all.json'), encrypt('{"access_token":"sensitive"}'));
  try {
    execFileSync(process.execPath, [resolve(__dirname, '../../../scripts/export-fitbit-archive.mjs'), '--cache-dir', directory, '--key-env', 'TEST_FITBIT_KEY', '--timezone', 'UTC', '--out', join(directory, 'out.json')], {
      env: { ...process.env, TEST_FITBIT_KEY: 'wrong' }, stdio: 'pipe',
    });
    throw new Error('Expected export failure');
  } catch (error) {
    const stderr = String((error as { stderr?: Buffer }).stderr);
    expect(stderr).toContain('activities_all.json');
    expect(stderr).not.toContain('sensitive');
    expect(stderr).not.toContain('wrong');
  }
});

test.each([false, true])('exports BOM-prefixed plaintext JSON and TCX with passphrase configured: %s', (withPassphrase) => {
  directory = mkdtempSync(join(tmpdir(), 'fitbit-export-'));
  const output = join(directory, 'output.json');
  const activity = { logId: 101, startTime: '2025-01-02T16:04:05Z', activityName: 'Run', distance: 5, duration: 1800000, calories: 200 };
  writeFileSync(join(directory, 'activities_all.json'), `\uFEFF${JSON.stringify({ activities: [activity] })}`);
  writeFileSync(join(directory, '101.tcx'), '\uFEFF<Trackpoint><Time>2025-01-02T16:04:05Z</Time><HeartRateBpm><Value>145</Value></HeartRateBpm></Trackpoint>');
  const args = [resolve(__dirname, '../../../scripts/export-fitbit-archive.mjs'), '--cache-dir', directory, '--timezone', 'UTC', '--out', output];
  if (withPassphrase) args.push('--key-env', 'TEST_FITBIT_KEY');
  execFileSync(process.execPath, args, { env: { ...process.env, TEST_FITBIT_KEY: passphrase } });
  expect(JSON.parse(readFileSync(output, 'utf8')).activities[0].chartData.heartRate).toEqual([145]);
});
