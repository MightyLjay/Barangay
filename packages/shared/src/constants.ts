/**
 * Domain vocabulary shared by the web app, the API, and the SMS parser.
 * Keep these in sync with docs/DESIGN.md §4. These strings are stored in the database
 * (as Postgres enums), so treat them as permanent once real data exists.
 */

/** Staff roles. Residents are not "users" — they are identified by a device token. */
export const STAFF_ROLES = ['admin', 'responder'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ORG_TYPES = ['lgu', 'ngo'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export const INCIDENT_TYPES = [
  'typhoon',
  'flood',
  'earthquake',
  'fire',
  'landslide',
  'other',
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const INCIDENT_STATUSES = ['active', 'closed'] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const HELP_REQUEST_TYPES = ['rescue', 'medical', 'food_water', 'shelter', 'other'] as const;
export type HelpRequestType = (typeof HELP_REQUEST_TYPES)[number];

/**
 * How soon each need can cost a life. "Other" comes before shelter and food: it holds the texts
 * whose words the system could not read, so it may be anything.
 */
export const NEED_RANK: Record<HelpRequestType, number> = {
  rescue: 0,
  medical: 1,
  other: 2,
  shelter: 3,
  food_water: 4,
};

/**
 * Help request status is a forward-only state machine (DESIGN §7):
 * new → acknowledged → en_route → resolved. `cancelled` is a side exit.
 * The array order is the progress order.
 */
export const HELP_REQUEST_STATUSES = [
  'new',
  'acknowledged',
  'en_route',
  'resolved',
  'cancelled',
] as const;
export type HelpRequestStatus = (typeof HELP_REQUEST_STATUSES)[number];

/** Statuses that still need someone to act. */
export const OPEN_HELP_STATUSES = [
  'new',
  'acknowledged',
  'en_route',
] as const satisfies readonly HelpRequestStatus[];

/** Statuses staff can set. `cancelled` = closed without help (false alarm, already rescued…). */
export const STAFF_SETTABLE_STATUSES = [
  'acknowledged',
  'en_route',
  'resolved',
  'cancelled',
] as const satisfies readonly HelpRequestStatus[];

/** Who wrote an entry in a request's history. */
export const EVENT_ACTORS = ['staff', 'resident', 'system'] as const;
export type EventActor = (typeof EVENT_ACTORS)[number];

export const CHECK_IN_STATUSES = ['safe', 'evacuated'] as const;
export type CheckInStatus = (typeof CHECK_IN_STATUSES)[number];

export const AGE_GROUPS = ['child', 'adult', 'senior'] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export const FACILITY_KINDS = ['evacuation_center', 'relief_point'] as const;
export type FacilityKind = (typeof FACILITY_KINDS)[number];

export const FACILITY_STATUSES = ['open', 'full', 'closed'] as const;
export type FacilityStatus = (typeof FACILITY_STATUSES)[number];

/**
 * A photo on a help request (DESIGN §7): made small on the phone (longest side PHOTO_MAX_EDGE,
 * JPEG, about 100 KB) and sent after the request itself. The server refuses anything bigger than
 * PHOTO_MAX_BYTES, so one photo can't cost a weak connection much.
 */
export const PHOTO_MAX_EDGE = 1024;
export const PHOTO_MAX_BYTES = 200_000;
export const PHOTO_MIME = 'image/jpeg';

/** PAGASA's Tropical Cyclone Wind Signal levels, as the LGU relays them for its area. */
export const WIND_SIGNALS = [1, 2, 3, 4, 5] as const;
export type WindSignal = (typeof WIND_SIGNALS)[number];

/** Relief supplies a center or relief point can report, each with a rough level (no counts). */
export const SUPPLY_ITEMS = [
  'water',
  'food_packs',
  'rice',
  'hygiene_kits',
  'medicine',
  'blankets',
  'baby_supplies',
] as const;
export type SupplyItem = (typeof SUPPLY_ITEMS)[number];

export const SUPPLY_LEVELS = ['plenty', 'low', 'out'] as const;
export type SupplyLevel = (typeof SUPPLY_LEVELS)[number];

/** Where a record came from. */
export const RECORD_SOURCES = ['app', 'sms', 'staff'] as const;
export type RecordSource = (typeof RECORD_SOURCES)[number];

/** Text messages (DESIGN §6). Outbound rows go queued → sending → sent, or failed after retries. */
export const SMS_DIRECTIONS = ['in', 'out'] as const;
export type SmsDirection = (typeof SMS_DIRECTIONS)[number];
export const SMS_STATUSES = ['received', 'queued', 'sending', 'sent', 'failed'] as const;
export type SmsStatus = (typeof SMS_STATUSES)[number];
/** ok = a command was read; failed = no command (goes to the staff inbox); ignored = not from a mobile. */
export const SMS_PARSE_STATUSES = ['ok', 'failed', 'ignored'] as const;
export type SmsParseStatus = (typeof SMS_PARSE_STATUSES)[number];

/**
 * Languages. `tl` = Tagalog/Filipino, `ceb` = Cebuano/Bisaya (third language still to be
 * confirmed — see docs/PROGRESS.md Q4). UI_LANGUAGES are the ones with finished translations.
 */
export const LANGUAGES = ['en', 'tl', 'ceb'] as const;
export type Language = (typeof LANGUAGES)[number];
export const UI_LANGUAGES = ['en', 'tl'] as const satisfies readonly Language[];
export type UiLanguage = (typeof UI_LANGUAGES)[number];

export const API_PREFIX = '/api/v1';

/** Bump when the privacy notice text changes; residents are asked to accept the new version. */
export const PRIVACY_NOTICE_VERSION = '2026-12-v3';
