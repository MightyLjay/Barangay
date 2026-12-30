import {
  HelpRequestTextsResponseSchema,
  type HelpRequestTextsResponse,
  HelpRequestDetailSchema,
  HelpRequestListResponseSchema,
  LoginResponseSchema,
  StaffUserSchema,
  isStaffOp,
  type HelpRequestDetail,
  type HelpRequestInput,
  type HelpRequestStatus,
  type StaffEventInput,
  type StaffHelpRequest,
  type StaffRole,
} from '@barangay/shared';
import { apiFetch, ApiError, NetworkError } from './api';
import { deviceOnline } from './connectivity';
import { db } from './db';
import { enqueue, flushOutbox, onSettled, retrySoon } from './outbox';
import { forgetPush } from './push';

/**
 * Responders and admins on this phone. The session token lives in IndexedDB so the staff screens
 * open offline; every action goes through the outbox like a resident's, so a responder in a
 * dead zone can still record "on the way" and "resolved".
 */

export async function signIn(email: string, password: string): Promise<void> {
  await startSession(
    await apiFetch<unknown>('/auth/login', { method: 'POST', json: { email, password } }),
  );
}

const DEMO_WAKE_MS = 90_000;
const DEMO_ASK_AGAIN_MS = 3_000;

/**
 * Public demo only: one click signs in as the fictional municipality's admin or responder. A free
 * host may be asleep and need up to a minute to start, and answers "unavailable" meanwhile, so
 * this keeps asking for longer than usual. `isWanted` false (they left the page) ends it.
 */
export async function signInDemo(role: StaffRole, isWanted = () => true): Promise<boolean> {
  const giveUpAt = Date.now() + DEMO_WAKE_MS;
  for (;;) {
    try {
      const raw = await apiFetch<unknown>('/auth/demo', {
        method: 'POST',
        json: { role },
        timeoutMs: Math.max(5_000, giveUpAt - Date.now()),
      });
      if (!isWanted()) return false;
      await startSession(raw);
      return true;
    } catch (error) {
      const waking = error instanceof NetworkError && deviceOnline();
      if (!waking || Date.now() + DEMO_ASK_AGAIN_MS >= giveUpAt) throw error;
      await new Promise((resolve) => setTimeout(resolve, DEMO_ASK_AGAIN_MS));
      if (!isWanted()) return false;
    }
  }
}

async function startSession(raw: unknown): Promise<void> {
  const { token, expiresAt, user } = LoginResponseSchema.parse(raw);
  const previous = await db.staffSession.get('me');
  // A different person on a shared phone must not see the last one's offline copy, and the last
  // one's unsent updates must never go out under the new person's name.
  if (previous && previous.user.id !== user.id) {
    await forgetPush();
    await clearStaffData();
    await discardStaffOps();
  }
  refreshing = null;
  await db.staffSession.put({
    key: 'me',
    token,
    expiresAt,
    user,
    expired: false,
    listCursor: previous?.user.id === user.id ? previous.listCursor : undefined,
  });
  // Anything queued while the session was expired can go now.
  await retrySoon(0);
  void flushOutbox();
}

async function clearStaffData() {
  await db.transaction('rw', [db.staffSession, db.staffRequests, db.staffTimelines], async () => {
    await Promise.all([
      db.staffSession.clear(),
      db.staffRequests.clear(),
      db.staffTimelines.clear(),
    ]);
  });
}

/**
 * Signs out here and on the server. Unsent responder updates are discarded — they must not be
 * sent later under someone else's name (the screen warns first).
 */
export async function signOut(): Promise<void> {
  const session = await db.staffSession.get('me');
  if (session && !session.expired) {
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        headers: { authorization: `Bearer ${session.token}` },
      });
    } catch {
      // Offline: the token simply expires on its own. Removing it from the phone is what matters.
    }
  }
  refreshing = null;
  await forgetPush();
  await clearStaffData();
  await discardStaffOps();
}

async function discardStaffOps() {
  await db.outbox.filter((op) => isStaffOp(op.type)).delete();
}

/** Drops one refused update or request, when the person says so. */
export async function discardStaffOp(opId: string) {
  await db.outbox.delete(opId);
}

export async function staffFetch<T>(path: string, init: Parameters<typeof apiFetch>[1] = {}) {
  const session = await db.staffSession.get('me');
  if (!session || session.expired) throw new ApiError(401, 'unauthorized', 'Please sign in', null);
  try {
    return await apiFetch<T>(path, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${session.token}` },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // Only the session that made this request: someone may have signed in since it left.
      await db.staffSession
        .where('key')
        .equals('me')
        .and((current) => current.token === session.token)
        .modify({ expired: true });
    }
    throw error;
  }
}

let refreshing: Promise<void> | null = null;

/** Brings the offline copy of the request list up to date (only changes after the first time). */
export function refreshStaffList(): Promise<void> {
  if (refreshing) return refreshing;
  const current: Promise<void> = doRefresh().finally(() => {
    // Sign-in and sign-out drop the running refresh: only clear it if it is still this one.
    if (refreshing === current) refreshing = null;
  });
  refreshing = current;
  return current;
}

/**
 * A refresh that starts after any running one: for a change the server just made or told us about,
 * and for someone who asks. The answer still on its way may be from before it.
 */
export async function refreshAfterChange(): Promise<void> {
  await refreshing?.catch(() => {});
  return refreshStaffList();
}

/** Keeps only rows at least as new as the phone's copy: a slow response must not undo a newer one. */
async function newerThanLocal<T extends { id: string; updatedAt: string }>(rows: T[]) {
  const local = await db.staffRequests.bulkGet(rows.map((row) => row.id));
  return rows.filter(
    (row, i) => !local[i] || Date.parse(row.updatedAt) >= Date.parse(local[i].updatedAt),
  );
}

/** True while the session that fetched some data is still the one signed in on this phone. */
async function stillSignedIn(token: string) {
  const current = await db.staffSession.get('me');
  return current?.token === token && !current.expired;
}

async function doRefresh(): Promise<void> {
  const session = await db.staffSession.get('me');
  if (!session || session.expired) return;
  const me = refreshAccount(session.token);
  let cursor = session.listCursor;
  // A busy hour comes in pages; the limit only stops a runaway loop.
  for (let page = 0; page < 20; page++) {
    const query = cursor ? `?since=${encodeURIComponent(cursor)}` : '';
    const data = HelpRequestListResponseSchema.parse(
      await staffFetch<unknown>(`/help-requests${query}`),
    );
    const replace = !cursor || data.reset === true;
    const tables = [db.staffRequests, db.staffSession, db.outbox];
    const written = await db.transaction('rw', tables, async () => {
      if (!(await stillSignedIn(session.token))) return false;
      const gone = replace ? await db.staffRequests.toCollection().primaryKeys() : data.gone;
      await db.staffRequests.bulkPut(replace ? data.items : await newerThanLocal(data.items));
      await db.staffSession.update('me', {
        listCursor: data.cursor,
        listFetchedAt: Date.now(),
        textsWaiting: data.textsWaiting ?? 0,
        leaving: await takeOff(gone ?? [], data.items),
      });
      return true;
    });
    if (!written || !data.more) break;
    cursor = data.cursor;
  }
  await me;
}

/**
 * Takes requests that left this person's list off the phone, unless they are `listed` again. One
 * with an update still here waits (returned) until that is sent or put away: a refusal has to say
 * which request it was about.
 */
async function takeOff(gone: string[], listed: StaffHelpRequest[]): Promise<string[]> {
  const waiting = (await db.staffSession.get('me'))?.leaving ?? [];
  const back = new Set(listed.map((request) => request.id));
  const off = [...new Set([...waiting, ...gone])].filter((id) => !back.has(id));
  if (off.length === 0) return [];
  const updates = await db.outbox.filter((op) => op.type === 'help_request.event').toArray();
  const updated = new Set(updates.map((op) => (op.data as StaffEventInput).helpRequestId));
  await db.staffRequests.bulkDelete(off.filter((id) => !updated.has(id)));
  return off.filter((id) => updated.has(id));
}

/**
 * The account as it is now: an admin may have changed the barangays or the role since sign-in, and
 * the form for phoned-in requests offers barangays from this copy.
 */
async function refreshAccount(token: string): Promise<void> {
  try {
    const user = StaffUserSchema.parse(await staffFetch<unknown>('/auth/me'));
    await db.transaction('rw', [db.staffSession], async () => {
      if (await stillSignedIn(token)) await db.staffSession.update('me', { user });
    });
  } catch {
    // The list matters more; the next refresh asks again.
  }
}

/** Full details and timeline of one request; kept on the phone for offline reading. */
export async function fetchDetail(id: string): Promise<HelpRequestDetail> {
  const session = await db.staffSession.get('me');
  const detail = HelpRequestDetailSchema.parse(await staffFetch<unknown>(`/help-requests/${id}`));
  if (session) await saveDetail(detail, session.token);
  return detail;
}

async function saveDetail(detail: HelpRequestDetail, token: string) {
  await db.transaction('rw', [db.staffSession, db.staffRequests, db.staffTimelines], async () => {
    if (!(await stillSignedIn(token))) return;
    const [request] = await newerThanLocal([detail.request]);
    if (!request) return;
    await db.staffRequests.put(request);
    await db.staffTimelines.put({
      id: detail.request.id,
      events: detail.events,
      duplicates: detail.duplicates,
      fetchedAt: Date.now(),
    });
  });
}

/** Status change or note — queued, so it works without signal. */
export async function sendStaffEvent(
  helpRequestId: string,
  change: { toStatus: Exclude<HelpRequestStatus, 'new'> } | { note: string },
  note: string | null = null,
): Promise<void> {
  const data: StaffEventInput =
    'toStatus' in change
      ? {
          eventId: crypto.randomUUID(),
          helpRequestId,
          kind: 'status',
          toStatus: change.toStatus,
          note,
          at: new Date().toISOString(),
        }
      : {
          eventId: crypto.randomUUID(),
          helpRequestId,
          kind: 'note',
          toStatus: null,
          note: change.note,
          at: new Date().toISOString(),
        };
  await db.transaction('rw', [db.outbox], () => enqueue('help_request.event', data));
  void flushOutbox();
}

/** Requests this page logged itself: they are no news to the person who typed them. */
const loggedHere = new Set<string>();
export const wasLoggedHere = (id: string) => loggedHere.has(id);

/**
 * A request taken by radio, phone or in person. Queued like everything else. `again` is the
 * refused one this corrects: it goes when the new one is safely saved, and its time is kept.
 */
export async function logRequest(
  input: Omit<HelpRequestInput, 'id' | 'at'>,
  again?: { opId: string; data: HelpRequestInput },
): Promise<string> {
  const id = crypto.randomUUID();
  loggedHere.add(id);
  const data: HelpRequestInput = {
    ...input,
    id,
    at: again?.data.at ?? new Date().toISOString(),
  };
  await db.transaction('rw', [db.outbox], async () => {
    await enqueue('help_request.log', data);
    if (again) await db.outbox.delete(again.opId);
  });
  void flushOutbox();
  return id;
}

/** Sends what is waiting, then says whether the server refused this logged request. */
export async function logWasRefused(requestId: string): Promise<boolean> {
  await flushOutbox();
  const refused = await db.outbox
    .where('state')
    .equals('rejected')
    .filter((op) => (op.data as HelpRequestInput).id === requestId)
    .count();
  return refused > 0;
}

/** Online only: merging needs the server's current view of both requests. */
export async function mergeInto(id: string, intoId: string): Promise<void> {
  const session = await db.staffSession.get('me');
  const detail = HelpRequestDetailSchema.parse(
    await staffFetch<unknown>(`/help-requests/${id}/merge`, {
      method: 'POST',
      json: { intoId },
    }),
  );
  if (session) await saveDetail(detail, session.token);
  await refreshAfterChange();
}

export async function markNotDuplicate(id: string): Promise<void> {
  const session = await db.staffSession.get('me');
  const detail = HelpRequestDetailSchema.parse(
    await staffFetch<unknown>(`/help-requests/${id}/not-duplicate`, { method: 'POST' }),
  );
  if (session) await saveDetail(detail, session.token);
}

// When the server confirms responder ops, fetch the fresh state so the screens show reality
// (including updates by other responders). Cheap: only what changed since the last pull.
onSettled('help_request.event', async (op) => {
  const { helpRequestId } = op.data as StaffEventInput;
  await Promise.all([refreshAfterChange(), fetchDetail(helpRequestId)]).catch(() => {
    // Offline again — the next refresh will catch up.
  });
});
onSettled('help_request.log', async () => {
  await refreshAfterChange().catch(() => {});
});

/** The photo the resident sent with a request (online only; ~100 KB, so a longer timeout). */
export function fetchPhoto(id: string, signal?: AbortSignal): Promise<Blob> {
  return staffFetch<Blob>(`/help-requests/${id}/photo`, { blob: true, signal, timeoutMs: 60_000 });
}

/** The text conversation behind a request (online only). */
export async function fetchTexts(id: string): Promise<HelpRequestTextsResponse> {
  return HelpRequestTextsResponseSchema.parse(
    await staffFetch<unknown>(`/help-requests/${id}/texts`),
  );
}

/** Texts the person back; the answer is the conversation with the new text queued. */
export async function sendText(id: string, body: string): Promise<HelpRequestTextsResponse> {
  return HelpRequestTextsResponseSchema.parse(
    await staffFetch<unknown>(`/help-requests/${id}/texts`, { method: 'POST', json: { body } }),
  );
}
