import { and, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { SMS_LOG_PAGE_SIZE, parseSms, type SmsMessage } from '@barangay/shared';
import type { Db, Tx } from '../db/client';
import { helpRequests, smsMessages, users } from '../db/schema';
import { isUuid } from '../http';

/** The staff side of SMS: the inbox of unreadable texts and the full log. */

const INBOX_LIMIT = 200;

type Row = {
  row: typeof smsMessages.$inferSelect;
  handledByName: string | null;
  helpRequestRef: number | null;
};

function asksForHelp(body: string): boolean {
  const parsed = parseSms(body, []);
  // A HELP waits in the inbox too when it came from a number abroad (sms/inbound.ts).
  return parsed.command === null ? parsed.mentionsHelp : parsed.command === 'HELP';
}

function toSmsMessage({ row, handledByName, helpRequestRef }: Row): SmsMessage {
  const isRequest = row.relatedType === 'help_request';
  return {
    id: row.id,
    direction: row.direction,
    phone: row.phone,
    body: row.body,
    status: row.status,
    parsedCommand: row.parsedCommand,
    parseStatus: row.parseStatus,
    mentionsHelp: row.direction === 'in' && row.parseStatus === 'failed' && asksForHelp(row.body),
    handledAt: row.handledAt?.toISOString() ?? null,
    handledByName,
    helpRequestId: isRequest ? row.relatedId : null,
    helpRequestRef: isRequest ? helpRequestRef : null,
    attempts: row.attempts,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
  };
}

async function select(db: Db | Tx, where: SQL | undefined, limit: number) {
  const rows = await db
    .select({ row: smsMessages, handledByName: users.name })
    .from(smsMessages)
    .leftJoin(users, eq(users.id, smsMessages.handledBy))
    .where(where)
    .orderBy(desc(smsMessages.createdAt), desc(smsMessages.id))
    .limit(limit);
  // The request numbers in a second query, for these rows only: joined above, the database would
  // look one up for every text ever stored before cutting the list to one page.
  const requestIds = rows
    .filter(({ row }) => row.relatedType === 'help_request' && isUuid(row.relatedId))
    .map(({ row }) => row.relatedId!);
  const refs = new Map<string | null, number>();
  if (requestIds.length > 0) {
    const requests = await db
      .select({ id: helpRequests.id, refCode: helpRequests.refCode })
      .from(helpRequests)
      .where(inArray(helpRequests.id, [...new Set(requestIds)]));
    for (const request of requests) refs.set(request.id, request.refCode);
  }
  return rows.map(({ row, handledByName }) =>
    toSmsMessage({ row, handledByName, helpRequestRef: refs.get(row.relatedId) ?? null }),
  );
}

const waiting = (orgId: number) =>
  and(
    eq(smsMessages.orgId, orgId),
    eq(smsMessages.direction, 'in'),
    eq(smsMessages.parseStatus, 'failed'),
    isNull(smsMessages.handledAt),
  );

/**
 * Texts no command could be read from, waiting for a person. Calls for help come first, the one
 * waiting longest on top; then the rest, newest first. They are chosen before the list is cut to
 * size, so chatter can never push a call for help out of sight.
 */
export async function smsInbox(db: Db, orgId: number): Promise<SmsMessage[]> {
  const all = await db
    .select({ id: smsMessages.id, body: smsMessages.body })
    .from(smsMessages)
    .where(waiting(orgId))
    .orderBy(desc(smsMessages.createdAt), desc(smsMessages.id));
  const calls = all.filter((m) => asksForHelp(m.body)).reverse();
  const isCall = new Set(calls.map((m) => m.id));
  const ids = [...calls, ...all.filter((m) => !isCall.has(m.id))]
    .slice(0, INBOX_LIMIT)
    .map((m) => m.id);
  if (ids.length === 0) return [];
  const items = await select(db, inArray(smsMessages.id, ids), INBOX_LIMIT);
  const place = new Map(ids.map((id, i) => [id, i]));
  return items.sort((a, b) => place.get(a.id)! - place.get(b.id)!);
}

export async function countTextsWaiting(db: Db, orgId: number): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(smsMessages)
    .where(waiting(orgId));
  return row?.count ?? 0;
}

export async function smsLog(
  db: Db,
  orgId: number,
  query: { before?: string; phone?: string },
): Promise<SmsMessage[]> {
  return select(
    db,
    and(
      eq(smsMessages.orgId, orgId),
      // Keyset on (created_at, id): every text of one alert shares created_at (one transaction),
      // and the database keeps microseconds a JavaScript date would lose.
      query.before
        ? sql`(${smsMessages.createdAt}, ${smsMessages.id}) < (
            select page_end.created_at, page_end.id from ${smsMessages} page_end
            where page_end.id = ${query.before}
          )`
        : undefined,
      query.phone ? eq(smsMessages.phone, query.phone) : undefined,
    ),
    SMS_LOG_PAGE_SIZE,
  );
}

export async function smsById(db: Db | Tx, orgId: number, id: string): Promise<SmsMessage | null> {
  const [item] = await select(db, and(eq(smsMessages.orgId, orgId), eq(smsMessages.id, id)), 1);
  return item ?? null;
}

/**
 * The conversation behind a help request, oldest first: texts linked to it (the ones it came
 * from, and staff replies), plus the system's replies to those texts.
 */
export async function requestThread(
  db: Db,
  orgId: number,
  helpRequestId: string,
): Promise<SmsMessage[]> {
  const linked = and(
    eq(smsMessages.relatedType, 'help_request'),
    eq(smsMessages.relatedId, helpRequestId),
  );
  const items = await select(
    db,
    and(
      eq(smsMessages.orgId, orgId),
      or(
        linked,
        and(
          eq(smsMessages.relatedType, 'sms'),
          inArray(
            smsMessages.relatedId,
            db
              .select({ id: sql<string>`${smsMessages.id}::text` })
              .from(smsMessages)
              .where(and(eq(smsMessages.orgId, orgId), linked)),
          ),
        ),
      ),
    ),
    THREAD_LIMIT,
  );
  // Oldest first. A reply is saved in the same transaction as the text it answers (same
  // created_at), so on a tie the incoming text comes first.
  return items.sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) ||
      Number(a.direction === 'out') - Number(b.direction === 'out'),
  );
}

const THREAD_LIMIT = 50;

/** Replies queued for an incoming text (for the development simulator). */
export async function repliesTo(db: Db, orgId: number, inboundId: string): Promise<SmsMessage[]> {
  const items = await select(
    db,
    and(
      eq(smsMessages.orgId, orgId),
      eq(smsMessages.relatedType, 'sms'),
      eq(smsMessages.relatedId, inboundId),
    ),
    10,
  );
  return items.reverse();
}
