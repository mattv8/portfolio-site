import type { NextApiRequest, NextApiResponse } from 'next';
import { runningArchiveRepository } from '@/lib/running/archive-provider';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).end();
  const id = req.query.id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(id)) return res.status(400).json({ success: false, error: 'Invalid activity id' });
  try {
    const detail = await runningArchiveRepository.get(id);
    if (!detail) return res.status(404).json({ success: false, error: 'Activity not found' });
    return res.status(200).json({ success: true, data: detail });
  } catch (error) {
    console.error('/api/running/[id]: archive failure', error instanceof Error ? error.name : 'Unknown error');
    return res.status(503).json({ success: false, error: 'Running archive unavailable' });
  }
}
