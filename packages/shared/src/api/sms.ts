import { z } from 'zod';
import { SMS_DIRECTIONS, SMS_PARSE_STATUSES, SMS_STATUSES } from '../constants';
import { PhoneSchema } from './common';

/**
 * Text messages (DESIGN §2, §6). Residents with no data text the LGU's number; the gateway phone
 * (SMS Gateway for Android) forwards each text to our webhook, and replies go back out through a
 * queue in the `sms_messages` table.
 */

// ── Webhook (gateway → API) ───────────────────────────────────────────────────────────────────

/**
 * One received text in the gateway's format (`sms:received`). Older app versions send `phoneNumber`.
 * Read loosely (a very long text is cut when it is saved): refusing one would lose a call for help.
 */
export const GatewaySmsSchema = z.object({
  messageId: z.string().max(200).nullish(),
  message: z.string(),
  sender: z.string().max(40).nullish(),
  phoneNumber: z.string().max(40).nullish(),
  receivedAt: z.string().max(64).nullish(),
});

/** The envelope SMS Gateway for Android posts for every event. */
export const GatewayWebhookSchema = z.object({
  event: z.string().max(64),
  id: z.string().max(200).optional(),
  payload: z.unknown(),
});
/** Each message is read on its own, so one bad text doesn't refuse the others. */
export const GatewayBatchPayloadSchema = z.object({ messages: z.array(z.unknown()).max(1000) });
/** `sms:sent` / `sms:delivered` / `sms:failed` for a reply we sent. */
export const GatewayStatusPayloadSchema = z.object({
  messageId: z.string().max(200),
  reason: z.string().max(500).optional(),
});

/** A plain form other gateways (and the test suite) can use: `{ from, message, id? }`. */
export const PlainInboundSmsSchema = z.object({
  from: z.string().max(40),
  message: z.string(),
  id: z.string().max(200).optional(),
  receivedAt: z.string().max(64).optional(),
});

// ── Staff ─────────────────────────────────────────────────────────────────────────────────────

/** A text as staff see it. Contains a phone number: staff only. */
export const SmsMessageSchema = z.object({
  id: z.uuid(),
  direction: z.enum(SMS_DIRECTIONS),
  phone: z.string(),
  body: z.string(),
  status: z.enum(SMS_STATUSES),
  /** The command read from an incoming text (HELP, SAFE…), null when none was found. */
  parsedCommand: z.string().nullable(),
  parseStatus: z.enum(SMS_PARSE_STATUSES).nullable(),
  /** No command, but a help word appears in it: shown first in the inbox. */
  mentionsHelp: z.boolean(),
  handledAt: z.iso.datetime().nullable(),
  handledByName: z.string().nullable(),
  /** The help request this text created or was linked to. */
  helpRequestId: z.uuid().nullable(),
  helpRequestRef: z.number().int().nullable(),
  attempts: z.number().int(),
  error: z.string().nullable(),
  createdAt: z.iso.datetime(),
  sentAt: z.iso.datetime().nullable(),
});
export type SmsMessage = z.infer<typeof SmsMessageSchema>;

/** `GET /sms/inbox` — texts no command could be read from, waiting for a person. */
export const SmsInboxResponseSchema = z.object({
  items: z.array(SmsMessageSchema),
  /** Development only: admins may type a test text instead of using a real phone. */
  canSimulate: z.boolean(),
});
export type SmsInboxResponse = z.infer<typeof SmsInboxResponseSchema>;

/** `POST /sms/:id/handled` — optionally pointing at the request someone made from it. */
export const SmsHandledInputSchema = z.object({
  helpRequestId: z.uuid().nullable().optional(),
});
export type SmsHandledInput = z.infer<typeof SmsHandledInputSchema>;

export const SMS_LOG_PAGE_SIZE = 50;

/** `GET /sms/messages?before=&phone=` — every text in and out, newest first (admins). */
export const SmsLogQuerySchema = z.object({
  /** The id of the last text already shown: the next page starts after it. */
  before: z.uuid().optional(),
  phone: PhoneSchema.optional(),
});
export const SmsLogResponseSchema = z.object({
  items: z.array(SmsMessageSchema),
  canSimulate: z.boolean(),
});
export type SmsLogResponse = z.infer<typeof SmsLogResponseSchema>;

/**
 * `GET /help-requests/:id/texts` — the text conversation behind a request, oldest first: the
 * texts it came from, the system's replies to them, and staff replies. `phone` is the number a
 * reply goes to (null: nobody to text back).
 */
export const HelpRequestTextsResponseSchema = z.object({
  items: z.array(SmsMessageSchema),
  phone: z.string().nullable(),
});
export type HelpRequestTextsResponse = z.infer<typeof HelpRequestTextsResponseSchema>;

/** Longest staff reply: two text messages' worth. */
export const STAFF_TEXT_MAX = 300;

/** `POST /help-requests/:id/texts` — a responder texts the person back. */
export const StaffTextInputSchema = z.object({
  body: z.string().trim().min(1).max(STAFF_TEXT_MAX),
});
export type StaffTextInput = z.infer<typeof StaffTextInputSchema>;

/** `POST /sms/simulate` (development only) — handle a typed text as if a phone had sent it. */
export const SmsSimulateInputSchema = z.object({
  from: PhoneSchema,
  message: z.string().trim().min(1).max(480),
});
export type SmsSimulateInput = z.infer<typeof SmsSimulateInputSchema>;
export const SmsSimulateResponseSchema = z.object({
  message: SmsMessageSchema,
  replies: z.array(SmsMessageSchema),
});
export type SmsSimulateResponse = z.infer<typeof SmsSimulateResponseSchema>;
