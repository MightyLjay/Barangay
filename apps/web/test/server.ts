import { vi } from 'vitest';
import type { SyncPushResponse } from '@barangay/shared';

export type SentOp = { opId: string; type: string; data: Record<string, unknown> };
type Answer = { status?: number; body?: unknown };

/**
 * Stands in for the network: `answer` gets each request and returns what the server says, or throws
 * for "no signal". Returns every request made, in order.
 */
export function stubServer(answer: (path: string, body: unknown) => Answer) {
  const calls: { path: string; body: unknown; headers: Record<string, string> }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^.*\/api\/v1/, '');
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ path, body, headers: (init.headers ?? {}) as Record<string, string> });
    const { status = 200, body: reply = {} } = answer(path, body);
    return new Response(JSON.stringify(reply), { status });
  });
  return calls;
}

/** A server that takes every op, giving help requests a number. */
export function accept(ops: SentOp[]): SyncPushResponse {
  return {
    results: ops.map((op) => ({
      opId: op.opId,
      status: 'applied' as const,
      ...(op.type === 'help_request.create' ? { ref: 1042 } : {}),
    })),
    serverTime: new Date().toISOString(),
  };
}

export const opsOf = (call: { body: unknown }) => (call.body as { ops: SentOp[] }).ops;

/** No signal: the request never leaves the phone. */
export function noSignal(): never {
  throw new TypeError('Failed to fetch');
}
