import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { and, eq } from 'drizzle-orm';
import {
  GatewayBatchPayloadSchema,
  GatewaySmsSchema,
  GatewayStatusPayloadSchema,
  GatewayWebhookSchema,
  PlainInboundSmsSchema,
  SmsHandledInputSchema,
  SmsLogQuerySchema,
  SmsSimulateInputSchema,
  type SmsInboxResponse,
  type SmsLogResponse,
  type SmsSimulateResponse,
} from '@barangay/shared';
import type { AppContext } from '../context';
import type { Env } from '../env';
import { auditFrom, writeAudit } from '../audit';
import { requireStaff } from '../auth/middleware';
import { helpRequests, smsMessages } from '../db/schema';
import { HttpError, isUuid, parseInput } from '../http';
import { loadInScope } from '../help/scope';
import { handleInboundSms, type InboundSms } from '../sms/inbound';
import { recordDeliveryReport } from '../sms/queue';
import { repliesTo, smsById, smsInbox, smsLog } from '../sms/staff';

/** Signed webhooks older or newer than this are refused (a captured request can't be replayed later). */
const SIGNATURE_WINDOW_S = 300;

/** Compares secrets in constant time, whatever their lengths. */
function sameSecret(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Only the gateway may post texts: it must carry the shared token (`?token=` or the
 * `X-Webhook-Token` header) or a valid signature (SMS Gateway for Android signs the raw body +
 * `X-Timestamp` with HMAC-SHA256 into `X-Signature`). With neither configured the webhook works
 * only outside production, for local testing.
 */
function verifyWebhook(env: Env): RequestHandler {
  return (req, _res, next) => {
    const token = env.SMS_WEBHOOK_TOKEN;
    const key = env.SMS_WEBHOOK_SIGNING_KEY;
    if (!token && !key) {
      if (env.NODE_ENV === 'production') {
        throw new HttpError(503, 'webhook_disabled', 'The SMS webhook is not configured');
      }
      return next();
    }
    if (token) {
      const given =
        typeof req.query.token === 'string' ? req.query.token : req.get('x-webhook-token');
      if (given && sameSecret(given, token)) return next();
    }
    if (key) {
      const signature = req.get('x-signature');
      const timestamp = req.get('x-timestamp');
      const age = Math.abs(Date.now() / 1000 - Number(timestamp));
      if (signature && timestamp && req.rawBody && age <= SIGNATURE_WINDOW_S) {
        const expected = createHmac('sha256', key)
          .update(Buffer.concat([req.rawBody, Buffer.from(timestamp)]))
          .digest('hex');
        if (sameSecret(signature.toLowerCase(), expected)) return next();
      }
    }
    throw new HttpError(401, 'unauthorized', 'Invalid webhook credentials');
  };
}

function receivedAt(value: string | null | undefined): Date | undefined {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? undefined : new Date(time);
}

type Parsed =
  | { kind: 'texts'; texts: InboundSms[] }
  | { kind: 'report'; providerMsgId: string; failed: boolean; reason?: string }
  | { kind: 'other' };

/** Reads either the gateway's envelope or the plain `{ from, message }` form. */
function readWebhook(body: unknown): Parsed {
  const envelope = GatewayWebhookSchema.safeParse(body);
  if (envelope.success) {
    const { event, id, payload } = envelope.data;
    const fromGateway = (message: unknown, fallbackId?: string): InboundSms => {
      const p = parseInput(GatewaySmsSchema, message);
      const from = p.sender ?? p.phoneNumber;
      if (!from) throw new HttpError(400, 'validation_error', 'The text has no sender');
      return {
        provider: 'android-gateway',
        providerMsgId: p.messageId ?? fallbackId ?? null,
        from,
        body: p.message,
        receivedAt: receivedAt(p.receivedAt),
      };
    };
    switch (event) {
      case 'sms:received':
        return {
          kind: 'texts',
          texts: [fromGateway(payload, id)],
        };
      case 'sms:batch:received':
        return {
          kind: 'texts',
          texts: parseInput(GatewayBatchPayloadSchema, payload).messages.flatMap((message) => {
            try {
              return [fromGateway(message)];
            } catch (error) {
              // The same batch would fail for ever: keep the readable ones.
              console.warn('SMS webhook: skipped an unusable text in a batch', String(error));
              return [];
            }
          }),
        };
      case 'sms:sent':
      case 'sms:delivered':
      case 'sms:failed': {
        const report = parseInput(GatewayStatusPayloadSchema, payload);
        return {
          kind: 'report',
          providerMsgId: report.messageId,
          failed: event === 'sms:failed',
          reason: report.reason,
        };
      }
      default:
        // system:ping, mms:received, … — acknowledged so the phone doesn't keep retrying.
        return { kind: 'other' };
    }
  }
  const plain = parseInput(PlainInboundSmsSchema, body);
  return {
    kind: 'texts',
    texts: [
      {
        provider: 'webhook',
        providerMsgId: plain.id ?? null,
        from: plain.from,
        body: plain.message,
        receivedAt: receivedAt(plain.receivedAt),
      },
    ],
  };
}

export function smsRouter(ctx: AppContext): Router {
  const router = Router();
  // Development, tests, and the public demo (whose texts never leave the server).
  const canSimulate = ctx.env.NODE_ENV !== 'production' || ctx.env.DEMO_MODE;

  // ── Gateway webhooks: one handler for both URLs, dispatched by event ──
  router.post(
    ['/webhooks/sms/inbound', '/webhooks/sms/status'],
    verifyWebhook(ctx.env),
    async (req, res) => {
      const parsed = readWebhook(req.body);
      if (parsed.kind === 'report') {
        await recordDeliveryReport(ctx.db, { provider: 'android-gateway', ...parsed });
        return void res.json({ ok: true });
      }
      if (parsed.kind === 'other') return void res.json({ ok: true, ignored: true });
      let duplicates = 0;
      for (const text of parsed.texts) {
        const result = await handleInboundSms(ctx, text);
        if (result.duplicate) duplicates++;
      }
      res.json({ ok: true, received: parsed.texts.length, duplicates });
    },
  );

  // ── Staff: texts nobody could read ──
  router.get('/sms/inbox', requireStaff(), async (req, res) => {
    const body: SmsInboxResponse = {
      items: await smsInbox(ctx.db, req.staff!.orgId),
      canSimulate: canSimulate && req.staff!.role === 'admin',
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.post('/sms/:id/handled', requireStaff(), async (req, res) => {
    const staff = req.staff!;
    const id = String(req.params.id);
    if (!isUuid(id)) throw new HttpError(400, 'bad_id', 'Invalid id');
    const input = parseInput(SmsHandledInputSchema, req.body ?? {});
    const helpRequestId = input.helpRequestId ?? null;

    await ctx.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.id, id),
            eq(smsMessages.orgId, staff.orgId),
            eq(smsMessages.direction, 'in'),
          ),
        );
      if (!row) throw new HttpError(404, 'not_found', 'Text not found');
      if (row.handledAt) return; // someone else got there first — fine
      if (helpRequestId) {
        // The request may still be on its way from the responder's outbox; link it anyway.
        const [saved] = await tx
          .select({ id: helpRequests.id })
          .from(helpRequests)
          .where(eq(helpRequests.id, helpRequestId));
        if (saved && !(await loadInScope(tx, staff, helpRequestId)))
          throw new HttpError(404, 'not_found', 'Request not found');
      }
      await tx
        .update(smsMessages)
        .set({
          handledAt: new Date(),
          handledBy: staff.id,
          relatedType: helpRequestId ? 'help_request' : row.relatedType,
          relatedId: helpRequestId ?? row.relatedId,
        })
        .where(eq(smsMessages.id, id));
      await writeAudit(tx, {
        ...auditFrom(req),
        action: 'sms.handled',
        entityType: 'sms_message',
        entityId: id,
        after: { helpRequestId },
      });
    });
    const message = await smsById(ctx.db, staff.orgId, id);
    res.json(message);
  });

  // ── Admins: the full log ──
  router.get('/sms/messages', requireStaff('admin'), async (req, res) => {
    const query = parseInput(SmsLogQuerySchema, req.query);
    const body: SmsLogResponse = {
      items: await smsLog(ctx.db, req.staff!.orgId, query),
      canSimulate,
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  // ── Development only: type a text as if a phone had sent it ──
  router.post('/sms/simulate', requireStaff('admin'), async (req, res) => {
    if (!canSimulate) throw new HttpError(404, 'not_found', 'Not found');
    const input = parseInput(SmsSimulateInputSchema, req.body);
    const result = await handleInboundSms(ctx, {
      provider: 'simulator',
      providerMsgId: null,
      from: input.from,
      body: input.message,
    });
    if (result.duplicate) throw new HttpError(409, 'duplicate', 'Already handled');
    const orgId = req.staff!.orgId;
    const body: SmsSimulateResponse = {
      message: (await smsById(ctx.db, orgId, result.messageId))!,
      replies: await repliesTo(ctx.db, orgId, result.messageId),
    };
    res.json(body);
  });

  return router;
}
