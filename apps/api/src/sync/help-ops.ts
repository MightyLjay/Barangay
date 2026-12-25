import { and, eq } from 'drizzle-orm';
import {
  HelpRequestCancelSchema,
  HelpRequestInputSchema,
  OPEN_HELP_STATUSES,
  canTransition,
  type HelpRequestStatus,
} from '@barangay/shared';
import { sha256 } from '../auth/crypto';
import { barangays, helpRequestEvents, helpRequests, incidents, residents } from '../db/schema';
import { findPossibleDuplicate, releaseDuplicates, tellMainRequest } from '../help/duplicates';
import { findDevice } from './device';
import { clampToNow, parseOp, rejected, type OpContext, type OpHandler } from './types';

/**
 * Request Help must work without registering. If the phone is unknown, its first help request
 * registers it quietly — no name, no consent record — just so it can follow its request's status.
 * Returns null if the device token belongs to someone else.
 */
async function ensureDeviceResident(oc: OpContext, barangayId: number) {
  if (oc.resident) return oc.resident;
  if (!oc.deviceClaim) return null;
  const { db, defaultOrgId } = oc.ctx;
  await db
    .insert(residents)
    .values({
      id: oc.deviceClaim.id,
      orgId: defaultOrgId,
      barangayId,
      deviceTokenHash: sha256(oc.deviceClaim.secret),
    })
    .onConflictDoNothing({ target: residents.id });
  // Read it back: an overlapping push may have registered this phone first, or it isn't theirs.
  const device = await findDevice(db, oc.deviceClaim);
  if (device === 'other') return null;
  oc.resident = device;
  return device;
}

export const helpRequestCreate: OpHandler = async (data, oc) => {
  const parsed = parseOp(HelpRequestInputSchema, data);
  if (!parsed.ok) return parsed.outcome;
  const input = parsed.value;
  const { db } = oc.ctx;

  // An overlapping push may have registered this phone since the header was checked.
  if (!oc.resident && oc.deviceClaim) {
    const device = await findDevice(db, oc.deviceClaim);
    if (device === 'other') return rejected('device_mismatch');
    oc.resident = device;
  }

  // Idempotency first: a retry of something we already saved is a success, whatever else changed.
  const [already] = await db
    .select({ refCode: helpRequests.refCode, residentId: helpRequests.residentId })
    .from(helpRequests)
    .where(eq(helpRequests.id, input.id));
  if (already) {
    return already.residentId === oc.resident?.id
      ? { status: 'duplicate', ref: already.refCode }
      : rejected('id_conflict');
  }

  const orgId = oc.resident?.orgId ?? oc.ctx.defaultOrgId;
  const [barangay] = await db
    .select({ id: barangays.id })
    .from(barangays)
    .where(and(eq(barangays.id, input.barangayId), eq(barangays.orgId, orgId)));
  if (!barangay) return rejected('unknown_barangay');

  const phoneId = oc.resident?.id ?? oc.deviceClaim?.id;
  if (phoneId && (await oc.limits.mustWait(oc.req, { id: phoneId, known: oc.resident }))) {
    return { status: 'later' };
  }

  const resident = await ensureDeviceResident(oc, input.barangayId);
  if (!resident) return rejected('device_mismatch');

  const [incident] = await db
    .select({ id: incidents.id })
    .from(incidents)
    .where(and(eq(incidents.orgId, resident.orgId), eq(incidents.status, 'active')));

  const possibleDuplicateOf = await findPossibleDuplicate(db, {
    id: input.id,
    orgId: resident.orgId,
    residentId: resident.id,
    reporterPhone: input.reporterPhone,
    type: input.type,
    lat: input.lat,
    lng: input.lng,
  });

  const clientCreatedAt = clampToNow(input.at);
  const refCode = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(helpRequests)
      .values({
        id: input.id,
        orgId: resident.orgId,
        incidentId: incident?.id ?? null,
        residentId: resident.id,
        reporterName: input.reporterName,
        reporterPhone: input.reporterPhone,
        type: input.type,
        peopleCount: input.peopleCount,
        barangayId: input.barangayId,
        landmark: input.landmark,
        lat: input.lat,
        lng: input.lng,
        accuracyM: input.accuracyM,
        notes: input.notes,
        possibleDuplicateOf,
        source: 'app',
        // Came from a phone with its own device token; unknown SMS senders are unverified.
        verified: true,
        clientCreatedAt,
      })
      // Two tabs flushing the same outbox at once: the second insert is a no-op.
      .onConflictDoNothing({ target: helpRequests.id })
      .returning({ refCode: helpRequests.refCode });
    if (!row) return null;
    await tx.insert(helpRequestEvents).values({
      id: crypto.randomUUID(),
      helpRequestId: input.id,
      actorResidentId: resident.id,
      kind: 'created',
      toStatus: 'new',
      clientCreatedAt,
    });
    return row.refCode;
  });
  if (refCode === null) {
    const [saved] = await db
      .select({ refCode: helpRequests.refCode, residentId: helpRequests.residentId })
      .from(helpRequests)
      .where(eq(helpRequests.id, input.id));
    return saved?.residentId === resident.id
      ? { status: 'duplicate', ref: saved.refCode }
      : rejected('id_conflict');
  }

  oc.ctx.push?.requestCreated(input.id);
  return { status: 'applied', ref: refCode };
};

export const helpRequestCancel: OpHandler = async (data, oc) => {
  if (!oc.resident) return rejected('not_registered');
  const parsed = parseOp(HelpRequestCancelSchema, data);
  if (!parsed.ok) return parsed.outcome;
  const input = parsed.value;
  const { db } = oc.ctx;
  const residentId = oc.resident.id;

  // A retry of a cancellation we already handled gets the same answer as the first time.
  const [event] = await db
    .select({ kind: helpRequestEvents.kind })
    .from(helpRequestEvents)
    .where(eq(helpRequestEvents.id, input.eventId));
  if (event) return event.kind === 'status' ? { status: 'duplicate' } : rejected('cannot_cancel');

  const [request] = await db
    .select()
    .from(helpRequests)
    .where(eq(helpRequests.id, input.helpRequestId));
  // Not a texted one, even from the number in this phone's profile: nobody checked that the number
  // is theirs, so it can't cancel what its real owner asked for. A text (CANCEL) can.
  if (!request || request.residentId !== residentId || request.source !== 'app') {
    return rejected('not_found');
  }
  if (request.status === 'cancelled') return { status: 'duplicate', ref: request.refCode };

  const now = new Date();
  const at = clampToNow(input.at);
  if (canTransition(request.status, 'cancelled', 'resident')) {
    const cancelled = await db.transaction(async (tx) => {
      // The status check is repeated in the UPDATE so a responder's change in between wins.
      const updated = await tx
        .update(helpRequests)
        .set({ status: 'cancelled', resolvedAt: now, updatedAt: now })
        .where(and(eq(helpRequests.id, request.id), eq(helpRequests.status, request.status)))
        .returning({ id: helpRequests.id });
      if (updated.length === 0) return false;
      await tx.insert(helpRequestEvents).values({
        id: input.eventId,
        helpRequestId: request.id,
        actorResidentId: residentId,
        kind: 'status',
        fromStatus: request.status,
        toStatus: 'cancelled',
        clientCreatedAt: at,
      });
      await releaseDuplicates(tx, request.id, now);
      await tellMainRequest(tx, request, { note: null, at }, now);
      return true;
    });
    if (cancelled) return { status: 'applied', ref: request.refCode };
  }

  // Too late: someone is on the way (DESIGN §7). The request stays open, but the responder is
  // told the family asked to cancel — it shows on the request's timeline and moves it up the list.
  const [current] = await db
    .select({ status: helpRequests.status })
    .from(helpRequests)
    .where(eq(helpRequests.id, request.id));
  if (current?.status === 'cancelled') return { status: 'duplicate', ref: request.refCode };
  if (current && isOpenStatus(current.status)) {
    await db.transaction(async (tx) => {
      await tx.insert(helpRequestEvents).values({
        id: input.eventId,
        helpRequestId: request.id,
        actorResidentId: residentId,
        kind: 'cancel_requested',
        fromStatus: current.status,
        clientCreatedAt: at,
      });
      await tx.update(helpRequests).set({ updatedAt: now }).where(eq(helpRequests.id, request.id));
      // A merged report is hidden from responders: the main request is where they will see it.
      await tellMainRequest(tx, request, { note: null, at }, now);
    });
  }
  return rejected('cannot_cancel');
};

function isOpenStatus(status: HelpRequestStatus): boolean {
  return (OPEN_HELP_STATUSES as readonly string[]).includes(status);
}
