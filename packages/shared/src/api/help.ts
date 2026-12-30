import { z } from 'zod';
import { HELP_REQUEST_STATUSES, HELP_REQUEST_TYPES } from '../constants';
import { PhoneSchema } from './common';

/**
 * Help requests (DESIGN §4, §7). The phone creates the UUID, so a request sent twice — retry,
 * double tap, lost response — is stored once. Registration is NOT required: an emergency never
 * waits behind a form. An unregistered phone is known only by its device token.
 */

export const MAX_PEOPLE = 500;

export const HelpRequestInputSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(HELP_REQUEST_TYPES),
    peopleCount: z.number().int().min(1).max(MAX_PEOPLE),
    barangayId: z.number().int().positive(),
    landmark: z.string().trim().max(200).nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    /** Capped, never refused: a phone unsure where it is must still be able to ask for help. */
    accuracyM: z
      .number()
      .min(0)
      .transform((meters) => Math.min(meters, 100_000))
      .nullable(),
    notes: z.string().trim().max(300).nullable(),
    reporterName: z.string().trim().max(80).nullable(),
    reporterPhone: PhoneSchema.nullable(),
    /** When the person pressed Send (phone clock). */
    at: z.iso.datetime(),
  })
  .refine((v) => (v.lat === null) === (v.lng === null), {
    message: 'lat and lng go together',
    path: ['lng'],
  });
export type HelpRequestInput = z.input<typeof HelpRequestInputSchema>;

/** The person who asked for help cancels it ("we're OK now"). Only before anyone is on the way. */
export const HelpRequestCancelSchema = z.object({
  /** Client UUID of this cancellation — a retry is recognised as the same one. */
  eventId: z.uuid(),
  helpRequestId: z.uuid(),
  at: z.iso.datetime(),
});
export type HelpRequestCancel = z.infer<typeof HelpRequestCancelSchema>;

/** What the requester's phone is told about its own requests (no internal notes, no staff names). */
export const ResidentHelpRequestSchema = z.object({
  id: z.uuid(),
  refCode: z.number().int(),
  type: z.enum(HELP_REQUEST_TYPES),
  status: z.enum(HELP_REQUEST_STATUSES),
  acknowledgedAt: z.iso.datetime().nullable(),
  /** When a responder set out. An older server leaves it out. */
  enRouteAt: z.iso.datetime().nullable().optional(),
  resolvedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type ResidentHelpRequest = z.infer<typeof ResidentHelpRequestSchema>;

/**
 * `GET /sync/pull?since=<cursor>` — what changed for this phone since its last pull.
 * The cursor is opaque to the phone: store it and send it back.
 */
export const SyncPullResponseSchema = z.object({
  helpRequests: z.array(ResidentHelpRequestSchema),
  cursor: z.string(),
  serverTime: z.iso.datetime(),
});
export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;

/** Possible-duplicate window (DESIGN §7): same type within ~100 m and 30 minutes, or same phone. */
export const DUPLICATE_WINDOW_MINUTES = 30;
export const DUPLICATE_RADIUS_KM = 0.1;
