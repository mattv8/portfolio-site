import type { NextApiRequest, NextApiResponse } from 'next';
import { getReleaseSha, requireGetMethod } from '@/lib/api-route';
import type { HealthLiveResponse } from '@/types/api';

export default function handler(req: NextApiRequest, res: NextApiResponse<HealthLiveResponse>) {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireGetMethod(req, res)) return;
  return res.status(200).json({ status: 'ok', release: getReleaseSha() });
}
