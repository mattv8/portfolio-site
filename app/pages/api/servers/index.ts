import type { NextApiRequest, NextApiResponse } from 'next';
import { getLiveServersSummary } from '@/lib/influx/server-metrics';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).end();
  try {
    return res.status(200).json({ success: true, data: await getLiveServersSummary() });
  } catch (error) {
    console.error('/api/servers: InfluxDB failure', error instanceof Error ? error.name : 'Unknown error');
    return res.status(503).json({ success: false, error: 'Server metrics unavailable' });
  }
}
