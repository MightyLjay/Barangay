import Dexie, { type EntityTable } from 'dexie';
import type {
  Alert as LguAlert,
  Barangay,
  CheckInStatus,
  Facility,
  HelpRequestStatus,
  HelpRequestType,
  HelpRequestEvent,
  HouseholdMember,
  Hotline,
  Incident,
  Language,
  Organization,
  StaffHelpRequest,
  StaffUser,
} from '@barangay/shared';

/**
 * Everything the app keeps on the phone, in IndexedDB (via Dexie).
 *
 * Reference data (barangays, facilities, hotlines) is a copy of the server's `/bootstrap`
 * response, replaced whole on every successful refresh. Screens read from here — never straight
 * from the network — so they look the same with or without signal.
 *
 * Things the person does (profile, check-ins, help requests) are saved here first, together
 * with an `outbox` entry that the sync engine sends when it can (DESIGN §7).
 *
 * Schema changes: add a new `db.version(n)` block; never edit an old one once released.
 */

/** Single-row facts stored by key. */
export type MetaRecord = {
  key: 'reference';
  org: Organization;
  incident: Incident | null;
  /** Recent alerts from the LGU, newest first. Missing on copies saved before alerts existed. */
  alerts?: LguAlert[];
  /** The public demo (fictional data, resets daily). Missing on copies saved before it existed. */
  demo?: boolean;
  /**
   * The demo data that came with the web app, shown while a sleeping demo server starts
   * (showcase/demoCopy.ts). The server's own answer replaces it.
   */
  copy?: boolean;
  /** When this phone last downloaded reference data (ms since epoch). */
  fetchedAt: number;
};

/**
 * This phone's identity, made the first time it is needed (registering, or Request Help — which
 * does not require registering). Sent as `X-Device-Token: <id>.<secret>`.
 */
export type DeviceIdentity = {
  key: 'me';
  /** Also the resident id on the server. */
  id: string;
  /** Random secret made on this phone. Only its hash is on the server. Never shown or logged. */
  secret: string;
  /** Opaque `/sync/pull` cursor from the server. */
  pullCursor?: string;
};

/** The person using this phone. There is at most one, stored under key "me". */
export type LocalProfile = {
  key: 'me';
  /** Same as the device id. */
  id: string;
  displayName: string;
  barangayId: number;
  phone: string | null;
  language: Language;
  consentVersion: string;
  consentAt: string;
  smsAlerts: boolean;
  household: HouseholdMember[];
  /** True once the server has accepted this profile at least once. */
  registered: boolean;
};

export type OutboxState = 'pending' | 'rejected';

export type OutboxOp = {
  opId: string;
  type: string;
  data: unknown;
  createdAt: number;
  state: OutboxState;
  attempts: number;
  /** Don't retry before this time (ms) — exponential backoff with jitter. */
  nextAttemptAt: number;
  /** Why the server refused it (state "rejected"). */
  reason?: string;
};

/** Delivery state shown next to anything the person sent. */
export type DeliveryState = 'queued' | 'sent' | 'rejected';

export type LocalCheckIn = {
  id: string;
  /** Check-ins sent together with one tap share a group. */
  groupId: string;
  memberId: string | null;
  personName: string;
  status: CheckInStatus;
  facilityId: number | null;
  createdAt: number;
  delivery: DeliveryState;
  /** Sent again once after the server forgot this phone (see resident.ts). */
  retried?: boolean;
};

/** A request for help made on this phone. Status comes back from the server via `/sync/pull`. */
export type LocalHelpRequest = {
  id: string;
  /** The short number responders use ("#1042"); null until the server has it. */
  refCode: number | null;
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
  createdAt: number;
  delivery: DeliveryState;
  /** Why the server refused it, when delivery is "rejected". */
  reason?: string;
  /** When this phone heard that (ms). */
  refusedAt?: number;
  status: HelpRequestStatus;
  acknowledgedAt: string | null;
  /** When a responder set out, once the server has said so. */
  enRouteAt?: string | null;
  resolvedAt: string | null;
  /** Server time of the last change we know about. */
  updatedAt: string | null;
  /** When this phone learned (ms) that the server no longer links the request to it. */
  lostAt?: number;
  /** Sent again once under a new identity (see help.ts). */
  retried?: boolean;
  /** The person asked to cancel; waiting for the server. */
  cancelRequested: boolean;
  /** The server refused the cancellation (often because responders are on the way). */
  cancelRefused?: boolean;
  /** When this phone last changed the row itself (ms), so an older server reply can't undo it. */
  localChangeAt?: number;
};

/** A signed-in responder or admin on this phone. */
export type StaffSession = {
  key: 'me';
  token: string;
  expiresAt: string;
  user: StaffUser;
  /** The server stopped accepting the token: sign in again (queued actions are kept). */
  expired: boolean;
  /** `GET /help-requests?since=` cursor for the offline copy of the list. */
  listCursor?: string;
  /** When the list was last refreshed from the server (ms). */
  listFetchedAt?: number;
  /** Texts the server couldn't read, waiting for a person (as of the last refresh). */
  textsWaiting?: number;
  /** Requests no longer on this person's list, kept until their update on this phone is settled. */
  leaving?: string[];
};

/**
 * The photo taken with a help request, kept on the phone: sent after the request itself, and
 * shown on the request's screen. `pending` waits for the request to arrive and for signal.
 */
export type LocalPhoto = {
  helpRequestId: string;
  /** The JPEG. An ArrayBuffer rather than a Blob: older iPhones can't keep Blobs in IndexedDB. */
  bytes: ArrayBuffer;
  width: number;
  height: number;
  state: 'pending' | 'sent' | 'rejected';
  attempts: number;
  nextAttemptAt: number;
  reason?: string;
};

/** The last timeline seen for a request, so a responder can read it offline. */
export type StaffTimeline = {
  id: string;
  events: HelpRequestEvent[];
  /** `hasPhoto` is missing on rows saved by an older version of the app. */
  duplicates: { id: string; refCode: number; hasPhoto?: boolean }[];
  fetchedAt: number;
};

export const db = new Dexie('barangay') as Dexie & {
  meta: EntityTable<MetaRecord, 'key'>;
  barangays: EntityTable<Barangay, 'id'>;
  facilities: EntityTable<Facility, 'id'>;
  hotlines: EntityTable<Hotline, 'id'>;
  profile: EntityTable<LocalProfile, 'key'>;
  outbox: EntityTable<OutboxOp, 'opId'>;
  checkIns: EntityTable<LocalCheckIn, 'id'>;
  device: EntityTable<DeviceIdentity, 'key'>;
  helpRequests: EntityTable<LocalHelpRequest, 'id'>;
  staffSession: EntityTable<StaffSession, 'key'>;
  staffRequests: EntityTable<StaffHelpRequest, 'id'>;
  staffTimelines: EntityTable<StaffTimeline, 'id'>;
  photos: EntityTable<LocalPhoto, 'helpRequestId'>;
};

// Only indexed fields are listed; every other field is stored too.
db.version(1).stores({
  meta: 'key',
  barangays: 'id, name',
  facilities: 'id, kind, barangayId',
  hotlines: 'id, barangayId',
});

// Step 4: the person's profile, the outbox, and their check-ins.
db.version(2).stores({
  profile: 'key',
  outbox: 'opId, createdAt, state, type',
  checkIns: 'id, groupId, createdAt',
});

// Step 5: the device identity moves out of the profile (Request Help works without a profile),
// and help requests are kept on the phone.
db.version(3)
  .stores({
    device: 'key',
    helpRequests: 'id, createdAt, status',
  })
  .upgrade(async (tx) => {
    const profile = (await tx.table('profile').get('me')) as
      (LocalProfile & { secret?: string }) | undefined;
    if (profile?.secret) {
      await tx.table('device').put({ key: 'me', id: profile.id, secret: profile.secret });
      await tx.table('profile').update('me', { secret: undefined });
    }
  });

// Step 6: responders — their session and an offline copy of the requests they handle.
db.version(4).stores({
  staffSession: 'key',
  staffRequests: 'id, updatedAt, status, barangayId',
  staffTimelines: 'id',
});

// After Phase 1: a photo with a help request, sent after the request (DESIGN §7).
db.version(5).stores({
  photos: 'helpRequestId, state',
});
