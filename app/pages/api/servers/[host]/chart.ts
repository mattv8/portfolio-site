import type { NextApiRequest, NextApiResponse } from 'next';
import { getServerChartSeries, InvalidHostError } from '@/lib/influx/server-metrics';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).end();
  try {
    if (typeof req.query.host !== 'string') throw new InvalidHostError('Invalid host');
    return res.status(200).json({ success: true, data: await getServerChartSeries(req.query.host) });
  } catch (error) {
    if (error instanceof InvalidHostError) return res.status(400).json({ success: false, error: 'Invalid host' });
    console.error('/api/servers/[host]/chart: InfluxDB failure', error instanceof Error ? error.name : 'Unknown error');
    return res.status(503).json({ success: false, error: 'Server metrics unavailable' });
  }
}
