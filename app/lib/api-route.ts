import type { NextApiRequest, NextApiResponse } from 'next';
import type { ApiFailure } from '@/types/api';

export function requireGetMethod(req: NextApiRequest, res: NextApiResponse): boolean {
  if (req.method !== 'GET') {
    res.status(405).end();
    return false;
  }
  return true;
}

export function sendServiceUnavailable(res: NextApiResponse<ApiFailure>, logMessage: string, error: unknown, publicError: string) {
  console.error(logMessage, error instanceof Error ? error.name : 'Unknown error');
  return res.status(503).json({ success: false, error: publicError });
}

export function getReleaseSha(): string {
  return process.env.RELEASE_SHA || 'dev';
}
