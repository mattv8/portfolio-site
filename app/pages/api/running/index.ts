import type { NextApiRequest, NextApiResponse } from 'next';
import { InvalidCursorError, listActivitiesSnapshot } from '@/lib/running/archive-provider';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).end();
  try {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 18;
    if (Array.isArray(req.query.cursor)) throw new InvalidCursorError('Invalid cursor');
    const page = await listActivitiesSnapshot(limit, req.query.cursor);
    return res.status(200).json({ success: true, data: page.activities, nextCursor: page.nextCursor, hasMore: page.nextCursor !== null, lastCacheDate: page.lastCacheDate });
  } catch (error) {
    if (error instanceof InvalidCursorError) return res.status(400).json({ success: false, error: 'Invalid cursor' });
    console.error('/api/running: archive failure', error instanceof Error ? error.name : 'Unknown error');
    return res.status(503).json({ success: false, error: 'Running archive unavailable' });
  }
}
