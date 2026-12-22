import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  HelpRequestInputSchema,
  HelpRequestListQuerySchema,
  MergeRequestSchema,
  StaffEventInputSchema,
  StaffTextInputSchema,
  type HelpRequestDetail,
  type HelpRequestListResponse,
  type HelpRequestTextsResponse,
} from '@barangay/shared';
import type { AppContext } from '../context';
import { requireStaff } from '../auth/middleware';
import { writeAudit, auditFrom } from '../audit';
import { HttpError, parseInput } from '../http';
import { applyStaffEvent, logHelpRequest } from '../help/actions';
import { dismissPossibleDuplicate, mergeHelpRequests } from '../help/merge';
import { getHelpRequestDetail, listHelpRequests } from '../help/staff';
import { eq } from 'drizzle-orm';
import { helpRequestPhotos } from '../db/schema';
import type { OpOutcome } from '../sync/types';
import { queueSms, repliesInLastHour } from '../sms/queue';
import { countTextsWaiting, requestThread } from '../sms/staff';

/** Texts (automatic replies included) one number may get in an hour before staff replies wait. */
const STAFF_TEXTS_PER_HOUR = 10;

/** Op rejection reason → HTTP status, for the REST versions of the responder ops. */
const REJECTION_STATUS: Record<string, number> = {
  invalid: 400,
  reason_required: 400,
  unknown_barangay: 400,
  out_of_scope: 403,
  not_found: 404,
  id_conflict: 409,
  conflict: 409,
};

function throwIfRejected(outcome: OpOutcome) {
  if (outcome.status !== 'rejected') return;
  const reason = outcome.reason ?? 'invalid';
  throw new HttpError(REJECTION_STATUS[reason] ?? 400, reason, `Request refused: ${reason}`);
}

function uuidParam(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new HttpError(404, 'not_found', 'Request not found');
  return parsed.data;
}

/**
 * Help requests for staff (DESIGN §5). Responders see and act on their barangays only.
 * The phone uses the outbox ops for status changes so they work offline; these REST versions
 * serve the dashboard and anything that is online anyway.
 */
export function helpRequestsRouter(ctx: AppContext): Router {
  const router = Router();
  router.use('/help-requests', requireStaff());

  router.get('/help-requests', async (req, res) => {
    const { since } = parseInput(HelpRequestListQuerySchema, req.query);
    const body: HelpRequestListResponse = {
      ...(await listHelpRequests(ctx.db, req.staff!, since)),
      textsWaiting: await countTextsWaiting(ctx.db, req.staff!.orgId),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.get('/help-requests/:id', async (req, res) => {
    const detail = await getHelpRequestDetail(ctx.db, req.staff!, uuidParam(req.params.id));
    if (!detail) throw new HttpError(404, 'not_found', 'Request not found');
    res.set('Cache-Control', 'no-store').json(detail satisfies HelpRequestDetail);
  });

  router.post('/help-requests', async (req, res) => {
    const input = parseInput(HelpRequestInputSchema, req.body);
    const outcome = await logHelpRequest(ctx, req.staff!, input);
    throwIfRejected(outcome);
    const detail = await getHelpRequestDetail(ctx.db, req.staff!, input.id);
    res.status(outcome.status === 'applied' ? 201 : 200).json(detail);
  });

  router.post('/help-requests/:id/events', async (req, res) => {
    const id = uuidParam(req.params.id);
    const input = parseInput(StaffEventInputSchema, { ...req.body, helpRequestId: id });
    const outcome = await applyStaffEvent(ctx, req.staff!, input);
    throwIfRejected(outcome);
    res.json(await getHelpRequestDetail(ctx.db, req.staff!, id));
  });

  router.post('/help-requests/:id/merge', async (req, res) => {
    const id = uuidParam(req.params.id);
    const { intoId } = parseInput(MergeRequestSchema, req.body);
    const outcome = await mergeHelpRequests(ctx.db, req.staff!, id, intoId);
    if (!outcome.ok) throw new HttpError(outcome.status, outcome.code, outcome.message);
    await writeAudit(ctx.db, {
      ...auditFrom(req),
      action: 'help_request.merge',
      entityType: 'help_request',
      entityId: id,
      after: { duplicateOf: intoId },
    });
    res.json(await getHelpRequestDetail(ctx.db, req.staff!, intoId));
  });

  /** The photo the resident's phone sent with a request (only for staff who may see the request). */
  router.get('/help-requests/:id/photo', async (req, res) => {
    const id = uuidParam(req.params.id);
    const detail = await getHelpRequestDetail(ctx.db, req.staff!, id);
    if (!detail) throw new HttpError(404, 'not_found', 'Request not found');
    const [photo] = await ctx.db
      .select()
      .from(helpRequestPhotos)
      .where(eq(helpRequestPhotos.helpRequestId, id));
    if (!photo) throw new HttpError(404, 'not_found', 'This request has no photo');
    // Personal data: never kept by a shared cache.
    res.set('Cache-Control', 'private, no-store').type(photo.mime).send(photo.bytes);
  });

  // ── The text conversation behind a request, and texting the person back ──

  /** The request (in this person's barangays) and the number a reply would go to. */
  async function threadFor(req: Request) {
    const id = uuidParam(req.params.id);
    const detail = await getHelpRequestDetail(ctx.db, req.staff!, id);
    if (!detail) throw new HttpError(404, 'not_found', 'Request not found');
    const items = await requestThread(ctx.db, req.staff!.orgId, id);
    const phone =
      detail.request.reporterPhone ?? items.find((m) => m.direction === 'in')?.phone ?? null;
    return { id, items, phone };
  }

  router.get('/help-requests/:id/texts', async (req, res) => {
    const { items, phone } = await threadFor(req);
    res.set('Cache-Control', 'no-store').json({ items, phone } satisfies HelpRequestTextsResponse);
  });

  router.post('/help-requests/:id/texts', async (req, res) => {
    const { body } = parseInput(StaffTextInputSchema, req.body);
    const { id, phone } = await threadFor(req);
    if (!phone) throw new HttpError(409, 'no_phone', 'Nobody to text back on this request');
    const staff = req.staff!;
    // A cap like the one on automatic replies: a number can't be flooded (or cost the LGU).
    if (
      (await repliesInLastHour(ctx.db, staff.orgId, phone, 'help_request')) >= STAFF_TEXTS_PER_HOUR
    ) {
      throw new HttpError(429, 'too_many_texts', 'Too many texts to this number this hour');
    }
    await ctx.db.transaction(async (tx) => {
      const sms = await queueSms(tx, {
        orgId: staff.orgId,
        phone,
        body,
        provider: ctx.env.SMS_PROVIDER,
        relatedType: 'help_request',
        relatedId: id,
      });
      await writeAudit(tx, {
        ...auditFrom(req),
        action: 'help_request.text',
        entityType: 'help_request',
        entityId: id,
        after: { smsId: sms.id, length: body.length },
      });
    });
    const { items } = await threadFor(req);
    res.status(201).json({ items, phone } satisfies HelpRequestTextsResponse);
  });

  router.post('/help-requests/:id/not-duplicate', async (req, res) => {
    const id = uuidParam(req.params.id);
    if (!(await dismissPossibleDuplicate(ctx.db, req.staff!, id))) {
      throw new HttpError(404, 'not_found', 'Request not found');
    }
    res.json(await getHelpRequestDetail(ctx.db, req.staff!, id));
  });

  return router;
}
