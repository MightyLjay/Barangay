import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { and, desc, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import {
  SyncPushRequestSchema,
  type SyncOpResult,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@barangay/shared';
import type { AppContext } from '../context';
import { describeError, isBadValue } from '../db/errors';
import { helpRequests } from '../db/schema';
import { departures } from '../help/departures';
import { HttpError, isUuid, parseInput } from '../http';
import { toResidentHelpRequest } from '../mappers';
import { helpRequestCancel, helpRequestCreate } from '../sync/help-ops';
import { callerKey, HelpRequestLimits } from '../sync/limits';
import { checkInCreate, residentUpsert } from '../sync/resident-ops';
import { helpRequestEvent, helpRequestLog } from '../sync/staff-ops';
import { rejected, type OpContext, type OpHandler, type OpOutcome } from '../sync/types';

/** Op type → handler. */
export const OP_HANDLERS: Record<string, OpHandler> = {
  'resident.upsert': residentUpsert,
  'check_in.create': checkInCreate,
  'help_request.create': helpRequestCreate,
  'help_request.cancel': helpRequestCancel,
  // Responders (signed-in staff)
  'help_request.event': helpRequestEvent,
  'help_request.log': helpRequestLog,
};

/**
 * The pull cursor overlaps the previous pull a little, so a change committed by a transaction
 * that started before our query (but finished after it) is never skipped. Repeats are harmless:
 * the phone upserts by id.
 */
const PULL_OVERLAP_MS = 2 * 60 * 1000;
const PULL_LIMIT = 50;
const PullQuerySchema = z.object({ since: z.iso.datetime().optional() });

function parseDeviceClaim(header: string | undefined) {
  if (!header) return null;
  const [id, secret] = header.split('.');
  if (!id || !secret || !isUuid(id) || secret.length < 20) return null;
  return { id: id.toLowerCase(), secret };
}

/**
 * The phone's outbox lands here (DESIGN §7). Ops run in order, one at a time, so a
 * registration earlier in the batch is in place before the check-ins that follow it.
 */
export function syncRouter(ctx: AppContext): Router {
  const router = Router();

  // Per phone or staff member. Generous: a phone that was offline for a day may flush several
  // batches in a row, but a stuck retry loop gets slowed down. Phones the server doesn't know
  // (their first message) are counted together per address, and a carrier has many behind one.
  const pushLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: (req) => {
      if (ctx.env.NODE_ENV === 'test') return 10_000;
      if (req.resident || req.staff) return 30;
      return ctx.env.LIMIT_PER_ADDRESS ? 300 : 100_000;
    },
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: callerKey,
    message: { error: 'too_many_requests', message: 'Too many sync requests. Try again shortly.' },
  });

  const limits = new HelpRequestLimits(ctx.env);

  router.post('/sync/push', pushLimiter, async (req, res) => {
    const { ops } = parseInput(SyncPushRequestSchema, req.body);
    const deviceClaim = parseDeviceClaim(req.get('x-device-token'));
    if (!req.staff && !req.resident && !deviceClaim) {
      throw new HttpError(401, 'unknown_device', 'This phone is not registered yet');
    }

    const oc: OpContext = {
      ctx,
      req,
      staff: req.staff ?? null,
      resident: req.resident ?? null,
      deviceClaim,
      limits,
    };
    const results: SyncOpResult[] = [];
    for (const op of ops) {
      const handler = OP_HANDLERS[op.type];
      let outcome: OpOutcome;
      try {
        outcome = handler ? await handler(op.data, oc) : rejected('unknown_type');
      } catch (error) {
        // A value the database can't store: refuse this one only. Failing the whole push would
        // make the phone send it again for ever, with a call for help stuck behind it.
        if (!isBadValue(error)) throw error;
        console.warn(describeError(error));
        outcome = rejected('invalid');
      }
      if (outcome.status === 'later') break;
      results.push({ opId: op.opId, ...outcome });
    }

    const body: SyncPushResponse = { results, serverTime: new Date().toISOString() };
    res.set('Cache-Control', 'no-store').json(body);
  });

  /**
   * What changed for this phone since its last pull: today, the status of its own help requests
   * (Step 9 adds in-app alerts). Only the device that sent a request can see it.
   */
  router.get('/sync/pull', pushLimiter, async (req, res) => {
    if (!req.resident)
      throw new HttpError(401, 'unknown_device', 'This phone is not registered yet');
    const { since } = parseInput(PullQuerySchema, req.query);
    const startedAt = Date.now();

    const rows = await ctx.db
      .select()
      .from(helpRequests)
      .where(
        and(
          eq(helpRequests.residentId, req.resident.id),
          // Never what was texted from the number typed in this phone's profile: it may not be theirs.
          eq(helpRequests.source, 'app'),
          since ? gte(helpRequests.updatedAt, new Date(since)) : undefined,
        ),
      )
      .orderBy(desc(helpRequests.updatedAt))
      .limit(PULL_LIMIT);

    const leftAt = await departures(ctx.db, rows);
    const body: SyncPullResponse = {
      helpRequests: rows.map((row) => toResidentHelpRequest(row, leftAt(row))),
      cursor: new Date(startedAt - PULL_OVERLAP_MS).toISOString(),
      serverTime: new Date(startedAt).toISOString(),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  return router;
}
