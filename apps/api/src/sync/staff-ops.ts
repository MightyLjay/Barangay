import { HelpRequestInputSchema, StaffEventInputSchema } from '@barangay/shared';
import { applyStaffEvent, logHelpRequest } from '../help/actions';
import { parseOp, rejected, type OpHandler } from './types';

/**
 * Responder ops. They need a signed-in staff member; the phone holds them back while nobody is
 * signed in, and keeps them (instead of dropping them) if the server answers `unauthorized`.
 */

export const helpRequestEvent: OpHandler = async (data, oc) => {
  if (!oc.staff) return rejected('unauthorized');
  const parsed = parseOp(StaffEventInputSchema, data);
  if (!parsed.ok) return parsed.outcome;
  return applyStaffEvent(oc.ctx, oc.staff, parsed.value);
};

export const helpRequestLog: OpHandler = async (data, oc) => {
  if (!oc.staff) return rejected('unauthorized');
  const parsed = parseOp(HelpRequestInputSchema, data);
  if (!parsed.ok) return parsed.outcome;
  return logHelpRequest(oc.ctx, oc.staff, parsed.value);
};
