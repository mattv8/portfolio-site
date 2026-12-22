import { access } from 'node:fs/promises';
import path from 'node:path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { getArchiveHealth } from '@/lib/running/archive-provider';
import { isInfluxConfigured } from '@/lib/influx/server-metrics';
import { getReleaseSha, requireGetMethod } from '@/lib/api-route';
import type { HealthNotReadyResponse, HealthReadyResponse } from '@/types/api';

export default async function handler(req: NextApiRequest, res: NextApiResponse<HealthReadyResponse | HealthNotReadyResponse>) {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireGetMethod(req, res)) return;
  const release = getReleaseSha();
  try {
    const archive = await getArchiveHealth();
    if (!archive.ok) throw new Error(archive.error);
    if (!archive.count) throw new Error('Running archive is empty');
    await access(path.join(process.cwd(), 'public/assets/images/all/vis_logo_light.png'));
    return res.status(200).json({ status: 'ready', release, archiveCount: archive.count, influxConfigured: isInfluxConfigured() });
  } catch (error) {
    console.error('/api/health/ready: archive or asset failure', error instanceof Error ? error.name : 'Unknown error');
    return res.status(503).json({ status: 'not_ready', release, error: 'Readiness check failed' });
  }
}
