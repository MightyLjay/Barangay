import { and, eq, inArray, isNotNull, ne, notInArray } from 'drizzle-orm';
import { CheckInInputSchema, ResidentProfileSchema } from '@barangay/shared';
import { sha256 } from '../auth/crypto';
import {
  barangays,
  checkIns,
  facilities,
  householdMembers,
  incidents,
  residents,
} from '../db/schema';
import { findDevice } from './device';
import { clampToNow, parseOp, rejected, type OpHandler } from './types';

/**
 * Registers the phone (first time) or replaces the profile and household (later).
 * The first time, the device token in the header must carry the same id; we store only the
 * SHA-256 of its secret.
 */
export const residentUpsert: OpHandler = async (data, oc) => {
  const parsed = parseOp(ResidentProfileSchema, data);
  if (!parsed.ok) return parsed.outcome;
  const profile = parsed.value;
  const { db } = oc.ctx;

  if (!oc.resident) {
    if (!oc.deviceClaim || oc.deviceClaim.id !== profile.id) return rejected('unknown_device');
    const device = await findDevice(db, oc.deviceClaim);
    // The id is taken but the secret didn't match: someone else's phone, or a reinstall.
    if (device === 'other') return rejected('device_mismatch');
    oc.resident = device;
  }
  if (oc.resident && oc.resident.id !== profile.id) return rejected('wrong_device');
  const isKnown = oc.resident !== null;

  const orgId = oc.resident?.orgId ?? oc.ctx.defaultOrgId;
  const [barangay] = await db
    .select({ id: barangays.id })
    .from(barangays)
    .where(and(eq(barangays.id, profile.barangayId), eq(barangays.orgId, orgId)));
  if (!barangay) return rejected('unknown_barangay');

  // A household member id must not belong to someone else's household.
  const memberIds = profile.household.map((m) => m.id);
  if (memberIds.length > 0) {
    const [taken] = await db
      .select({ id: householdMembers.id })
      .from(householdMembers)
      .where(
        and(inArray(householdMembers.id, memberIds), ne(householdMembers.residentId, profile.id)),
      )
      .limit(1);
    if (taken) return rejected('invalid');
  }

  const fields = {
    barangayId: profile.barangayId,
    displayName: profile.displayName,
    phone: profile.phone,
    language: profile.language,
    consentVersion: profile.consentVersion,
    consentAt: clampToNow(profile.consentAt),
    smsAlerts: profile.smsAlerts && profile.phone !== null,
    updatedAt: new Date(),
  };

  const saved = await db.transaction(async (tx) => {
    // Nothing to insert when an overlapping push registered this phone a moment ago: then this
    // one is an update like any other.
    const inserted = isKnown
      ? []
      : await tx
          .insert(residents)
          .values({
            id: profile.id,
            orgId,
            deviceTokenHash: sha256(oc.deviceClaim!.secret),
            ...fields,
          })
          .onConflictDoNothing({ target: residents.id })
          .returning({ id: residents.id });
    if (inserted.length === 0) {
      let smsOptOut: boolean | undefined;
      // STOP was texted from the old number and stays with it: it may become someone else's. The
      // new number never asked to stop.
      const [before] = await tx
        .select({ phone: residents.phone, smsOptOut: residents.smsOptOut })
        .from(residents)
        .where(eq(residents.id, profile.id));
      if (before?.smsOptOut && before.phone && before.phone !== profile.phone) {
        await tx
          .insert(residents)
          .values({ id: crypto.randomUUID(), orgId, phone: before.phone, smsOptOut: true });
        smsOptOut = false;
      }
      // An erased record has no device token any more. "Remove my information" may have run
      // while this push was on its way: it must not bring the name, phone and household back.
      const updated = await tx
        .update(residents)
        .set({ ...fields, smsOptOut })
        .where(and(eq(residents.id, profile.id), isNotNull(residents.deviceTokenHash)))
        .returning({ id: residents.id });
      if (updated.length === 0) return false;
    }

    // Full replace, keeping ids, so past check-ins still point at the right person.
    const removed = and(
      eq(householdMembers.residentId, profile.id),
      memberIds.length > 0 ? notInArray(householdMembers.id, memberIds) : undefined,
    );
    const checkedIn = tx
      .select({ id: checkIns.memberId })
      .from(checkIns)
      .where(and(eq(checkIns.residentId, profile.id), isNotNull(checkIns.memberId)));
    await tx
      .delete(householdMembers)
      .where(and(removed, notInArray(householdMembers.id, checkedIn)));
    // Someone who checked in stays as an id without a name (as after "Remove my information"): a
    // check-in with no member means the resident, so theirs would replace the resident's own.
    await tx.update(householdMembers).set({ name: '', updatedAt: new Date() }).where(removed);
    for (const [index, member] of profile.household.entries()) {
      await tx
        .insert(householdMembers)
        .values({
          id: member.id,
          residentId: profile.id,
          name: member.name,
          ageGroup: member.ageGroup,
          sortOrder: index,
        })
        .onConflictDoUpdate({
          target: householdMembers.id,
          set: {
            name: member.name,
            ageGroup: member.ageGroup,
            sortOrder: index,
            updatedAt: new Date(),
          },
        });
    }
    return true;
  });
  if (!saved) return rejected('erased');

  const firstSeenAt = oc.resident?.firstSeenAt ?? new Date();
  oc.resident = { id: profile.id, orgId, barangayId: profile.barangayId, firstSeenAt };
  return { status: 'applied' };
};

/** One person marked safe or evacuated. Append-only; the latest row is their status. */
export const checkInCreate: OpHandler = async (data, oc) => {
  if (!oc.resident) return rejected('not_registered');
  const parsed = parseOp(CheckInInputSchema, data);
  if (!parsed.ok) return parsed.outcome;
  const input = parsed.value;
  const { db } = oc.ctx;
  const resident = oc.resident;

  const [row] = await db.select().from(residents).where(eq(residents.id, resident.id));
  // A phone known only from a help request has no name or consent yet: it must register first.
  if (!row || !row.consentAt) return rejected('not_registered');

  let personName = row.displayName;
  if (input.memberId) {
    const [member] = await db
      .select({ name: householdMembers.name })
      .from(householdMembers)
      .where(
        and(eq(householdMembers.id, input.memberId), eq(householdMembers.residentId, resident.id)),
      );
    if (!member?.name) return rejected('unknown_member');
    personName = member.name;
  }

  if (input.facilityId) {
    const [facility] = await db
      .select({ id: facilities.id })
      .from(facilities)
      .where(and(eq(facilities.id, input.facilityId), eq(facilities.orgId, resident.orgId)));
    if (!facility) return rejected('unknown_facility');
  }

  const [incident] = await db
    .select({ id: incidents.id })
    .from(incidents)
    .where(and(eq(incidents.orgId, resident.orgId), eq(incidents.status, 'active')));

  const inserted = await db
    .insert(checkIns)
    .values({
      id: input.id,
      orgId: resident.orgId,
      incidentId: incident?.id ?? null,
      residentId: resident.id,
      memberId: input.memberId,
      personName,
      status: input.status,
      facilityId: input.status === 'evacuated' ? input.facilityId : null,
      barangayId: row.barangayId,
      source: 'app',
      clientCreatedAt: clampToNow(input.at),
    })
    .onConflictDoNothing({ target: checkIns.id })
    .returning({ id: checkIns.id });
  if (inserted.length > 0) return { status: 'applied' };

  // Already have this id: an earlier attempt got through. Only if it was this phone's.
  const [existing] = await db
    .select({ residentId: checkIns.residentId })
    .from(checkIns)
    .where(eq(checkIns.id, input.id));
  return existing?.residentId === resident.id ? { status: 'duplicate' } : rejected('id_conflict');
};
