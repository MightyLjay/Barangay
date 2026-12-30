import {
  OPEN_HELP_STATUSES,
  SyncPullResponseSchema,
  type HelpRequestCancel,
  type HelpRequestInput,
  type HelpRequestStatus,
  type HelpRequestType,
} from '@barangay/shared';
import { apiFetch, ApiError } from './api';
import { db, type LocalHelpRequest } from './db';
import { deviceHeader, ensureDevice, renewDevice } from './device';
import { enqueue, flushOutbox, onSettled, waitingOps } from './outbox';
import { sendPhotos, type PreparedPhoto } from './photos';
import { moveProfile } from './resident';

/**
 * Request Help (DESIGN §7). Saved on the phone and queued in one transaction, then sent when
 * there is signal. No registration needed: the phone's device identity is enough to follow the
 * request's status afterwards.
 */

export type HelpForm = {
  type: HelpRequestType;
  peopleCount: number;
  barangayId: number;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  notes: string | null;
  reporterName: string | null;
  reporterPhone: string | null;
};

function isOpen(status: HelpRequestStatus): boolean {
  return (OPEN_HELP_STATUSES as readonly string[]).includes(status);
}

/** With the responders, or still on its way to them. */
export function isActive(request: LocalHelpRequest): boolean {
  return request.delivery !== 'rejected' && !request.lostAt && isOpen(request.status);
}

const ENDED_SHOWN_MS = 24 * 3_600_000;

/**
 * What Home shows, newest first: the active requests, and refused or lost ones for a day or until
 * a request made after that news got through. Without them a request refused after the person left
 * its screen would just disappear, as if help were coming.
 */
export function requestsForHome(all: LocalHelpRequest[], now = Date.now()): LocalHelpRequest[] {
  return all
    .filter((request) => {
      if (isActive(request)) return true;
      const heardAt = request.refusedAt ?? request.lostAt ?? 0;
      return (
        now - heardAt < ENDED_SHOWN_MS &&
        !all.some((r) => r.delivery === 'sent' && r.createdAt > heardAt)
      );
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** `photo` (optional, already made small) is kept on the phone and sent after the request. */
export async function createHelpRequest(form: HelpForm, photo?: PreparedPhoto): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date();
  await db.transaction('rw', [db.device, db.helpRequests, db.outbox, db.photos], async () => {
    await ensureDevice();
    const local: LocalHelpRequest = {
      id,
      ...form,
      refCode: null,
      createdAt: now.getTime(),
      delivery: 'queued',
      status: 'new',
      acknowledgedAt: null,
      resolvedAt: null,
      updatedAt: null,
      cancelRequested: false,
    };
    await db.helpRequests.put(local);
    if (photo) {
      await db.photos.put({
        helpRequestId: id,
        ...photo,
        state: 'pending',
        attempts: 0,
        nextAttemptAt: now.getTime(),
      });
    }
    const data: HelpRequestInput = { id, ...form, at: now.toISOString() };
    await enqueue('help_request.create', data);
  });
  void flushOutbox();
  return id;
}

/**
 * "We no longer need help." Always sent to the server (even if the request itself is still
 * queued) so responders see it closed rather than have it vanish. Ops go in order, so the
 * request always arrives before its cancellation.
 */
export async function cancelHelpRequest(id: string): Promise<void> {
  await db.transaction('rw', [db.helpRequests, db.outbox], async () => {
    await db.helpRequests.update(id, { cancelRequested: true, cancelRefused: false });
    const data: HelpRequestCancel = {
      eventId: crypto.randomUUID(),
      helpRequestId: id,
      at: new Date().toISOString(),
    };
    await enqueue('help_request.cancel', data);
  });
  void flushOutbox();
}

async function waitingCancellations(id: string) {
  const ops = await waitingOps('help_request.cancel').toArray();
  return ops.filter((op) => (op.data as HelpRequestCancel).helpRequestId === id);
}

/**
 * The server has retired this phone's identity: "Remove my information" went through, but the
 * answer never reached the phone. Asking for help must still work, so the phone takes a new
 * identity and sends the same request once more, and its cancellation after it if they no longer
 * need it. Once per request, so this can't loop.
 * False when that was no use either: the request is refused.
 */
async function resendAsNewPhone(data: HelpRequestInput, refusedId?: string): Promise<boolean> {
  return db.transaction('rw', [db.device, db.profile, db.helpRequests, db.outbox], async () => {
    const local = await db.helpRequests.get(data.id);
    if (!local) return false;
    // Another request, or the app in another tab, may have seen to the new identity already.
    const renewed = (await db.device.get('me'))?.id !== refusedId;
    if (local.retried) return renewed; // sent again since: this answer is about the first time
    if (!renewed) {
      const older = (await followed()).map((request) => request.id);
      const device = await renewDevice();
      await moveProfile(device.id);
      await markLost(older); // they belong to the old identity
    }
    await db.helpRequests.update(data.id, { retried: true });
    const cancellations = await waitingCancellations(data.id);
    await enqueue('help_request.create', data);
    for (const op of cancellations) {
      await db.outbox.delete(op.opId);
      await enqueue('help_request.cancel', op.data);
    }
    return true;
  });
}

onSettled('help_request.create', async (op, result, deviceId) => {
  const data = op.data as HelpRequestInput;
  const { id } = data;
  if (result.reason === 'device_mismatch' && (await resendAsNewPhone(data, deviceId))) {
    void flushOutbox();
    return;
  }
  if (result.reason === 'id_conflict') {
    // Ids are made on this phone, so it did arrive before: just as "Remove my information" retired
    // the identity it came from.
    await db.helpRequests.update(id, {
      delivery: 'sent',
      lostAt: Date.now(),
      cancelRequested: false,
    });
  } else if (result.status === 'rejected') {
    await db.helpRequests.update(id, {
      delivery: 'rejected',
      reason: result.reason,
      refusedAt: Date.now(),
    });
  } else {
    await db.helpRequests.update(id, { delivery: 'sent', refCode: result.ref ?? null });
  }
  // The request is in (or refused): its photo can go now (or be marked as not sent).
  void sendPhotos();
});

onSettled('help_request.cancel', async (op, result) => {
  const { helpRequestId } = op.data as HelpRequestCancel;
  if (result.status === 'rejected') {
    // Queued again meanwhile, after its request (see resendAsNewPhone): that one counts.
    if ((await waitingCancellations(helpRequestId)).some((other) => other.opId !== op.opId)) return;
    await db.helpRequests.update(helpRequestId, { cancelRequested: false, cancelRefused: true });
    // Someone is probably on the way, or the server no longer has it: fetch the real status now
    // rather than in five minutes.
    askedAllAt = 0;
    void askForUpdates();
  } else {
    const local = await db.helpRequests.get(helpRequestId);
    await db.helpRequests.update(helpRequestId, {
      cancelRequested: false,
      status: 'cancelled',
      resolvedAt: local?.resolvedAt ?? new Date().toISOString(),
      localChangeAt: Date.now(),
    });
  }
});

/** The requests on this phone whose status can still change. */
function followed(): Promise<LocalHelpRequest[]> {
  return db.helpRequests.filter((r) => r.delivery === 'sent' && isActive(r)).toArray();
}

/**
 * The server doesn't link these to this phone any more: no news will come, so stop asking, and stop
 * showing them as open. Not one that is still being sent: it will be there again.
 */
async function markLost(ids: string[]) {
  await db.transaction('rw', [db.helpRequests, db.outbox], async () => {
    const creating = await waitingOps('help_request.create').toArray();
    const sending = creating.map((op) => (op.data as HelpRequestInput).id);
    await db.helpRequests
      .where('id')
      .anyOf(ids.filter((id) => !sending.includes(id)))
      .and(isActive)
      .modify({ lostAt: Date.now(), cancelRequested: false });
  });
}

/** The server sends at most this many requests at once. */
const PULL_LIMIT = 50;
const ASK_ALL_AFTER_MS = 3_600_000;
/** When the server last listed all of this phone's requests, since the app was opened. */
let askedAllAt = 0;

let pulling: Promise<void> | null = null;

/**
 * Asks the server what changed for this phone's requests. Cheap (a few hundred bytes) and only
 * done while a request is still open, so it costs nothing on a normal day.
 * When the app opens, every hour after, and when a cancellation is refused, it asks for all of
 * them: "what changed" never mentions a request the server no longer has. (The public demo is
 * rebuilt every night, DESIGN §10, and whatever the phone sends next registers it again.)
 */
export function pullUpdates(): Promise<void> {
  pulling ??= (async () => {
    let asked: string[] = [];
    try {
      const startedAt = Date.now();
      const device = await db.device.get('me');
      asked = (await followed()).map((request) => request.id);
      if (!device || asked.length === 0) return;
      const sinceAll = startedAt - askedAllAt; // below 0: the clock was ahead back then
      const askAll = !device.pullCursor || sinceAll < 0 || sinceAll >= ASK_ALL_AFTER_MS;
      const query = askAll ? '' : `?since=${encodeURIComponent(device.pullCursor!)}`;
      const raw = await apiFetch<unknown>(`/sync/pull${query}`, { headers: await deviceHeader() });
      const data = SyncPullResponseSchema.parse(raw);
      await db.transaction('rw', [db.helpRequests, db.device, db.outbox], async () => {
        for (const remote of data.helpRequests) {
          const local = await db.helpRequests.get(remote.id);
          if (!local) continue; // erased locally, or made on another phone
          if (local.updatedAt && local.updatedAt >= remote.updatedAt) continue;
          // Changed here while this reply was on its way (a cancel went through): the reply is older.
          if ((local.localChangeAt ?? 0) >= startedAt) continue;
          await db.helpRequests.update(remote.id, {
            refCode: remote.refCode,
            delivery: 'sent',
            status: remote.status,
            acknowledgedAt: remote.acknowledgedAt,
            enRouteAt: remote.enRouteAt ?? null,
            resolvedAt: remote.resolvedAt,
            updatedAt: remote.updatedAt,
          });
        }
        if (askAll && data.helpRequests.length < PULL_LIMIT) {
          const listed = data.helpRequests.map((request) => request.id);
          await markLost(asked.filter((id) => !listed.includes(id)));
        }
        await db.device.update('me', { pullCursor: data.cursor });
      });
      if (askAll) askedAllAt = startedAt;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unknown_device') await markLost(asked);
      else console.warn('Status update failed', error);
    } finally {
      pulling = null;
    }
  })();
  return pulling;
}

/**
 * For someone who asks now: a question that leaves after any other is answered, because that answer
 * may be from before the news.
 */
export async function askForUpdates(): Promise<void> {
  await pulling;
  return pullUpdates();
}
