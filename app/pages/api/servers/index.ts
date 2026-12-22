import type { NextApiRequest, NextApiResponse } from 'next';
import { getLiveServersSummary } from '@/lib/influx/server-metrics';
import { requireGetMethod, sendServiceUnavailable } from '@/lib/api-route';
import type { ApiResponse } from '@/types/api';

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<Awaited<ReturnType<typeof getLiveServersSummary>>>>) {
  if (!requireGetMethod(req, res)) return;
  try {
    return res.status(200).json({ success: true, data: await getLiveServersSummary() });
  } catch (error) {
    return sendServiceUnavailable(res, '/api/servers: InfluxDB failure', error, 'Server metrics unavailable');
  }
}
