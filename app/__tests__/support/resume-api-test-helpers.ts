import type { NextApiResponse } from 'next';
import { readFile } from 'node:fs/promises';

export function createResponse() {
  const result: { status?: number; body?: unknown; headers: Record<string, string> } = { headers: {} };
  const response = {
    setHeader(name: string, value: string) { result.headers[name.toLowerCase()] = value; return response; },
    status(status: number) { result.status = status; return response; },
    json(value: unknown) { result.body = value; return response; },
  };
  return { result, response: response as unknown as NextApiResponse };
}

export function expectPrivateNoStore(headers: Record<string, string>) {
  expect(headers['cache-control']).toBe('private, no-store');
}

export function saveEnvironment() {
  const env = process.env;
  const fetch = global.fetch;
  return {
    reset: (overrides: Partial<NodeJS.ProcessEnv>) => { process.env = { ...env, ...overrides }; },
    restore: () => { process.env = env; global.fetch = fetch; },
  };
}

export function mockUtf8ReadFile() {
  return jest.mocked(readFile) as unknown as jest.MockedFunction<(path: string, encoding: 'utf8') => Promise<string>>;
}
