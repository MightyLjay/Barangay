import { z } from 'zod';
import { HELP_REQUEST_STATUSES, HELP_REQUEST_TYPES } from '../constants';
import { IncidentSchema } from './reference';

/**
 * `GET /dashboard/summary` — the numbers a coordinator needs at a glance. Responders get the same
 * view limited to their barangays. Counts leave out requests merged into another one, so one
 * emergency is never counted twice.
 */

/** Without `incidentId` the summary covers the active incident, or the last 7 days if none. */
export const DashboardQuerySchema = z.object({
  incidentId: z.coerce.number().int().positive().optional(),
});
export type DashboardQuery = z.infer<typeof DashboardQuerySchema>;

/** When there is no active incident, the dashboard looks back this far. */
export const DASHBOARD_FALLBACK_DAYS = 7;

/** Zod 4: a record keyed by an enum requires every key, so all statuses are always present. */
const countsByStatus = z.record(z.enum(HELP_REQUEST_STATUSES), z.number().int());

export const DashboardBarangayRowSchema = z.object({
  /** Null = requests with no barangay (some SMS messages). */
  barangayId: z.number().int().nullable(),
  waiting: z.number().int(),
  open: z.number().int(),
  peopleWaiting: z.number().int(),
  resolved: z.number().int(),
  safe: z.number().int(),
  evacuated: z.number().int(),
});
export type DashboardBarangayRow = z.infer<typeof DashboardBarangayRowSchema>;

/** What only the situation report shows, for the same requests as the rest of the summary. */
export const DashboardReportSchema = z.object({
  /** People in requests that were resolved. */
  peopleHelped: z.number().int(),
  needs: z.array(
    z.object({
      type: z.enum(HELP_REQUEST_TYPES),
      total: z.number().int(),
      open: z.number().int(),
      peopleOpen: z.number().int(),
      resolved: z.number().int(),
    }),
  ),
  /** Requests by how long they waited until a responder answered. */
  answered: z.object({
    under15: z.number().int(),
    under30: z.number().int(),
    under60: z.number().int(),
    under120: z.number().int(),
    over120: z.number().int(),
  }),
  periods: z.object({
    /** Length of one period. */
    hours: z.number().int(),
    /** `open` is how many requests were open when the period ended. */
    items: z.array(
      z.object({ from: z.iso.datetime(), received: z.number().int(), open: z.number().int() }),
    ),
  }),
});
export type DashboardReport = z.infer<typeof DashboardReportSchema>;

export const DashboardSummarySchema = z.object({
  /** The incident the numbers are for; null = the last DASHBOARD_FALLBACK_DAYS days. */
  incident: IncidentSchema.nullable(),
  from: z.iso.datetime(),
  helpRequests: z.object({
    total: z.number().int(),
    byStatus: countsByStatus,
    byType: z.array(
      z.object({
        type: z.enum(HELP_REQUEST_TYPES),
        open: z.number().int(),
        total: z.number().int(),
      }),
    ),
    /** People in open requests (the sum of "how many people"). */
    peopleWaiting: z.number().int(),
    /** When the longest-waiting request that nobody has acknowledged came in. */
    oldestWaitingAt: z.iso.datetime().nullable(),
    /** Median minutes from a request arriving to a responder acknowledging it. */
    medianAckMinutes: z.number().nullable(),
    possibleDuplicates: z.number().int(),
    /** Open requests from unknown SMS senders — worth a call-back before sending a team. */
    unverified: z.number().int(),
  }),
  /** People, counted by their latest check-in (a household member counts as one person). */
  checkIns: z.object({
    safe: z.number().int(),
    evacuated: z.number().int(),
  }),
  evacuationCenters: z.object({
    open: z.number().int(),
    full: z.number().int(),
    closed: z.number().int(),
    /** Capacity and headcount summed over open and full centers (closed ones left out). */
    capacity: z.number().int(),
    headcount: z.number().int(),
  }),
  barangays: z.array(DashboardBarangayRowSchema),
  /** Older servers don't send it. */
  report: DashboardReportSchema.optional(),
  generatedAt: z.iso.datetime(),
});
export type DashboardSummary = z.infer<typeof DashboardSummarySchema>;
