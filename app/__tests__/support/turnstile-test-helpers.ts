import type { TurnstileOptions } from '@/components/resume/ResumeGate';

export function response(status: number, body?: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

export function makeTurnstile() {
  return {
    render: jest.fn<string, [HTMLElement, TurnstileOptions]>(() => 'widget-1'),
    remove: jest.fn(),
  };
}

export type FakeTurnstile = ReturnType<typeof makeTurnstile>;

export function lastOptions(turnstile: FakeTurnstile): TurnstileOptions {
  return turnstile.render.mock.calls.at(-1)![1];
}
