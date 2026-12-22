import { and, desc, eq, inArray } from 'drizzle-orm';
import { OPEN_HELP_STATUSES, canTransition, type HelpRequestStatus } from '@barangay/shared';
import { helpRequestEvents, helpRequests } from '../../db/schema';
import { releaseDuplicates, tellMainRequest } from '../../help/duplicates';
import { replies } from '../replies';
import { MAX_NOTE, type Outcome, type Scope, fromThisNumber, mainNote } from './scope';

/** A request merged into another answers with the one responders are working on. */
export async function followMerge(s: Scope, request: typeof helpRequests.$inferSelect) {
  if (!request.duplicateOf) return request;
  const [main] = await s.tx
    .select()
    .from(helpRequests)
    .where(eq(helpRequests.id, request.duplicateOf));
  return main ?? request;
}

/**
 * This number's request (by ref, or the latest, open ones first). `follow`: answer with the request it was merged
 * into, which is the one responders work on — right for STATUS, wrong for CANCEL, which must only
 * ever touch this number's own report (DESIGN §6).
 */
async function findRequest(s: Scope, ref: number | null, openOnly = false, follow = true) {
  const [row] = await s.tx
    .select()
    .from(helpRequests)
    .where(
      and(
        fromThisNumber(s),
        ref === null ? undefined : eq(helpRequests.refCode, ref),
        openOnly ? inArray(helpRequests.status, [...OPEN_HELP_STATUSES]) : undefined,
      ),
    )
    // Without a number: open before closed, then what this phone texted itself before what an app
    // user with the same number in their profile sent (it may be mistyped: not ours to cancel).
    .orderBy(
      desc(inArray(helpRequests.status, [...OPEN_HELP_STATUSES])),
      desc(eq(helpRequests.source, 'sms')),
      desc(helpRequests.receivedAt),
    )
    .limit(1);
  if (!row) return null;
  return follow ? followMerge(s, row) : row;
}

/**
 * A text without a command. It waits for a person, but if this number has an open request it is
 * probably about that one ("sa likod po ng simbahan"): responders see it there too.
 */
export async function unreadable(s: Scope): Promise<Outcome> {
  const request = await findRequest(s, null, true);
  if (request && isOpen(request.status)) {
    const now = new Date();
    await s.tx.insert(helpRequestEvents).values({
      id: crypto.randomUUID(),
      helpRequestId: request.id,
      kind: 'note',
      note: `SMS: ${s.body}`.slice(0, MAX_NOTE),
      clientCreatedAt: s.at,
    });
    await s.tx.update(helpRequests).set({ updatedAt: now }).where(eq(helpRequests.id, request.id));
    return {
      reply: replies.unreadable(s.lang),
      related: { type: 'help_request', id: request.id },
    };
  }
  return { reply: replies.unreadable(s.lang) };
}

export async function status(s: Scope, ref: number | null): Promise<Outcome> {
  const request = await findRequest(s, ref);
  if (!request) {
    return {
      reply: ref === null ? replies.statusNone(s.lang) : replies.statusNotFound(s.lang, ref),
    };
  }
  return {
    reply: replies.status(s.lang, {
      ref: request.refCode,
      status: request.status,
      at: request.updatedAt,
    }),
    related: { type: 'help_request', id: request.id },
  };
}

export function isOpen(status: HelpRequestStatus) {
  return (OPEN_HELP_STATUSES as readonly string[]).includes(status);
}

export async function cancel(s: Scope, ref: number | null): Promise<Outcome> {
  // Without a number, cancel the latest open one — never an old, closed one.
  const request = await findRequest(s, ref, ref === null, false);
  if (!request) {
    return {
      reply: ref === null ? replies.statusNone(s.lang) : replies.statusNotFound(s.lang, ref),
    };
  }
  const related = { type: 'help_request' as const, id: request.id };
  if (!isOpen(request.status)) {
    return {
      reply: replies.alreadyClosed(s.lang, { ref: request.refCode, status: request.status }),
      related,
    };
  }
  const now = new Date();
  if (canTransition(request.status, 'cancelled', 'resident')) {
    // The status is checked again in the UPDATE, so a responder's change in between wins.
    const updated = await s.tx
      .update(helpRequests)
      .set({ status: 'cancelled', resolvedAt: now, updatedAt: now })
      .where(and(eq(helpRequests.id, request.id), eq(helpRequests.status, request.status)))
      .returning({ id: helpRequests.id });
    if (updated.length > 0) {
      await s.tx.insert(helpRequestEvents).values({
        id: crypto.randomUUID(),
        helpRequestId: request.id,
        actorResidentId: request.residentId,
        kind: 'status',
        fromStatus: request.status,
        toStatus: 'cancelled',
        note: `SMS: ${s.body}`.slice(0, MAX_NOTE),
        clientCreatedAt: s.at,
      });
      await releaseDuplicates(s.tx, request.id, now);
      await tellMainRequest(s.tx, request, { note: mainNote(s, request), at: s.at }, now);
      return { reply: replies.cancelled(s.lang, request.refCode), related };
    }
  }
  // Someone is already on the way: keep the request open, tell responders (DESIGN §7).
  await s.tx.insert(helpRequestEvents).values({
    id: crypto.randomUUID(),
    helpRequestId: request.id,
    actorResidentId: request.residentId,
    kind: 'cancel_requested',
    fromStatus: request.status,
    note: `SMS: ${s.body}`.slice(0, MAX_NOTE),
    clientCreatedAt: s.at,
  });
  await s.tx.update(helpRequests).set({ updatedAt: now }).where(eq(helpRequests.id, request.id));
  // A merged report is hidden from responders: the main request is where they will see it.
  await tellMainRequest(s.tx, request, { note: mainNote(s, request), at: s.at }, now);
  return {
    reply: replies.cancelTooLate(s.lang, { ref: request.refCode, status: request.status }),
    related,
  };
}
