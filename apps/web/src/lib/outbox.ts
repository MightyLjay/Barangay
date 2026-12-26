import {
  MAX_SYNC_BATCH,
  SyncPushResponseSchema,
  isStaffOp,
  type SyncOpResult,
  type SyncOpType,
} from '@barangay/shared';
import { apiFetch, ApiError, NetworkError } from './api';
import { deviceOnline } from './connectivity';
import { db, type OutboxOp } from './db';
import { deviceHeader, sentAs } from './device';

/**
 * The outbox (DESIGN §7). Anything the person does is written to IndexedDB first and shown
 * immediately as "saved on this phone"; this module delivers it to `/sync/push` when it can.
 *
 * - Ops go in creation order, so a registration is always sent before the check-ins after it.
 * - Every op has its own UUID, so sending one twice is harmless (the server answers "duplicate").
 * - Failed attempts back off exponentially **with random jitter**: after a storm, thousands of
 *   phones get signal back at the same moment, and jitter spreads their retries out.
 * - Responder ops (`isStaffOp`) wait while nobody is signed in, and if the server says the
 *   session ended they are kept, not dropped, until the responder signs in again.
 */

const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 5 * 60_000;

/**
 * Called after the server answers for an op, to update what the screens show. `deviceId`: the
 * phone's identity it was sent under, which may not be the one the phone has by now.
 */
type SettleHandler = (op: OutboxOp, result: SyncOpResult, deviceId?: string) => Promise<void>;
const settleHandlers = new Map<string, SettleHandler>();

export function onSettled(type: SyncOpType, handler: SettleHandler) {
  settleHandlers.set(type, handler);
}

/**
 * Adds an op. Call inside the same Dexie transaction as the local change it belongs to, so the
 * phone never has a change without its op (or the other way round).
 */
export async function enqueue(type: SyncOpType, data: unknown, opId = crypto.randomUUID()) {
  const now = Date.now();
  // Always after the op before it, also when the clock was set back or both fall in the same
  // millisecond: a cancellation must not go out before its request.
  const last = await db.outbox.orderBy('createdAt').last();
  await db.outbox.put({
    opId,
    type,
    data,
    createdAt: Math.max(now, (last?.createdAt ?? 0) + 1),
    state: 'pending',
    attempts: 0,
    nextAttemptAt: now,
  });
  // Ops go in order, so a new op would otherwise wait behind older ones still backing off.
  // The person just acted: try everything now (one attempt — backoff resumes if it fails).
  await db.outbox
    .where('state')
    .equals('pending')
    .modify((op) => {
      op.nextAttemptAt = Math.min(op.nextAttemptAt, now);
    });
  return opId;
}

/** The ops of one kind that the server has not answered yet. */
export function waitingOps(type: SyncOpType) {
  return db.outbox
    .where('type')
    .equals(type)
    .and((op) => op.state === 'pending');
}

export function backoffDelay(attempts: number): number {
  const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.min(attempts, 10));
  return Math.round(exponential * (0.5 + Math.random())); // ±50 % jitter
}

/** A wait longer than any backoff means the clock was ahead when it was set: over, then. */
export function isDue(nextAttemptAt: number, now = Date.now()): boolean {
  return nextAttemptAt <= now || nextAttemptAt - now > MAX_DELAY_MS * 1.5;
}

let retryTimer: number | undefined;
function scheduleRetry(at: number) {
  window.clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => void flushOutbox(), Math.max(1000, at - Date.now()));
}

let flushing: Promise<void> | null = null;

/** Sends everything that is due. Concurrent calls share the flush in progress. */
export function flushOutbox(): Promise<void> {
  flushing ??= doFlush().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Headers that say who is sending: the phone, plus the responder if one is signed in. */
async function senderHeaders(): Promise<{ headers: Record<string, string>; staff: boolean }> {
  const headers = await deviceHeader();
  const session = await db.staffSession.get('me');
  if (session && !session.expired) {
    headers.authorization = `Bearer ${session.token}`;
    return { headers, staff: true };
  }
  return { headers, staff: false };
}

/**
 * Ops per push. Halved when the server says a batch is too big (413: long notes in a script that
 * takes several bytes a letter), so one big batch can't hold up everything queued behind it.
 */
let batchSize = MAX_SYNC_BATCH;

async function doFlush(): Promise<void> {
  // Deliberately not isOnline(): when our server was unreachable, the next scheduled retry is
  // itself the check that it is back (a success flips the connectivity banner too).
  if (!deviceOnline()) return;
  for (;;) {
    const { headers, staff } = await senderHeaders();
    const pending = (await db.outbox.where('state').equals('pending').sortBy('createdAt')).filter(
      (op) => staff || !isStaffOp(op.type),
    );
    // Only now, after reading: against an earlier time, a request saved a moment ago is not due yet.
    const now = Date.now();
    if (pending.length === 0) return;
    // Keep order: stop at the first op that isn't due yet.
    const firstNotDue = pending.findIndex((op) => !isDue(op.nextAttemptAt, now));
    const due = (firstNotDue === -1 ? pending : pending.slice(0, firstNotDue)).slice(0, batchSize);
    if (due.length === 0) {
      scheduleRetry(pending[0]!.nextAttemptAt);
      return;
    }

    let results: SyncOpResult[];
    try {
      const raw = await apiFetch<unknown>('/sync/push', {
        method: 'POST',
        headers,
        json: { ops: due.map(({ opId, type, data }) => ({ opId, type, data })) },
      });
      results = SyncPushResponseSchema.parse(raw).results;
      batchSize = MAX_SYNC_BATCH;
    } catch (error) {
      if (error instanceof ApiError && error.status === 413) {
        if (due.length > 1) {
          batchSize = Math.max(1, Math.floor(due.length / 2));
          continue;
        }
        // One op on its own is too big: it can never be sent. Settle it as refused so the rest
        // of the queue moves (the screens show it as not sent).
        const result = { opId: due[0]!.opId, status: 'rejected' as const, reason: 'too_large' };
        await settleHandlers.get(due[0]!.type)?.(due[0]!, result);
        await db.outbox.update(due[0]!.opId, { state: 'rejected', reason: result.reason });
        continue;
      }
      const retryable =
        error instanceof NetworkError ||
        (error instanceof ApiError && (error.status >= 500 || error.status === 429));
      if (!retryable) console.error('Outbox batch refused', error);
      // Back off the whole batch. Non-retryable batch errors (a bug) also back off rather than
      // drop anything: the person's data stays on the phone.
      const attempts = due[0]!.attempts + 1;
      const next = Date.now() + backoffDelay(attempts);
      await db.outbox.bulkUpdate(
        due.map((op) => ({ key: op.opId, changes: { attempts, nextAttemptAt: next } })),
      );
      scheduleRetry(next);
      return;
    }

    const byId = new Map(results.map((r) => [r.opId, r]));
    for (const op of due) {
      const result = byId.get(op.opId);
      if (!result) {
        // Not answered: many requests came at once, and the server asks this one to wait
        // (apps/api/src/sync/limits.ts). It stays here, in its place, and goes out later.
        const attempts = op.attempts + 1;
        await db.outbox.update(op.opId, {
          attempts,
          nextAttemptAt: Date.now() + backoffDelay(attempts),
        });
        continue;
      }
      if (result.status === 'rejected' && result.reason === 'unauthorized' && isStaffOp(op.type)) {
        // The responder's session ended (expired or signed out elsewhere). Keep the op; it goes
        // out after they sign in again. Only that session: someone may have signed in since.
        await db.staffSession
          .where('key')
          .equals('me')
          .and((session) => `Bearer ${session.token}` === headers.authorization)
          .modify({ expired: true });
        continue;
      }
      await settleHandlers.get(op.type)?.(op, result, sentAs(headers));
      if (result.status === 'rejected') {
        await db.outbox.update(op.opId, { state: 'rejected', reason: result.reason });
      } else {
        await db.outbox.delete(op.opId);
      }
    }
  }
}

/**
 * Signal just came back: forget the old backoff and retry within a few seconds. The random
 * spread keeps a whole barangay's phones from hitting the server in the same instant.
 */
export async function retrySoon(maxJitterMs = 4000): Promise<void> {
  // A try still under way would set its long wait again when it fails: let it finish first.
  await flushing?.catch(() => {});
  const at = Date.now() + Math.round(Math.random() * maxJitterMs);
  const sooner = (item: { nextAttemptAt: number }) => {
    item.nextAttemptAt = Math.min(item.nextAttemptAt, at);
  };
  await db.outbox.where('state').equals('pending').modify(sooner);
  // Photos waiting for signal too (lib/photos.ts).
  await db.photos.where('state').equals('pending').modify(sooner);
}
