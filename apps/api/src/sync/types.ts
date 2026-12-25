import type { Request } from 'express';
import type { z } from 'zod';
import type { SyncOpResult } from '@barangay/shared';
import type { AppContext } from '../context';
import type { ResidentPrincipal, StaffPrincipal } from '../auth/middleware';
import type { HelpRequestLimits } from './limits';

/** What an op handler knows about the request it is part of. */
export type OpContext = {
  ctx: AppContext;
  req: Request;
  staff: StaffPrincipal | null;
  /** Set once the device is known — including right after `resident.upsert` registers it. */
  resident: ResidentPrincipal | null;
  /** The raw X-Device-Token, needed to register a phone the server hasn't seen yet. */
  deviceClaim: { id: string; secret: string } | null;
  limits: HelpRequestLimits;
};

/**
 * `later`: over a limit for now. The phone gets no answer for this op or the ones after it, so it
 * keeps them, in order, and tries again by itself.
 */
export type OpOutcome = Omit<SyncOpResult, 'opId'> | { status: 'later' };

export type OpHandler = (data: unknown, oc: OpContext) => Promise<OpOutcome>;

/** A rejection the phone should show and stop retrying. */
export function rejected(reason: string): OpOutcome {
  return { status: 'rejected', reason };
}

/** Validates op data; an invalid op is rejected (it would never succeed on retry). */
export function parseOp<T extends z.ZodType>(
  schema: T,
  data: unknown,
): { ok: true; value: z.output<T> } | { ok: false; outcome: OpOutcome } {
  const result = schema.safeParse(data);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, outcome: rejected('invalid') };
}

/** Phone clocks can be wrong. Never store a client time later than now. */
export function clampToNow(iso: string): Date {
  const time = Date.parse(iso);
  return new Date(Math.min(Number.isNaN(time) ? Date.now() : time, Date.now()));
}
