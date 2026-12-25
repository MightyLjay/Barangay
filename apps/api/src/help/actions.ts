import { and, asc, eq, lte, or, sql } from 'drizzle-orm';
import {
  canTransition,
  type HelpRequestInput,
  type HelpRequestStatus,
  type StaffEventInput,
} from '@barangay/shared';
import type { AppContext } from '../context';
import type { Db, Tx } from '../db/client';
import { barangays, helpRequestEvents, helpRequests, incidents } from '../db/schema';
import { barangayScope, type StaffPrincipal } from '../auth/middleware';
import { clampToNow, rejected, type OpOutcome } from '../sync/types';
import { findPossibleDuplicate } from './duplicates';
import { type HelpRow, hasNoBarangays, loadInScope } from './scope';

/** The timestamps and assignment a status change implies. */
export function statusChanges(current: HelpRow, to: HelpRequestStatus, staffId: string, now: Date) {
  return {
    status: to,
    updatedAt: now,
    // Reaching "on the way" or "resolved" implies someone saw it.
    acknowledgedAt: to !== 'cancelled' ? (current.acknowledgedAt ?? now) : current.acknowledgedAt,
    resolvedAt: to === 'resolved' || to === 'cancelled' ? now : current.resolvedAt,
    // Acknowledging claims an unassigned request; whoever goes out is the one assigned.
    assignedTo:
      to === 'en_route'
        ? staffId
        : to === 'acknowledged'
          ? (current.assignedTo ?? staffId)
          : current.assignedTo,
  };
}

/**
 * A text that names no place is on every responder's phone. One of them may press "On the way"
 * without signal, and by the time that arrives the family has texted a place in another area.
 * Somebody is on the road, so it counts: this finds the request if the sender wrote again after
 * the button was pressed.
 */
async function seenBeforePlaced(
  db: Db,
  staff: StaffPrincipal,
  id: string,
  at: Date,
): Promise<HelpRow | null> {
  if (hasNoBarangays(staff)) return null;
  const [row] = await db
    .select()
    .from(helpRequests)
    .where(
      and(
        eq(helpRequests.id, id),
        eq(helpRequests.orgId, staff.orgId),
        eq(helpRequests.source, 'sms'),
        lte(helpRequests.receivedAt, at),
        sql`exists (select 1 from ${helpRequestEvents} where ${helpRequestEvents.helpRequestId} = ${helpRequests.id} and ${helpRequestEvents.kind} = 'note' and ${helpRequestEvents.actorUserId} is null and ${helpRequestEvents.receivedAt} > ${at.toISOString()}::timestamptz)`,
      ),
    );
  return row ?? null;
}

/**
 * Locks a request before a change and returns it as it is now, which may be merged since it was
 * read. Its main request is locked first: a change to that one reaches its merged reports in the
 * same order, so two changes at once wait for each other instead of blocking each other.
 */
async function lockForChange(tx: Tx, id: string): Promise<HelpRow> {
  const rows = await tx
    .select()
    .from(helpRequests)
    .where(
      or(
        eq(helpRequests.id, id),
        sql`${helpRequests.id} = (select r.duplicate_of from help_requests r where r.id = ${id})`,
      ),
    )
    .orderBy(sql`${helpRequests.duplicateOf} is not null`, asc(helpRequests.id))
    .for('update');
  return rows.find((row) => row.id === id)!;
}

/**
 * A responder's status change or note. Status only moves forward (DESIGN §7): if two responders
 * update the same request offline, the furthest-along status wins whatever order they arrive in.
 * A change that lost is still kept on the timeline (`status_superseded`) and answered as
 * `duplicate`, so the responder's phone treats it as done and shows the real status on refresh.
 */
export async function applyStaffEvent(
  ctx: AppContext,
  staff: StaffPrincipal,
  input: StaffEventInput,
): Promise<OpOutcome> {
  const { db } = ctx;
  const [existing] = await db
    .select({ id: helpRequestEvents.id })
    .from(helpRequestEvents)
    .where(eq(helpRequestEvents.id, input.eventId));
  if (existing) return { status: 'duplicate' };

  const at = clampToNow(input.at);
  const load = async () =>
    (await loadInScope(db, staff, input.helpRequestId)) ??
    (await seenBeforePlaced(db, staff, input.helpRequestId, at));
  let request = await load();
  if (!request) return rejected('not_found');
  const note = input.note?.trim() || null;

  if (input.kind === 'note') {
    const saved = await db.transaction(async (tx) => {
      const report = await lockForChange(tx, request!.id);
      const [row] = await tx
        .insert(helpRequestEvents)
        .values({
          id: input.eventId,
          helpRequestId: request!.id,
          actorUserId: staff.id,
          kind: 'note',
          note,
          clientCreatedAt: at,
        })
        // The same note sent twice at once: the second one changes nothing.
        .onConflictDoNothing({ target: helpRequestEvents.id })
        .returning({ id: helpRequestEvents.id });
      if (!row) return false;
      await tx
        .update(helpRequests)
        .set({ updatedAt: new Date() })
        .where(eq(helpRequests.id, request!.id));
      await noteOnMainRequest(tx, report, staff.id, { status: null, note, at });
      return true;
    });
    return { status: saved ? 'applied' : 'duplicate', ref: request.refCode };
  }

  const to = input.toStatus!;
  if (to === 'cancelled' && !note) return rejected('reason_required');

  // Only if nobody changed the status since it was read; look again if so.
  for (let attempt = 0; attempt < 3; attempt++) {
    const current: HelpRow = request!;
    if (!canTransition(current.status, to, 'staff')) {
      await db
        .insert(helpRequestEvents)
        .values({
          id: input.eventId,
          helpRequestId: current.id,
          actorUserId: staff.id,
          kind: 'status_superseded',
          fromStatus: current.status,
          toStatus: to,
          note,
          clientCreatedAt: at,
        })
        // It lost to its own copy, sent twice at once: the first one is already on the timeline.
        .onConflictDoNothing({ target: helpRequestEvents.id });
      return { status: 'duplicate', ref: current.refCode, reason: 'superseded' };
    }

    const now = new Date();
    const applied = await db.transaction(async (tx) => {
      const locked = await lockForChange(tx, current.id);
      if (locked.status !== current.status) return false;
      await tx
        .update(helpRequests)
        .set(statusChanges(locked, to, staff.id, now))
        .where(eq(helpRequests.id, current.id));
      await tx.insert(helpRequestEvents).values({
        id: input.eventId,
        helpRequestId: current.id,
        actorUserId: staff.id,
        kind: 'status',
        fromStatus: current.status,
        toStatus: to,
        note,
        clientCreatedAt: at,
      });
      await propagateToDuplicates(tx, current.id, to, staff.id, now);
      await noteOnMainRequest(tx, locked, staff.id, { status: to, note, at });
      return true;
    });
    if (applied) return { status: 'applied', ref: current.refCode };
    request = await load();
    if (!request) return rejected('not_found');
  }
  return rejected('conflict');
}

const STATUS_WORDS: Record<HelpRequestStatus, string> = {
  new: 'waiting',
  acknowledged: 'seen',
  en_route: 'on the way',
  resolved: 'resolved',
  cancelled: 'closed without help',
};

/**
 * A responder without signal may still be working on a report that was merged meanwhile. Everyone
 * else sees only the main request, so what they did is noted there: nobody sends a second team.
 */
async function noteOnMainRequest(
  tx: Tx,
  report: HelpRow,
  staffId: string,
  did: { status: HelpRequestStatus | null; note: string | null; at: Date },
) {
  if (!report.duplicateOf) return;
  const text = [did.status && STATUS_WORDS[did.status], did.note].filter(Boolean).join(' · ');
  await tx.insert(helpRequestEvents).values({
    id: crypto.randomUUID(),
    helpRequestId: report.duplicateOf,
    actorUserId: staffId,
    kind: 'note',
    note: `#${report.refCode}: ${text}`,
    clientCreatedAt: did.at,
  });
  await tx
    .update(helpRequests)
    .set({ updatedAt: new Date() })
    .where(eq(helpRequests.id, report.duplicateOf));
}

/** Requests merged into this one follow its status, so their senders see the same progress. */
export async function propagateToDuplicates(
  tx: Tx,
  primaryId: string,
  to: HelpRequestStatus,
  staffId: string,
  now: Date,
) {
  const duplicates = await tx
    .select()
    .from(helpRequests)
    .where(eq(helpRequests.duplicateOf, primaryId));
  for (const duplicate of duplicates) {
    if (!canTransition(duplicate.status, to, 'staff')) continue;
    await tx
      .update(helpRequests)
      .set(statusChanges(duplicate, to, staffId, now))
      .where(eq(helpRequests.id, duplicate.id));
  }
}

/**
 * A request a responder took by radio, phone call or in person (`source = staff`). Works offline
 * through the outbox like everything else. Responders may log requests only in their barangays.
 */
export async function logHelpRequest(
  ctx: AppContext,
  staff: StaffPrincipal,
  input: HelpRequestInput & { id: string; barangayId: number },
): Promise<OpOutcome> {
  const { db } = ctx;
  const [already] = await db
    .select({ refCode: helpRequests.refCode, createdBy: helpRequests.createdByUserId })
    .from(helpRequests)
    .where(eq(helpRequests.id, input.id));
  if (already) {
    return already.createdBy === staff.id
      ? { status: 'duplicate', ref: already.refCode }
      : rejected('id_conflict');
  }

  const [barangay] = await db
    .select({ id: barangays.id })
    .from(barangays)
    .where(and(eq(barangays.id, input.barangayId), eq(barangays.orgId, staff.orgId)));
  if (!barangay) return rejected('unknown_barangay');
  const scope = barangayScope(staff);
  if (scope !== null && !scope.includes(input.barangayId)) return rejected('out_of_scope');

  const [incident] = await db
    .select({ id: incidents.id })
    .from(incidents)
    .where(and(eq(incidents.orgId, staff.orgId), eq(incidents.status, 'active')));
  const lat = input.lat ?? null;
  const lng = input.lng ?? null;
  const reporterPhone = input.reporterPhone ?? null;
  const possibleDuplicateOf = await findPossibleDuplicate(db, {
    id: input.id,
    orgId: staff.orgId,
    residentId: null,
    reporterPhone,
    type: input.type,
    lat,
    lng,
  });
  const clientCreatedAt = clampToNow(input.at);

  const refCode = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(helpRequests)
      .values({
        id: input.id,
        orgId: staff.orgId,
        incidentId: incident?.id ?? null,
        residentId: null,
        reporterName: input.reporterName ?? null,
        reporterPhone,
        type: input.type,
        peopleCount: input.peopleCount,
        barangayId: input.barangayId,
        landmark: input.landmark ?? null,
        lat,
        lng,
        accuracyM: input.accuracyM ?? null,
        notes: input.notes ?? null,
        possibleDuplicateOf,
        source: 'staff',
        verified: true,
        createdByUserId: staff.id,
        clientCreatedAt,
      })
      .onConflictDoNothing({ target: helpRequests.id })
      .returning({ refCode: helpRequests.refCode });
    if (!row) return null;
    await tx.insert(helpRequestEvents).values({
      id: crypto.randomUUID(),
      helpRequestId: input.id,
      actorUserId: staff.id,
      kind: 'created',
      toStatus: 'new',
      clientCreatedAt,
    });
    return row.refCode;
  });
  if (refCode === null) return { status: 'duplicate' };
  ctx.push?.requestCreated(input.id);
  return { status: 'applied', ref: refCode };
}
