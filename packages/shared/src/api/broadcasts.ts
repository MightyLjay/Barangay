import { z } from 'zod';

/**
 * Broadcasts (DESIGN §5): short operational alerts from the LGU — "Covered court FULL, go to
 * San Isidro ES", "Relief at 2 PM, bring ID". Not a copy of the national cell broadcasts (DESIGN §2).
 * Every alert shows in the app (it travels with `/bootstrap`, so it is there offline); it can also
 * go by SMS to numbers registered for alerts.
 */

/** Three GSM-7 SMS. Longer alerts get skimmed, cost more, and arrive in pieces on old phones. */
export const BROADCAST_MAX_LENGTH = 450;
/** How long an alert stays on residents' home screens. */
export const ALERT_VISIBLE_HOURS = 72;
/** Most alerts sent to phones in `/bootstrap`: this many per barangay, and for everyone. */
export const ALERTS_IN_BOOTSTRAP = 5;

const body = z.string().trim().min(1).max(BROADCAST_MAX_LENGTH);

export const BroadcastInputSchema = z.object({
  bodyEn: body,
  /** Optional Tagalog version; Tagalog-language residents get it. */
  bodyTl: z
    .string()
    .trim()
    .max(BROADCAST_MAX_LENGTH)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  /** Empty = the whole organization. */
  targetBarangayIds: z.array(z.number().int().positive()).max(1000),
  sendSms: z.boolean(),
});
export type BroadcastInput = z.input<typeof BroadcastInputSchema>;

/**
 * `POST /broadcasts`. The browser makes `sendId` when the preview is shown, so pressing Send again
 * after a lost answer returns the alert that already went out instead of texting everyone twice.
 */
export const SendBroadcastSchema = BroadcastInputSchema.extend({ sendId: z.uuid().optional() });
export type SendBroadcastInput = z.input<typeof SendBroadcastSchema>;

/** One language's SMS exactly as it will be sent, and what it costs. */
export const SmsTextPreviewSchema = z.object({
  text: z.string(),
  length: z.number().int(),
  segments: z.number().int(),
  /** Characters SMS can't carry cheaply (curly quotes, emoji) were replaced. */
  changed: z.boolean(),
});
export type SmsTextPreview = z.infer<typeof SmsTextPreviewSchema>;

/** `POST /broadcasts/preview` — who would get it and what it would cost, before anything is sent. */
export const BroadcastPreviewSchema = z.object({
  recipients: z.number().int(),
  byLanguage: z.object({ en: z.number().int(), tl: z.number().int() }),
  sms: z.object({ en: SmsTextPreviewSchema, tl: SmsTextPreviewSchema.nullable() }),
  totalSegments: z.number().int(),
  /** Null until SMS_COST_PER_SEGMENT is set on the server. */
  costPerSegment: z.number().nullable(),
  estimatedCost: z.number().nullable(),
});
export type BroadcastPreview = z.infer<typeof BroadcastPreviewSchema>;

/** An alert as residents' phones get it (public: no names, no numbers). */
export const AlertSchema = z.object({
  id: z.number().int(),
  bodyEn: z.string(),
  bodyTl: z.string().nullable(),
  /** Empty = everyone. */
  targetBarangayIds: z.array(z.number().int()),
  createdAt: z.iso.datetime(),
});
export type Alert = z.infer<typeof AlertSchema>;

/** An alert as staff see it, with how the SMS went. */
export const BroadcastSchema = AlertSchema.extend({
  incidentId: z.number().int().nullable(),
  sendSms: z.boolean(),
  recipientCount: z.number().int(),
  segmentCount: z.number().int(),
  createdByName: z.string().nullable(),
  withdrawnAt: z.iso.datetime().nullable(),
  delivery: z.object({
    queued: z.number().int(),
    sent: z.number().int(),
    failed: z.number().int(),
  }),
});
export type Broadcast = z.infer<typeof BroadcastSchema>;

/** `GET /broadcasts` — the 50 most recent. */
export const BroadcastListResponseSchema = z.object({ items: z.array(BroadcastSchema) });
export type BroadcastListResponse = z.infer<typeof BroadcastListResponseSchema>;
