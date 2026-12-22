import { z } from 'zod';
import {
  EVENT_ACTORS,
  HELP_REQUEST_STATUSES,
  HELP_REQUEST_TYPES,
  RECORD_SOURCES,
  STAFF_SETTABLE_STATUSES,
} from '../constants';

/**
 * The responder's side of help requests (DESIGN §5, §7). Responders see only requests in their
 * assigned barangays; admins see the whole organization.
 */

/** A help request as staff see it — includes contact details, so only ever sent to staff. */
export const StaffHelpRequestSchema = z.object({
  id: z.uuid(),
  refCode: z.number().int(),
  incidentId: z.number().int().nullable(),
  type: z.enum(HELP_REQUEST_TYPES),
  status: z.enum(HELP_REQUEST_STATUSES),
  peopleCount: z.number().int(),
  barangayId: z.number().int().nullable(),
  landmark: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  accuracyM: z.number().nullable(),
  notes: z.string().nullable(),
  reporterName: z.string().nullable(),
  reporterPhone: z.string().nullable(),
  source: z.enum(RECORD_SOURCES),
  /** False for texts from numbers nobody has registered. */
  verified: z.boolean(),
  assignedTo: z.uuid().nullable(),
  assignedToName: z.string().nullable(),
  /** Merged into this request (hidden from lists; follows its status). */
  duplicateOf: z.uuid().nullable(),
  /** The server thinks this may be the same emergency as another open request. */
  possibleDuplicateOf: z.uuid().nullable(),
  possibleDuplicateRef: z.number().int().nullable(),
  /** The requester tried to cancel after responders were on the way. */
  cancelRequested: z.boolean(),
  /** The resident's phone sent a photo with it (`GET /help-requests/:id/photo`). Older copies saved
   *  on phones have no flag: read them as no photo. */
  hasPhoto: z.boolean().default(false),
  clientCreatedAt: z.iso.datetime(),
  receivedAt: z.iso.datetime(),
  acknowledgedAt: z.iso.datetime().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type StaffHelpRequest = z.infer<typeof StaffHelpRequestSchema>;

/** One line of a request's timeline. */
export const HelpRequestEventSchema = z.object({
  id: z.uuid(),
  /** created, status, note, merged, merged_in, not_duplicate, cancel_requested, status_superseded */
  kind: z.string(),
  fromStatus: z.enum(HELP_REQUEST_STATUSES).nullable(),
  toStatus: z.enum(HELP_REQUEST_STATUSES).nullable(),
  note: z.string().nullable(),
  actor: z.enum(EVENT_ACTORS),
  /** Staff member's name; residents stay anonymous here. */
  actorName: z.string().nullable(),
  at: z.iso.datetime(),
});
export type HelpRequestEvent = z.infer<typeof HelpRequestEventSchema>;

export const HelpRequestDetailSchema = z.object({
  request: StaffHelpRequestSchema,
  events: z.array(HelpRequestEventSchema),
  /** Requests merged into this one. A photo stays with the request it was sent with. */
  duplicates: z.array(
    z.object({ id: z.uuid(), refCode: z.number().int(), hasPhoto: z.boolean().default(false) }),
  ),
});
export type HelpRequestDetail = z.infer<typeof HelpRequestDetailSchema>;

/**
 * `GET /help-requests` — without `since`: everything open plus what closed in the last 7 days.
 * With `since` (the previous `cursor`, an opaque string): everything changed since, whatever its
 * status, so an offline copy can be kept up to date with tiny responses.
 */
export const HelpRequestListQuerySchema = z.object({
  since: z.string().max(200).optional(),
});
export const HelpRequestListResponseSchema = z.object({
  items: z.array(StaffHelpRequestSchema),
  cursor: z.string(),
  /**
   * The cursor no longer fits (the person's barangays or role changed): these items are the full
   * list again, and the phone must replace its copy instead of adding to it.
   */
  reset: z.boolean().optional(),
  /**
   * Texted requests that named their barangay after the last refresh, and it isn't one of this
   * person's: the phone takes them off its list.
   */
  gone: z.array(z.uuid()).optional(),
  /** More changes are waiting: ask again at once with the new cursor. */
  more: z.boolean().optional(),
  serverTime: z.iso.datetime(),
  /** Texts no command could be read from, still waiting for a person (the SMS inbox). */
  textsWaiting: z.number().int().optional(),
});
export type HelpRequestListResponse = z.infer<typeof HelpRequestListResponseSchema>;

/**
 * A responder's status change or note — `help_request.event` op (works offline) or
 * `POST /help-requests/:id/events`. The phone makes `eventId`, so a retry is stored once.
 */
export const StaffEventInputSchema = z
  .object({
    eventId: z.uuid(),
    helpRequestId: z.uuid(),
    kind: z.enum(['status', 'note']),
    toStatus: z.enum(STAFF_SETTABLE_STATUSES).nullable(),
    note: z.string().trim().max(500).nullable(),
    at: z.iso.datetime(),
  })
  .refine((v) => (v.kind === 'status' ? v.toStatus !== null : Boolean(v.note)), {
    message: 'A status change needs toStatus; a note needs text',
    path: ['toStatus'],
  });
export type StaffEventInput = z.input<typeof StaffEventInputSchema>;

export const MergeRequestSchema = z.object({ intoId: z.uuid() });
export type MergeRequest = z.infer<typeof MergeRequestSchema>;
