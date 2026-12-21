import { createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MILES_PER_KM = 0.621371;

function readCache(path, passphrase) {
  const content = readFileSync(path, 'utf8').replace(/^\uFEFF/, '').trim();
  if (passphrase !== undefined && passphrase !== '') {
    try {
      const wrapped = Buffer.from(content, 'base64');
      const cipherText = wrapped.subarray(16).toString('ascii');
      if (wrapped.length <= 16 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(cipherText)) throw new Error();
      const key = createHash('sha256').update(passphrase, 'utf8').digest();
      const decipher = createDecipheriv('aes-256-cbc', key, wrapped.subarray(0, 16));
      return Buffer.concat([decipher.update(Buffer.from(cipherText, 'base64')), decipher.final()]).toString('utf8');
    } catch {
      if (/^[{[<]/.test(content)) return content;
      throw new Error(`Cannot decrypt cache file ${basename(path)}`);
    }
  }
  if (/^[{[<]/.test(content)) return content;
  throw new Error(`Cannot read encrypted cache file ${basename(path)} without a passphrase`);
}

function parts(timestamp, timezone) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid activity or trackpoint timestamp');
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const values = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}:${values.second}` };
}

function elements(xml, tag) {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tag}\\s*>`, 'gi');
  return Array.from(xml.matchAll(pattern), (match) => match[1]);
}

function numberTag(xml, tag) {
  const value = elements(xml, tag)[0]?.trim();
  if (!value || !Number.isFinite(Number(value))) return null;
  return Number(value);
}

function formatPace(pace) {
  const seconds = Math.round(pace * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatDuration(duration) {
  const seconds = Math.floor(duration);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function parseTcx(xml, timezone) {
  const laps = elements(xml, 'Lap');
  const totals = laps.reduce((result, lap) => ({
    durationSeconds: result.durationSeconds + (numberTag(lap, 'TotalTimeSeconds') ?? 0),
    distanceMeters: result.distanceMeters + (numberTag(lap, 'DistanceMeters') ?? 0),
    calories: result.calories + (numberTag(lap, 'Calories') ?? 0),
  }), { durationSeconds: 0, distanceMeters: 0, calories: 0 });
  const chartData = { labels: [], heartRate: [], spo2: [], temperature: [] };
  for (const point of elements(xml, 'Trackpoint')) {
    const heartRate = numberTag(elements(point, 'HeartRateBpm')[0] ?? '', 'Value');
    const spo2 = numberTag(point, 'SpO2Percentage');
    const temperature = numberTag(point, 'Temperature');
    if (heartRate === null && spo2 === null && temperature === null) continue;
    const time = elements(point, 'Time')[0]?.trim();
    if (!time) continue;
    chartData.labels.push(parts(time, timezone).time);
    chartData.heartRate.push(heartRate);
    chartData.spo2.push(spo2);
    chartData.temperature.push(temperature);
  }
  return { totals, hasLaps: laps.length > 0, chartData: chartData.labels.length ? chartData : null };
}

function normalizeActivity(activity, cacheDir, passphrase, timezone) {
  const id = String(activity.logId);
  if (!/^\d+$/.test(id)) throw new Error('Invalid activity logId');
  const timestamp = new Date(activity.startTime).toISOString();
  const { date, time } = parts(timestamp, timezone);
  const distance = Number(activity.distance) * MILES_PER_KM;
  const duration = Number(activity.duration) / 1000;
  const pace = distance > 0 ? duration / 60 / distance : 0;
  const tcxPath = join(cacheDir, `${id}.tcx`);
  const tcx = existsSync(tcxPath) ? parseTcx(readCache(tcxPath, passphrase), timezone) : null;
  const totals = tcx?.hasLaps ? tcx.totals : {
    durationSeconds: duration, distanceMeters: Number(activity.distance) * 1000, calories: Number(activity.calories) || 0,
  };
  const distanceMiles = totals.distanceMeters * MILES_PER_KM / 1000;
  const summaryPace = distanceMiles > 0 ? totals.durationSeconds / 60 / distanceMiles : 0;
  return {
    id, date, time, timestamp, distance, duration, pace, paceFormatted: formatPace(pace),
    activityName: String(activity.activityName), type: String(activity.activityName),
    calories: totals.calories,
    summary: {
      startTime: timestamp, activityDate: date, durationSeconds: totals.durationSeconds,
      durationFormatted: formatDuration(totals.durationSeconds), distanceMeters: totals.distanceMeters,
      distanceMiles, calories: totals.calories, paceMinPerMile: summaryPace, paceFormatted: formatPace(summaryPace),
    },
    chartData: tcx?.chartData ?? null,
  };
}

export function exportFitbitArchive({ cacheDir, passphrase, timezone, outPath }) {
  if (!cacheDir || !timezone || !outPath) throw new Error('cacheDir, timezone, and outPath are required');
  new Intl.DateTimeFormat(undefined, { timeZone: timezone });
  const files = readdirSync(cacheDir).filter((name) => /^activities_.*\.json$/.test(name))
    .map((name) => ({ path: join(cacheDir, name), mtime: statSync(join(cacheDir, name)).mtime }))
    .sort((a, b) => b.mtime - a.mtime);
  if (!files.length) throw new Error('No activities JSON cache file found');
  const content = readCache(files[0].path, passphrase);
  let data;
  try {
    data = JSON.parse(content);
  } catch {
    throw new Error(`Invalid JSON in ${basename(files[0].path)}`);
  }
  if (!Array.isArray(data.activities)) throw new Error(`Invalid activities in ${basename(files[0].path)}`);
  const activities = data.activities.filter((activity) => {
    const miles = Number(activity.distance) * MILES_PER_KM;
    const seconds = Number(activity.duration) / 1000;
    return typeof activity.activityName === 'string' && /run/i.test(activity.activityName)
      && Number.isFinite(miles) && miles > 0 && Number.isFinite(seconds) && seconds >= 0 && seconds / 60 / miles <= 20;
  }).map((activity) => normalizeActivity(activity, cacheDir, passphrase, timezone))
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const archive = { lastCacheDate: files[0].mtime.toISOString(), activities };
  const temporary = join(dirname(outPath), `.${basename(outPath)}.${randomBytes(8).toString('hex')}.tmp`);
  try {
    writeFileSync(temporary, `${JSON.stringify(archive, null, 2)}\n`, { mode: 0o644, flag: 'wx' });
    chmodSync(temporary, 0o644);
    renameSync(temporary, outPath);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
  return archive;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const options = {};
    for (let index = 0; index < args.length; index += 2) {
      if (!['--cache-dir', '--key-env', '--timezone', '--out'].includes(args[index]) || !args[index + 1] || args[index + 1].startsWith('--')) throw new Error('Invalid CLI arguments');
      options[args[index]] = args[index + 1];
    }
    if (options['--key-env'] && !process.env[options['--key-env']]) throw new Error('Specified key environment variable is not set');
    exportFitbitArchive({ cacheDir: options['--cache-dir'], passphrase: process.env[options['--key-env']], timezone: options['--timezone'], outPath: options['--out'] });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
