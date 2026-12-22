import type { NextApiRequest, NextApiResponse } from 'next';
import { InvalidCursorError, listActivitiesSnapshot } from '@/lib/running/archive-provider';
import { DEFAULT_ACTIVITY_PAGE_SIZE } from '@/lib/running/constants';
import { requireGetMethod, sendServiceUnavailable } from '@/lib/api-route';
import type { ApiFailure, RunningActivityListResponse } from '@/types/api';

export default async function handler(req: NextApiRequest, res: NextApiResponse<RunningActivityListResponse | ApiFailure>) {
  if (!requireGetMethod(req, res)) return;
  try {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : DEFAULT_ACTIVITY_PAGE_SIZE;
    if (Array.isArray(req.query.cursor)) throw new InvalidCursorError('Invalid cursor');
    const page = await listActivitiesSnapshot(limit, req.query.cursor);
    return res.status(200).json({ success: true, data: page.activities, nextCursor: page.nextCursor, hasMore: page.nextCursor !== null, lastCacheDate: page.lastCacheDate });
  } catch (error) {
    if (error instanceof InvalidCursorError) return res.status(400).json({ success: false, error: 'Invalid cursor' });
    return sendServiceUnavailable(res, '/api/running: archive failure', error, 'Running archive unavailable');
  }
}
