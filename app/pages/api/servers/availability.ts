import type { NextApiRequest, NextApiResponse } from 'next';
import { getServersAvailability30d } from '@/lib/influx/server-metrics';
import { requireGetMethod, sendServiceUnavailable } from '@/lib/api-route';
import type { ApiResponse } from '@/types/api';

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<Awaited<ReturnType<typeof getServersAvailability30d>>>>) {
  if (!requireGetMethod(req, res)) return;
  try {
    return res.status(200).json({ success: true, data: await getServersAvailability30d() });
  } catch (error) {
    return sendServiceUnavailable(res, '/api/servers/availability: InfluxDB failure', error, 'Server metrics unavailable');
  }
}
