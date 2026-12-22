import type { NextApiRequest, NextApiResponse } from 'next';
import { getServerChartSeries, InvalidHostError } from '@/lib/influx/server-metrics';
import { requireGetMethod, sendServiceUnavailable } from '@/lib/api-route';
import type { ApiResponse } from '@/types/api';

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<Awaited<ReturnType<typeof getServerChartSeries>>>>) {
  if (!requireGetMethod(req, res)) return;
  try {
    if (typeof req.query.host !== 'string') throw new InvalidHostError('Invalid host');
    return res.status(200).json({ success: true, data: await getServerChartSeries(req.query.host) });
  } catch (error) {
    if (error instanceof InvalidHostError) return res.status(400).json({ success: false, error: 'Invalid host' });
    return sendServiceUnavailable(res, '/api/servers/[host]/chart: InfluxDB failure', error, 'Server metrics unavailable');
  }
}
