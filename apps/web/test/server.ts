import { vi } from 'vitest';
import type { HelpRequestStatus, SyncOpResult, SyncPushResponse } from '@barangay/shared';

export type SentOp = { opId: string; type: string; data: Record<string, unknown> };
type Answer = { status?: number; body?: unknown };

/**
 * Stands in for the network: `answer` gets each request and returns what the server says, or throws
 * for "no signal"; a promise is an answer that takes its time. Returns every request made, in order.
 */
export function stubServer(answer: (path: string, body: unknown) => Answer | Promise<Answer>) {
  const calls: { path: string; body: unknown; headers: Record<string, string> }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^.*\/api\/v1/, '');
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ path, body, headers: (init.headers ?? {}) as Record<string, string> });
    const { status = 200, body: reply = {} } = await answer(path, body);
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

/** Wraps every request: `handle` lets the server deal with it and gives its answer. */
type Signal = (path: string, handle: () => Answer) => Promise<Answer>;

/**
 * The API's own rules for phones and what they send (apps/api/src/sync), in memory: for tests in
 * which the server comes to know a phone, erases it or forgets it along the way.
 */
export function phoneServer() {
  /** `secret` null: erased with "Remove my information", so nobody can use this id again. */
  const phones = new Map<string, { secret: string | null; registered: boolean }>();
  const members = new Map<string, { phone: string; name: string }>();
  const requests = new Map<
    string,
    { phone: string; refCode: number; status: HelpRequestStatus; updatedAt: string }
  >();
  /** Who was marked safe: "me", or a household member's name. */
  const safe: string[] = [];

  function apply({ type, data }: SentOp, id: string, secret: string): Omit<SyncOpResult, 'opId'> {
    const refuse = (reason: string) => ({ status: 'rejected' as const, reason });
    const phone = phones.get(id);
    const known = phone?.secret === secret;
    const taken = phone !== undefined && !known;
    const now = new Date().toISOString();

    if (type === 'resident.upsert') {
      if (data.id !== id) return refuse(known ? 'wrong_device' : 'unknown_device');
      if (taken) return refuse('device_mismatch');
      const household = data.household as { id: string; name: string }[];
      if (household.some((m) => members.has(m.id) && members.get(m.id)!.phone !== id)) {
        return refuse('invalid');
      }
      phones.set(id, { secret, registered: true });
      for (const { id: memberId, name } of household) members.set(memberId, { phone: id, name });
      return { status: 'applied' };
    }
    if (type === 'check_in.create') {
      if (!known || !phone.registered) return refuse('not_registered');
      const member = data.memberId
        ? members.get(data.memberId as string)
        : { phone: id, name: 'me' };
      if (member?.phone !== id || !member.name) return refuse('unknown_member');
      safe.push(member.name);
      return { status: 'applied' };
    }
    if (type === 'help_request.create') {
      if (taken) return refuse('device_mismatch');
      const already = requests.get(data.id as string);
      if (already) {
        return already.phone === id
          ? { status: 'duplicate', ref: already.refCode }
          : refuse('id_conflict');
      }
      if (!known) phones.set(id, { secret, registered: false });
      const refCode = 1042 + requests.size;
      requests.set(data.id as string, { phone: id, refCode, status: 'new', updatedAt: now });
      return { status: 'applied', ref: refCode };
    }
    if (type === 'help_request.cancel') {
      if (!known) return refuse('not_registered');
      const request = requests.get(data.helpRequestId as string);
      if (request?.phone !== id) return refuse('not_found');
      Object.assign(request, { status: 'cancelled', updatedAt: now });
      return { status: 'applied', ref: request.refCode };
    }
    return refuse('unknown_type');
  }

  function handle(path: string, token: string, body: unknown): Answer {
    const [id = '', secret = ''] = token.split('.');
    if (path === '/sync/push') {
      const results = (body as { ops: SentOp[] }).ops.map((op) => ({
        opId: op.opId,
        ...apply(op, id, secret),
      }));
      return { body: { results, serverTime: new Date().toISOString() } };
    }
    const phone = phones.get(id);
    if (!phone || phone.secret !== secret)
      return { status: 401, body: { error: 'unknown_device' } };
    if (path === '/residents/me') {
      phone.secret = null;
      for (const member of members.values()) if (member.phone === id) member.name = '';
      return { status: 204 };
    }
    if (path.startsWith('/sync/pull')) {
      const since = new URLSearchParams(path.split('?')[1]).get('since') ?? '';
      const helpRequests = [...requests]
        .filter(([, request]) => request.phone === id && request.updatedAt >= since)
        .map(([requestId, { refCode, status, updatedAt }]) => ({
          id: requestId,
          refCode,
          type: 'rescue',
          status,
          acknowledgedAt: null,
          resolvedAt: null,
          updatedAt,
        }));
      const time = new Date().toISOString();
      return { body: { helpRequests, cursor: time, serverTime: time } };
    }
    return { status: 404, body: { error: 'not_found' } };
  }

  /** From now on the phone reaches this server, through `signal`. */
  function connect(signal: Signal = async (_path, handle) => handle()) {
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const path = url.replace(/^.*\/api\/v1/, '');
      const headers = (init.headers ?? {}) as Record<string, string>;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
      const answer = await signal(path, () => handle(path, headers['x-device-token'] ?? '', body));
      const empty = answer.body === undefined;
      return new Response(empty ? null : JSON.stringify(answer.body), {
        status: answer.status ?? 200,
      });
    });
  }

  return { phones, members, requests, safe, connect };
}
