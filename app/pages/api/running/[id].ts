import type { NextApiRequest, NextApiResponse } from 'next';
import { runningArchiveRepository } from '@/lib/running/archive-provider';
import { isValidActivityId } from '@/lib/running/constants';
import { requireGetMethod, sendServiceUnavailable } from '@/lib/api-route';
import type { ApiResponse } from '@/types/api';
import type { RunningActivityDetail } from '@/types/running';

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<RunningActivityDetail>>) {
  if (!requireGetMethod(req, res)) return;
  const id = req.query.id;
  if (!isValidActivityId(id)) return res.status(400).json({ success: false, error: 'Invalid activity id' });
  try {
    const detail = await runningArchiveRepository.get(id);
    if (!detail) return res.status(404).json({ success: false, error: 'Activity not found' });
    return res.status(200).json({ success: true, data: detail });
  } catch (error) {
    return sendServiceUnavailable(res, '/api/running/[id]: archive failure', error, 'Running archive unavailable');
  }
}
