import type { NextApiRequest, NextApiResponse } from 'next';

export function createResumeHandler<T>({ action, pathVariable, load, logLabel = 'Resume service' }: {
  action: string;
  pathVariable: string;
  load: (path: string) => Promise<T>;
  logLabel?: 'Resume service' | 'Film resume service';
}) {
  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const contentType = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
    const token: unknown = req.body?.token;
    if (contentType !== 'application/json' || typeof token !== 'string' || !token.trim() || token.length > 2048) {
      return res.status(400).json({ error: 'Invalid request' });
    }

    const secret = process.env.TURNSTILE_SECRET_KEY;
    const path = process.env[pathVariable];
    const hostnames = (process.env.TURNSTILE_ALLOWED_HOSTNAMES ?? '').split(',').map((host) => host.trim()).filter(Boolean);
    if (!secret?.trim() || !path?.trim() || !hostnames.length) {
      console.error(`${logLabel}: configuration unavailable`);
      return res.status(503).json({ error: 'Service unavailable' });
    }

    let verification: Record<string, unknown>;
    try {
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: new URLSearchParams({ secret, response: token }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('Verification unavailable');
      const result: unknown = await response.json();
      if (result === null || typeof result !== 'object' || Array.isArray(result)) throw new Error('Invalid verification response');
      verification = result as Record<string, unknown>;
      if (typeof verification.success !== 'boolean') throw new Error('Invalid verification response');
      const codes = verification['error-codes'];
      if (codes !== undefined && (!Array.isArray(codes) || !codes.every((code) => typeof code === 'string'))) {
        throw new Error('Invalid verification response');
      }
      if (verification.success && (typeof verification.action !== 'string' || typeof verification.hostname !== 'string')) {
        throw new Error('Invalid verification response');
      }
      if (Array.isArray(codes) && codes.some((code) =>
        ['internal-error', 'missing-input-secret', 'invalid-input-secret', 'bad-request'].includes(code))) {
        throw new Error('Verification unavailable');
      }
    } catch {
      console.error(`${logLabel}: verification unavailable`);
      return res.status(503).json({ error: 'Service unavailable' });
    }
    if (!verification.success || verification.action !== action
      || typeof verification.hostname !== 'string' || !hostnames.includes(verification.hostname)) {
      return res.status(403).json({ error: 'Verification rejected' });
    }
    try {
      const data = await load(path);
      return res.status(200).json({ data });
    } catch {
      console.error(`${logLabel}: data unavailable`);
      return res.status(503).json({ error: 'Service unavailable' });
    }
  };
}
