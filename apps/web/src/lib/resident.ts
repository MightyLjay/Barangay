import {
  PRIVACY_NOTICE_VERSION,
  isStaffOp,
  type CheckInInput,
  type CheckInStatus,
  type HelpRequestCancel,
  type HelpRequestInput,
  type HouseholdMember,
  type Language,
  type ResidentProfileInput,
} from '@barangay/shared';
import { apiFetch, ApiError } from './api';
import { db, type DeliveryState, type LocalCheckIn, type LocalProfile, type OutboxOp } from './db';
import { deviceHeader, ensureDevice, renewDevice, sentAs } from './device';
import { enqueue, flushOutbox, onSettled, retrySoon, waitingOps } from './outbox';

/**
 * The resident's identity, profile and "I'm Safe" check-ins. Everything is saved on the phone
 * first and queued for the server, so it all works with no signal.
 */

export type ProfileForm = {
  displayName: string;
  barangayId: number;
  phone: string | null;
  smsAlerts: boolean;
  household: HouseholdMember[];
  language: Language;
};

function toServerProfile(profile: LocalProfile): ResidentProfileInput {
  return {
    id: profile.id,
    displayName: profile.displayName,
    barangayId: profile.barangayId,
    phone: profile.phone,
    language: profile.language,
    consentVersion: profile.consentVersion,
    consentAt: profile.consentAt,
    smsAlerts: profile.smsAlerts,
    household: profile.household,
  };
}

/**
 * Creates or updates the profile. The first save also creates this phone's identity.
 * `consentAt` is set when the person accepted the privacy notice on the previous screen.
 */
export async function saveProfile(form: ProfileForm, consentAt?: string): Promise<void> {
  await db.transaction('rw', [db.profile, db.outbox, db.device], async () => {
    const existing = await db.profile.get('me');
    // The same identity a help request may already have created: registering then upgrades
    // that quiet record on the server instead of making a second one.
    const device = await ensureDevice();
    const profile: LocalProfile = {
      key: 'me',
      id: device.id,
      consentVersion: consentAt ? PRIVACY_NOTICE_VERSION : (existing?.consentVersion ?? ''),
      consentAt: consentAt ?? existing?.consentAt ?? new Date().toISOString(),
      registered: existing?.registered ?? false,
      ...form,
    };
    await db.profile.put(profile);
    await queueProfile(profile);
  });
  void flushOutbox();
}

/** Queues the profile for the server. Call inside a transaction on db.outbox. */
async function queueProfile(profile: LocalProfile) {
  // Only the latest profile matters: drop older unsent copies (each one is a full replace), and
  // refused ones.
  const older = await db.outbox.where('type').equals('resident.upsert').toArray();
  const unsent = older.filter((op) => op.state === 'pending');
  const firstQueuedAt = Math.min(...unsent.map((op) => op.createdAt));
  await db.outbox.bulkDelete(older.map((op) => op.opId));
  const opId = await enqueue('resident.upsert', toServerProfile(profile));
  // …but keep the replaced copy's place in the queue: ops go in order, and check-ins queued
  // after the registration would be refused ("not registered") if they went first.
  if (Number.isFinite(firstQueuedAt)) {
    await db.outbox.update(opId, { createdAt: firstQueuedAt });
  }
}

/** Set while erasing: nothing may register this phone again meanwhile. */
let erasing = false;

/**
 * The phone took a new identity because the server erased the old one (lib/help.ts): the profile
 * moves along. The server still has the household members' ids, nameless, under the old identity
 * and takes them from nobody else, so they get new ones, also in reports that wait to be sent.
 * Call inside a transaction on db.profile and db.outbox.
 */
export async function moveProfile(id: string): Promise<void> {
  const old = await db.profile.get('me');
  if (!old) return;
  const ids = new Map(old.household.map((member) => [member.id, crypto.randomUUID()]));
  const household = old.household.map((member) => ({ ...member, id: ids.get(member.id)! }));
  const profile: LocalProfile = { ...old, id, household };
  await db.profile.put(profile);
  await waitingOps('check_in.create').modify((op) => {
    const data = op.data as CheckInInput;
    if (data.memberId) op.data = { ...data, memberId: ids.get(data.memberId) ?? data.memberId };
  });
  if (erasing) return; // the server must not get it back
  // Saved since then, and still waiting or refused with the old identity: it goes out again.
  const unsent = await db.outbox
    .where('type')
    .equals('resident.upsert')
    .and((op) => op.state === 'pending' || op.reason === 'device_mismatch')
    .count();
  if (unsent > 0) await queueProfile(profile);
}

/** Where the last saved profile is: waiting on this phone, refused, or with the barangay. */
export async function profileDelivery(): Promise<DeliveryState> {
  const op = await db.outbox.where('type').equals('resident.upsert').last();
  if (!op) return 'sent'; // sent ones leave the outbox
  return op.state === 'pending' ? 'queued' : 'rejected';
}

/** True when this person agreed to an older version of the privacy notice than the app shows. */
export function needsNewConsent(profile: LocalProfile | undefined): boolean {
  return Boolean(profile?.consentVersion) && profile?.consentVersion !== PRIVACY_NOTICE_VERSION;
}

/** "I agree" to a changed privacy notice: the profile is re-sent with the new version and time. */
export async function acceptPrivacyNotice(): Promise<void> {
  const existing = await db.profile.get('me');
  if (!existing) return;
  const { displayName, barangayId, phone, smsAlerts, household, language } = existing;
  await saveProfile(
    { displayName, barangayId, phone, smsAlerts, household, language },
    new Date().toISOString(),
  );
}

export type SafePerson = { memberId: string | null; personName: string };

/** "We are safe": one check-in per person ticked, sent together. */
export async function markSafe(options: {
  status: CheckInStatus;
  facilityId: number | null;
  people: SafePerson[];
}): Promise<string> {
  const groupId = crypto.randomUUID();
  const now = new Date();
  await db.transaction('rw', [db.checkIns, db.outbox], async () => {
    for (const person of options.people) {
      const local: LocalCheckIn = {
        id: crypto.randomUUID(),
        groupId,
        memberId: person.memberId,
        personName: person.personName,
        status: options.status,
        facilityId: options.status === 'evacuated' ? options.facilityId : null,
        createdAt: now.getTime(),
        delivery: 'queued',
      };
      await db.checkIns.put(local);
      const data: CheckInInput = {
        id: local.id,
        memberId: local.memberId,
        status: local.status,
        facilityId: local.facilityId,
        at: now.toISOString(),
      };
      await enqueue('check_in.create', data);
    }
  });
  void flushOutbox();
  return groupId;
}

onSettled('resident.upsert', async (_op, result) => {
  if (result.status !== 'rejected') await db.profile.update('me', { registered: true });
});

onSettled('check_in.create', async (op, result) => {
  const data = op.data as CheckInInput;
  if (result.status === 'rejected' && result.reason === 'not_registered' && !erasing) {
    // The server no longer knows this phone (the public demo is rebuilt every night, DESIGN
    // §10): register again, then send the check-in once more — same id, so never counted twice.
    // Each check-in gets one such retry, so this can't loop. One transaction, which re-reads
    // everything: if "Remove my information" cleared the phone meanwhile, nothing is re-created.
    const retried = await db.transaction(
      'rw',
      [db.profile, db.device, db.checkIns, db.outbox],
      async () => {
        const [profile, device, local] = await Promise.all([
          db.profile.get('me'),
          db.device.get('me'),
          db.checkIns.get(data.id),
        ]);
        const registering = await waitingOps('resident.upsert').count();
        if (!profile || !device || !local || local.retried) return false;
        if (!profile.registered && registering === 0) return false;
        await db.checkIns.update(data.id, { retried: true });
        if (profile.registered) {
          await db.profile.update('me', { registered: false });
          await queueProfile({ ...profile, registered: false });
        }
        // As it is now: the household may have new ids since this one left (moveProfile).
        await enqueue('check_in.create', (await db.outbox.get(op.opId))?.data ?? data);
        return true;
      },
    );
    if (retried) {
      void flushOutbox();
      return;
    }
  }
  await db.checkIns.update(data.id, {
    delivery: result.status === 'rejected' ? 'rejected' : 'sent',
  });
});

/** A request for help is still waiting on this phone: removing everything would lose it. */
export class UnsentHelpError extends Error {}

async function hasUnsentHelp(): Promise<boolean> {
  const ops = await waitingOps('help_request.create').toArray();
  const requests = await db.helpRequests.bulkGet(ops.map((op) => (op.data as { id: string }).id));
  return requests.some((request) => request && !request.cancelRequested);
}

/**
 * "Remove my information": erase it on the server (if it ever got there), then on this phone.
 * Needs signal — the server must confirm before we forget the device token.
 * Throws UnsentHelpError, with nothing removed, while a request for help can't be sent.
 * Help requests already received stay with responders, without the name and phone number. One made
 * while this is under way (it can take many seconds) stays on the phone and is sent as usual.
 */
export async function eraseMyData(): Promise<void> {
  erasing = true;
  try {
    await eraseEverywhere();
  } finally {
    erasing = false;
  }
}

async function eraseEverywhere(): Promise<void> {
  // Let anything already on its way arrive first: a profile save landing after the erase would
  // otherwise bring the name and phone number back on the server.
  await retrySoon(0);
  await flushOutbox().catch(() => {});
  const before = await db.transaction('r', [db.helpRequests, db.outbox], async () => {
    if (await hasUnsentHelp()) throw new UnsentHelpError('A request for help is not sent yet');
    return db.helpRequests.toCollection().primaryKeys();
  });
  await forgetOnPhone(before, await eraseOnServer());
}

/** Returns the identity the server has erased, or nothing when it didn't know this phone. */
async function eraseOnServer(): Promise<string | undefined> {
  const headers = await deviceHeader();
  if (!sentAs(headers)) return undefined;
  try {
    await apiFetch('/residents/me', { method: 'DELETE', headers });
    return sentAs(headers);
  } catch (error) {
    // 401 = the server never got anything from this phone; nothing to erase there.
    if (error instanceof ApiError && error.status === 401) return undefined;
    throw error;
  }
}

/** Removes everything but the requests for help that are not in `before`: made since then. */
async function forgetOnPhone(before: string[], erasedId: string | undefined): Promise<void> {
  const tables = [db.profile, db.checkIns, db.device, db.helpRequests, db.photos, db.outbox];
  await db.transaction('rw', tables, async () => {
    await Promise.all([db.profile.clear(), db.checkIns.clear()]);
    await db.helpRequests.bulkDelete(before);
    const kept = await db.helpRequests.toCollection().primaryKeys();
    await db.photos.where('helpRequestId').noneOf(kept).delete();
    // The resident's other unsent items go; a responder signed in on this phone keeps theirs.
    await db.outbox
      .filter((op) => !isStaffOp(op.type) && !kept.includes(helpRequestOf(op) ?? ''))
      .delete();
    if (kept.length === 0) {
      await db.device.clear();
    } else if ((await db.device.get('me'))?.id === erasedId) {
      await renewDevice(); // the server takes nothing more from the old identity
      const lostAt = Date.now(); // what it got before that belongs to the old one
      await db.helpRequests.filter((request) => request.delivery === 'sent').modify({ lostAt });
    }
  });
}

/** The request for help that an op is about, if any. */
function helpRequestOf(op: OutboxOp): string | undefined {
  if (op.type === 'help_request.create') return (op.data as HelpRequestInput).id;
  if (op.type === 'help_request.cancel') return (op.data as HelpRequestCancel).helpRequestId;
  return undefined;
}
