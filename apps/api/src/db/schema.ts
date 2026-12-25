/**
 * Database schema (DESIGN §4). Drizzle turns this file into SQL migrations:
 *   npm run db:generate -w @barangay/api   → writes apps/api/drizzle/*.sql
 *
 * ID strategy:
 * - Rows a PHONE creates (residents, household members, check-ins, help requests, status events)
 *   use client-generated UUIDs, so a retried upload can never create a duplicate.
 * - Rows STAFF create online (barangays, facilities, hotlines, incidents) use small integers,
 *   which keeps sync payloads and SMS replies short.
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  AGE_GROUPS,
  CHECK_IN_STATUSES,
  FACILITY_KINDS,
  FACILITY_STATUSES,
  HELP_REQUEST_STATUSES,
  HELP_REQUEST_TYPES,
  INCIDENT_STATUSES,
  INCIDENT_TYPES,
  LANGUAGES,
  ORG_TYPES,
  RECORD_SOURCES,
  SMS_DIRECTIONS,
  SMS_PARSE_STATUSES,
  SMS_STATUSES,
  STAFF_ROLES,
  type FacilitySupply,
} from '@barangay/shared';

// ── Enums (values come from packages/shared so the API, web app and DB agree) ─────────────────
export const orgType = pgEnum('org_type', ORG_TYPES);
export const staffRole = pgEnum('staff_role', STAFF_ROLES);
export const incidentType = pgEnum('incident_type', INCIDENT_TYPES);
export const incidentStatus = pgEnum('incident_status', INCIDENT_STATUSES);
export const language = pgEnum('language', LANGUAGES);
export const ageGroup = pgEnum('age_group', AGE_GROUPS);
export const checkInStatus = pgEnum('check_in_status', CHECK_IN_STATUSES);
export const helpType = pgEnum('help_type', HELP_REQUEST_TYPES);
export const helpStatus = pgEnum('help_status', HELP_REQUEST_STATUSES);
export const recordSource = pgEnum('record_source', RECORD_SOURCES);
export const facilityKind = pgEnum('facility_kind', FACILITY_KINDS);
export const facilityStatus = pgEnum('facility_status', FACILITY_STATUSES);
export const smsDirection = pgEnum('sms_direction', SMS_DIRECTIONS);
export const smsStatus = pgEnum('sms_status', SMS_STATUSES);
export const smsParseStatus = pgEnum('sms_parse_status', SMS_PARSE_STATUSES);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

// ── Tenancy and reference data ────────────────────────────────────────────────────────────────
export const organizations = pgTable('organizations', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  type: orgType('type').notNull(),
  /** The 09xx number residents text (the SMS gateway phone). Shown in the app for SMS fallback. */
  smsNumber: text('sms_number'),
  /** How residents reach the LGU's Data Protection Officer. Shown in the privacy notice. */
  privacyContact: text('privacy_contact'),
  ...timestamps,
});

export const barangays = pgTable(
  'barangays',
  {
    id: serial('id').primaryKey(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    name: text('name').notNull(),
    /** PSA Philippine Standard Geographic Code, when known. */
    psgcCode: text('psgc_code'),
    centerLat: doublePrecision('center_lat'),
    centerLng: doublePrecision('center_lng'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('barangays_org_name_uq').on(t.orgId, t.name)],
);

// ── Staff ─────────────────────────────────────────────────────────────────────────────────────
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: integer('org_id')
    .notNull()
    .references(() => organizations.id),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: staffRole('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
});

export const userBarangays = pgTable(
  'user_barangays',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    barangayId: integer('barangay_id')
      .notNull()
      .references(() => barangays.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.barangayId] })],
);

/** Staff sign-in sessions. Only a SHA-256 hash of the token is stored. */
export const staffSessions = pgTable(
  'staff_sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent'),
  },
  (t) => [index('staff_sessions_user_idx').on(t.userId)],
);

/**
 * Phones where a staff member turned on notifications for new requests. It belongs to the sign-in
 * session: signing out, or an admin switching the account off, ends the notifications too.
 */
export const pushSubscriptions = pgTable('push_subscriptions', {
  /** The address at the browser's push service. Whoever knows it can't read what is sent. */
  endpoint: text('endpoint').primaryKey(),
  sessionHash: text('session_hash')
    .notNull()
    .unique()
    .references(() => staffSessions.tokenHash, { onDelete: 'cascade' }),
  /** The phone's public key and shared secret: what is sent can be read on that phone only. */
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  language: language('language').notNull(),
  lastOpenedAt: timestamp('last_opened_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The key pair that shows push services a notification comes from this server. One row, made by the
 * server itself on its first start. A new pair would silence every phone, so it is never replaced.
 */
export const pushKeys = pgTable(
  'push_keys',
  {
    id: integer('id').primaryKey().default(1),
    publicKey: text('public_key').notNull(),
    privateKey: text('private_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('push_keys_one_row_ck', sql`${t.id} = 1`)],
);

// ── Incidents ─────────────────────────────────────────────────────────────────────────────────
export const incidents = pgTable(
  'incidents',
  {
    id: serial('id').primaryKey(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    name: text('name').notNull(),
    type: incidentType('type').notNull(),
    status: incidentStatus('status').notNull().default('active'),
    /** PAGASA's Tropical Cyclone Wind Signal (1–5) for the area, as the LGU relays it. */
    windSignal: integer('wind_signal'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    ...timestamps,
  },
  // At most one active incident per organization.
  (t) => [
    uniqueIndex('incidents_one_active_uq')
      .on(t.orgId)
      .where(sql`${t.status} = 'active'`),
    check('incidents_wind_signal_ck', sql`${t.windSignal} between 1 and 5`),
  ],
);

// ── Residents ─────────────────────────────────────────────────────────────────────────────────
export const residents = pgTable(
  'residents',
  {
    /** Generated on the phone. SMS-only residents get a server-generated UUID. */
    id: uuid('id').primaryKey(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    barangayId: integer('barangay_id').references(() => barangays.id),
    displayName: text('display_name'),
    /** E.164, e.g. +639171234567. Several residents may share one phone. */
    phone: text('phone'),
    language: language('language').notNull().default('en'),
    /** SHA-256 of the secret the phone generated. Null for SMS-only residents. */
    deviceTokenHash: text('device_token_hash'),
    consentVersion: text('consent_version'),
    consentAt: timestamp('consent_at', { withTimezone: true }),
    /** Opted in to SMS alerts (app checkbox or the REG command). */
    smsAlerts: boolean('sms_alerts').notNull().default(false),
    /** Texted STOP. Overrides smsAlerts. */
    smsOptOut: boolean('sms_opt_out').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('residents_phone_idx').on(t.orgId, t.phone)],
);

export const householdMembers = pgTable(
  'household_members',
  {
    id: uuid('id').primaryKey(),
    residentId: uuid('resident_id')
      .notNull()
      .references(() => residents.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ageGroup: ageGroup('age_group').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('household_members_resident_idx').on(t.residentId)],
);

/** Append-only: a person's current status is their latest row. */
export const checkIns = pgTable(
  'check_ins',
  {
    id: uuid('id').primaryKey(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    incidentId: integer('incident_id').references(() => incidents.id),
    residentId: uuid('resident_id')
      .notNull()
      .references(() => residents.id),
    /** Null = the resident themself. */
    memberId: uuid('member_id').references(() => householdMembers.id, { onDelete: 'set null' }),
    /** Snapshot of the name at check-in time, so history survives household edits. */
    personName: text('person_name'),
    /**
     * How many people this row speaks for. Always 1 from the app (one row per person); an SMS
     * like "LIGTAS 4 Juan Cruz" from an unregistered phone is one row for the whole group.
     */
    peopleCount: integer('people_count').notNull().default(1),
    status: checkInStatus('status').notNull(),
    facilityId: integer('facility_id').references(() => facilities.id),
    barangayId: integer('barangay_id').references(() => barangays.id),
    source: recordSource('source').notNull(),
    clientCreatedAt: timestamp('client_created_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('check_ins_incident_idx').on(t.orgId, t.incidentId),
    index('check_ins_resident_idx').on(t.residentId),
    check('check_ins_people_ck', sql`${t.peopleCount} between 1 and 500`),
  ],
);

// ── Help requests ─────────────────────────────────────────────────────────────────────────────
export const helpRequests = pgTable(
  'help_requests',
  {
    id: uuid('id').primaryKey(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    incidentId: integer('incident_id').references(() => incidents.id),
    /** Short number people can say or text: "#1042". */
    refCode: integer('ref_code')
      .notNull()
      .unique()
      .generatedByDefaultAsIdentity({ startWith: 1001 }),
    residentId: uuid('resident_id').references(() => residents.id),
    reporterPhone: text('reporter_phone'),
    reporterName: text('reporter_name'),
    type: helpType('type').notNull(),
    peopleCount: integer('people_count').notNull().default(1),
    barangayId: integer('barangay_id').references(() => barangays.id),
    landmark: text('landmark'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    accuracyM: doublePrecision('accuracy_m'),
    notes: text('notes'),
    status: helpStatus('status').notNull().default('new'),
    assignedTo: uuid('assigned_to').references(() => users.id),
    /** Set when a responder merges this request into another one. */
    duplicateOf: uuid('duplicate_of').references((): AnyPgColumn => helpRequests.id),
    /** Set automatically when a similar open request exists — a human decides. */
    possibleDuplicateOf: uuid('possible_duplicate_of').references(
      (): AnyPgColumn => helpRequests.id,
    ),
    source: recordSource('source').notNull(),
    /** True when it came from a registered phone or staff, false for unknown SMS senders. */
    verified: boolean('verified').notNull().default(false),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    clientCreatedAt: timestamp('client_created_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('help_requests_org_status_idx').on(t.orgId, t.status),
    index('help_requests_org_updated_idx').on(t.orgId, t.updatedAt),
    index('help_requests_resident_idx').on(t.residentId),
    index('help_requests_phone_idx').on(t.reporterPhone),
    check('help_requests_people_ck', sql`${t.peopleCount} between 1 and 500`),
  ],
);

/** Timeline of a help request. Client-generated IDs make offline status updates idempotent. */
export const helpRequestEvents = pgTable(
  'help_request_events',
  {
    id: uuid('id').primaryKey(),
    helpRequestId: uuid('help_request_id')
      .notNull()
      .references(() => helpRequests.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    actorResidentId: uuid('actor_resident_id').references(() => residents.id),
    /** created | status | note | merged | rejected | cancel_requested (resident, too late to cancel) */
    kind: text('kind').notNull(),
    fromStatus: helpStatus('from_status'),
    toStatus: helpStatus('to_status'),
    note: text('note'),
    clientCreatedAt: timestamp('client_created_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('help_request_events_request_idx').on(t.helpRequestId)],
);

/** Raw bytes (Postgres `bytea`); both drivers hand them back as a Buffer or a Uint8Array. */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => Buffer.from(value),
});

/**
 * At most one photo per help request, sent by the phone that made the request after the request
 * itself (DESIGN §7). Kept in the database: a few dozen photos of ~100 KB in an incident, no
 * separate file store to run. Deleted with the request, and by "remove my information".
 */
export const helpRequestPhotos = pgTable(
  'help_request_photos',
  {
    helpRequestId: uuid('help_request_id')
      .primaryKey()
      .references(() => helpRequests.id, { onDelete: 'cascade' }),
    mime: text('mime').notNull(),
    bytes: bytea('bytes').notNull(),
    byteSize: integer('byte_size').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('help_request_photos_size_ck', sql`${t.byteSize} > 0`)],
);

// ── Facilities and hotlines ───────────────────────────────────────────────────────────────────
export const facilities = pgTable(
  'facilities',
  {
    id: serial('id').primaryKey(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    barangayId: integer('barangay_id')
      .notNull()
      .references(() => barangays.id),
    kind: facilityKind('kind').notNull(),
    name: text('name').notNull(),
    landmark: text('landmark'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    capacity: integer('capacity'),
    headcount: integer('headcount'),
    status: facilityStatus('status').notNull().default('open'),
    scheduleText: text('schedule_text'),
    availableItemsText: text('available_items_text'),
    /** Relief supplies and their levels, e.g. [{ item: 'water', level: 'low' }]. */
    supplies: jsonb('supplies').$type<FacilitySupply[]>().notNull().default([]),
    contactPhone: text('contact_phone'),
    /** Optimistic concurrency: an edit must send the version it started from. */
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by').references(() => users.id),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('facilities_org_updated_idx').on(t.orgId, t.updatedAt),
    check(
      'facilities_counts_ck',
      sql`coalesce(${t.capacity}, 0) >= 0 and coalesce(${t.headcount}, 0) >= 0`,
    ),
  ],
);

export const hotlines = pgTable('hotlines', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .notNull()
    .references(() => organizations.id),
  /** Null = applies to the whole organization. */
  barangayId: integer('barangay_id').references(() => barangays.id),
  label: text('label').notNull(),
  number: text('number').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  ...timestamps,
});

// ── Broadcasts and SMS ────────────────────────────────────────────────────────────────────────
export const broadcasts = pgTable('broadcasts', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .notNull()
    .references(() => organizations.id),
  incidentId: integer('incident_id').references(() => incidents.id),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  bodyEn: text('body_en').notNull(),
  bodyTl: text('body_tl'),
  /** Empty array = every barangay. */
  targetBarangayIds: integer('target_barangay_ids')
    .array()
    .notNull()
    .default(sql`'{}'::integer[]`),
  sendSms: boolean('send_sms').notNull().default(false),
  recipientCount: integer('recipient_count').notNull().default(0),
  segmentCount: integer('segment_count').notNull().default(0),
  /** Taken off residents' screens (a mistake, or no longer true). SMS already sent can't be recalled. */
  withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every SMS in and out. Outbound rows double as the send queue: a worker picks up
 * `queued` rows whose next_attempt_at has passed (no Redis / separate queue needed).
 */
export const smsMessages = pgTable(
  'sms_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: integer('org_id')
      .notNull()
      .references(() => organizations.id),
    direction: smsDirection('direction').notNull(),
    phone: text('phone').notNull(),
    body: text('body').notNull(),
    provider: text('provider').notNull(),
    providerMsgId: text('provider_msg_id'),
    status: smsStatus('status').notNull(),
    // inbound
    parsedCommand: text('parsed_command'),
    parseStatus: smsParseStatus('parse_status'),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    handledBy: uuid('handled_by').references(() => users.id),
    relatedType: text('related_type'),
    relatedId: text('related_id'),
    // outbound
    broadcastId: integer('broadcast_id').references(() => broadcasts.id),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Gateways retry webhooks; the same provider message can only be stored once.
    uniqueIndex('sms_messages_provider_msg_uq')
      .on(t.provider, t.providerMsgId)
      .where(sql`${t.providerMsgId} is not null`),
    index('sms_messages_queue_idx').on(t.status, t.nextAttemptAt),
    index('sms_messages_phone_idx').on(t.phone, t.createdAt),
    index('sms_messages_org_dir_idx').on(t.orgId, t.direction, t.createdAt),
    index('sms_messages_broadcast_idx').on(t.broadcastId, t.status),
  ],
);

// ── Audit log ─────────────────────────────────────────────────────────────────────────────────
/** Append-only (enforced by a trigger in the migrations). Never store passwords or tokens here. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    orgId: integer('org_id').references(() => organizations.id),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_logs_org_created_idx').on(t.orgId, t.createdAt)],
);
