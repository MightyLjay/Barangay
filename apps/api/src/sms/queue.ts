import { and, asc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { toGsm7 } from '@barangay/shared';
import type { Db, Tx } from '../db/client';
import { describeError } from '../db/errors';
import { smsMessages } from '../db/schema';
import { SmsSendError, type SmsProvider } from './providers';

/**
 * Outgoing texts wait in `sms_messages` (DESIGN §7 traffic spikes): saving a reply is one INSERT,
 * and a single worker sends them at the pace the provider allows. No Redis or separate queue.
 *
 *   queued ──claim──▶ sending ──ok──▶ sent
 *     ▲                  │
 *     └──── retry ◀──────┤ (temporary failure, attempts < MAX)
 *                        └──────────▶ failed
 *
 * A claimed row gets a lease (next_attempt_at = now + LEASE). If the process dies mid-send, the
 * lease runs out and another tick picks the row up again.
 */

const MAX_ATTEMPTS = 5;
const LEASE_MS = 2 * 60_000;
const BATCH = 20;

/** 30 s, 1 min, 2 min, 4 min… */
function backoffMs(attempts: number): number {
  return 30_000 * 2 ** Math.max(0, attempts - 1);
}

export type QueuedSms = {
  orgId: number;
  phone: string;
  body: string;
  provider: string;
  relatedType?: string | null;
  relatedId?: string | null;
  broadcastId?: number | null;
};

/** Adds a text to the queue (inside the caller's transaction, so it's sent only if that commits). */
export async function queueSms(db: Db | Tx, sms: QueuedSms) {
  const [row] = await db
    .insert(smsMessages)
    .values({
      orgId: sms.orgId,
      direction: 'out',
      phone: sms.phone,
      body: toGsm7(sms.body),
      provider: sms.provider,
      status: 'queued',
      relatedType: sms.relatedType ?? null,
      relatedId: sms.relatedId ?? null,
      broadcastId: sms.broadcastId ?? null,
      nextAttemptAt: new Date(),
    })
    .returning();
  return row!;
}

/**
 * Texts queued for this number in the last hour: automatic replies (`sms`) or what staff wrote
 * (`help_request`). Counted apart, so a family texting STATUS doesn't stop staff from answering.
 */
export async function repliesInLastHour(
  db: Db | Tx,
  orgId: number,
  phone: string,
  kind: 'sms' | 'help_request',
) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(smsMessages)
    .where(
      and(
        eq(smsMessages.orgId, orgId),
        eq(smsMessages.direction, 'out'),
        eq(smsMessages.phone, phone),
        eq(smsMessages.relatedType, kind),
        gte(smsMessages.createdAt, new Date(Date.now() - 3_600_000)),
      ),
    );
  return row?.count ?? 0;
}

/** How many rows one tick claims for a provider: one call's worth for bulk providers. */
function claimSize(provider: SmsProvider): number {
  return provider.sendToMany ? (provider.maxRecipients ?? 100) : BATCH;
}

type Row = typeof smsMessages.$inferSelect;
type Result = { ok: true; providerMsgId: string | null } | { ok: false; error: unknown };

async function settle(db: Db, row: Row, result: Result) {
  if (result.ok) {
    await db
      .update(smsMessages)
      .set({
        status: 'sent',
        providerMsgId: result.providerMsgId,
        sentAt: new Date(),
        error: null,
        nextAttemptAt: null,
      })
      .where(eq(smsMessages.id, row.id));
    return;
  }
  const permanent = result.error instanceof SmsSendError && result.error.permanent;
  const giveUp = permanent || row.attempts >= MAX_ATTEMPTS;
  await db
    .update(smsMessages)
    .set({
      status: giveUp ? 'failed' : 'queued',
      error: String((result.error as Error)?.message ?? result.error).slice(0, 500),
      nextAttemptAt: giveUp ? null : new Date(Date.now() + backoffMs(row.attempts)),
    })
    // Still ours: an alert withdrawn while this call was out must not be queued again.
    .where(and(eq(smsMessages.id, row.id), eq(smsMessages.status, 'sending')));
}

/** Records one result; a failure to record must not stop the other rows from being recorded. */
async function record(db: Db, row: Row, result: Result) {
  try {
    await settle(db, row, result).catch((error: unknown) => {
      if (!result.ok || result.providerMsgId === null) throw error;
      // Another row has this id already (one id for a whole call). It was sent: say so without it,
      // or the row would be sent again.
      return settle(db, row, { ok: true, providerMsgId: null });
    });
  } catch (error) {
    console.error(`SMS ${row.id}: could not record the send result`, describeError(error));
  }
}

/** Claims due rows for one provider: replies to residents first, then broadcasts. */
async function claim(db: Db, provider: SmsProvider, now: Date): Promise<Row[]> {
  const due = db
    .select({ id: smsMessages.id })
    .from(smsMessages)
    .where(
      and(
        eq(smsMessages.direction, 'out'),
        or(eq(smsMessages.status, 'queued'), eq(smsMessages.status, 'sending')),
        lte(smsMessages.nextAttemptAt, now),
        eq(smsMessages.provider, provider.name),
      ),
    )
    .orderBy(sql`${smsMessages.broadcastId} is not null`, asc(smsMessages.nextAttemptAt))
    .limit(claimSize(provider))
    // Two API instances can share the queue: each skips rows the other has locked.
    .for('update', { skipLocked: true });
  const rows = await db
    .update(smsMessages)
    .set({
      status: 'sending',
      attempts: sql`${smsMessages.attempts} + 1`,
      nextAttemptAt: new Date(now.getTime() + LEASE_MS),
    })
    .where(inArray(smsMessages.id, due))
    .returning();
  // UPDATE … RETURNING has no order: put replies to people who texted us before alerts again.
  return rows.sort(
    (a, b) =>
      Number(a.broadcastId !== null) - Number(b.broadcastId !== null) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

/**
 * Sends what is due, once. Returns how many rows it tried. The worker calls this on a timer;
 * tests call it directly.
 */
export async function drainSmsQueue(db: Db, providers: readonly SmsProvider[]): Promise<number> {
  const now = new Date();
  let tried = 0;
  // Tried as often as we allow, and no result was ever saved: stop, whatever became of it.
  await db
    .update(smsMessages)
    .set({ status: 'failed', error: 'No result after the last try', nextAttemptAt: null })
    .where(
      and(
        eq(smsMessages.status, 'sending'),
        lte(smsMessages.nextAttemptAt, now),
        gte(smsMessages.attempts, MAX_ATTEMPTS),
      ),
    );
  for (const provider of providers) {
    const rows = await claim(db, provider, now);
    tried += rows.length;
    if (rows.length === 0) continue;

    if (provider.sendToMany) {
      // A broadcast is one text to many numbers: one call per text (up to maxRecipients), not one
      // per number — Semaphore allows 120 calls a minute, so per-number calls would take hours.
      // Same text, and each number once per call: results come back per number, so the same
      // number twice (an alert sent twice) would get one message id for two rows.
      const groups: Row[][] = [];
      for (const row of rows) {
        const group = groups.find(
          (g) => g[0]!.body === row.body && !g.some((r) => r.phone === row.phone),
        );
        if (group) group.push(row);
        else groups.push([row]);
      }
      for (const group of groups) {
        const body = group[0]!.body;
        let results: Map<string, Result>;
        try {
          const sent = await provider.sendToMany(
            group.map((r) => r.phone),
            body,
          );
          results = new Map(
            group.map((r) => {
              const id = sent.get(r.phone);
              return [
                r.id,
                id === undefined
                  ? { ok: false, error: new SmsSendError('No result for this number', false) }
                  : { ok: true, providerMsgId: id },
              ];
            }),
          );
        } catch (error) {
          results = new Map(group.map((r) => [r.id, { ok: false, error }]));
        }
        for (const row of group) await record(db, row, results.get(row.id)!);
      }
      continue;
    }

    for (const row of rows) {
      try {
        const { providerMsgId } = await provider.send({
          id: row.id,
          to: row.phone,
          body: row.body,
        });
        await record(db, row, { ok: true, providerMsgId });
      } catch (error) {
        await record(db, row, { ok: false, error });
      }
    }
  }
  return tried;
}

/**
 * True while any text is waiting to be sent or retried (or is being sent right now) through these
 * providers. Texts left behind by one that was switched off must not keep the database awake.
 */
export async function hasUnsentSms(db: Db, providers: readonly string[]): Promise<boolean> {
  const rows = await db
    .select({ id: smsMessages.id })
    .from(smsMessages)
    .where(
      and(
        inArray(smsMessages.status, ['queued', 'sending']),
        inArray(smsMessages.provider, [...providers]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Runs the queue every `intervalMs` in this process. One worker per instance is enough: a
 * gateway phone sends a few texts a second at most, and a bulk provider takes hundreds per call.
 *
 * It only reads the database while there may be work: while `isBusy()` says the API is in use
 * (every text is queued by a request: a gateway webhook, a staff action), and afterwards until
 * nothing is left to send or retry. An idle server then makes no queries at all, so a managed
 * database can scale to zero (Neon's free plan sleeps after 5 idle minutes and counts every
 * minute awake). Anything that queues texts outside a request calls `wake()` after it commits.
 */
export function startSmsWorker(
  db: Db,
  providers: readonly SmsProvider[],
  options: {
    intervalMs?: number;
    log?: (message: string) => void;
    isBusy?: () => boolean;
  } = {},
) {
  const log = options.log ?? console.error;
  const isBusy = options.isBusy ?? (() => true);
  const names = providers.map((p) => p.name);
  let running = false;
  // Texts may be left from before a restart: look once at startup.
  let maybeUnsent = true;
  let wakes = 0;
  const tick = async () => {
    if (running) return;
    const busy = isBusy();
    if (!busy && !maybeUnsent) return;
    running = true;
    const wakesBefore = wakes;
    try {
      // Keep going while there is work, so a burst isn't paced at one batch per tick.
      while ((await drainSmsQueue(db, providers)) > 0) {
        /* next batch */
      }
      // While busy, new texts can arrive at any moment; once idle, stop when nothing is waiting
      // (a retry scheduled for later keeps the worker going until it is sent or gives up).
      const unsent = busy || (await hasUnsentSms(db, names));
      // A wake() during this run may be for texts committed after the check above.
      maybeUnsent = unsent || wakes !== wakesBefore;
    } catch (error) {
      log(`SMS queue: ${describeError(error)}`);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), options.intervalMs ?? 2000);
  timer.unref();
  void tick();
  return {
    stop: () => clearInterval(timer),
    /** New texts were queued outside a request: send them even if the API is idle. */
    wake: () => {
      wakes += 1;
      maybeUnsent = true;
      void tick();
    },
  };
}

/** Delivery reports from the gateway: a reply we thought was sent may still fail at the network. */
export async function recordDeliveryReport(
  db: Db,
  report: { provider: string; providerMsgId: string; failed: boolean; reason?: string },
) {
  if (!report.failed) return; // sent/delivered: nothing to change, the row is already `sent`
  await db
    .update(smsMessages)
    .set({ status: 'failed', error: (report.reason ?? 'Not delivered').slice(0, 500) })
    .where(
      and(
        eq(smsMessages.provider, report.provider),
        eq(smsMessages.providerMsgId, report.providerMsgId),
        eq(smsMessages.direction, 'out'),
      ),
    );
}
