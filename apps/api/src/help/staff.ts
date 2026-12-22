import { and, asc, desc, eq, gte, inArray, not, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  OPEN_HELP_STATUSES,
  type HelpRequestDetail,
  type StaffHelpRequest,
} from '@barangay/shared';
import type { Db } from '../db/client';
import { helpRequestEvents, helpRequestPhotos, helpRequests, users } from '../db/schema';
import { barangayScope, type StaffPrincipal } from '../auth/middleware';
import { isUuid } from '../http';
import {
  type HelpRow,
  possible,
  scopeCondition,
  possibleInScope,
  hasNoBarangays,
  scopeKey,
} from './scope';

/** Without a cursor the list holds everything open plus what closed in the last week. */
const RECENT_CLOSED_MS = 7 * 86_400_000;

const LIST_LIMIT = 500;

/** A safety cap only: every open request should be on a responder's phone. */
const OPEN_LIMIT = 5000;

/** Same reasoning as /sync/pull: overlap the previous call so a late commit is never skipped. */
const CURSOR_OVERLAP_MS = 2 * 60_000;

const assignee = alias(users, 'assignee');

const hasPhoto = sql<boolean>`exists (
  select 1 from ${helpRequestPhotos}
  where ${helpRequestPhotos.helpRequestId} = ${helpRequests.id}
)`;

const listColumns = {
  row: helpRequests,
  assignedToName: assignee.name,
  possibleDuplicateRef: possible.refCode,
  cancelRequested: sql<boolean>`exists (
    select 1 from ${helpRequestEvents}
    where ${helpRequestEvents.helpRequestId} = ${helpRequests.id}
      and ${helpRequestEvents.kind} = 'cancel_requested'
  )`,
  hasPhoto,
};

function toStaffHelpRequest(r: {
  row: HelpRow;
  assignedToName: string | null;
  possibleDuplicateRef: number | null;
  cancelRequested: boolean;
  hasPhoto: boolean;
}): StaffHelpRequest {
  const { row } = r;
  return {
    id: row.id,
    refCode: row.refCode,
    incidentId: row.incidentId,
    type: row.type,
    status: row.status,
    peopleCount: row.peopleCount,
    barangayId: row.barangayId,
    landmark: row.landmark,
    lat: row.lat,
    lng: row.lng,
    accuracyM: row.accuracyM,
    notes: row.notes,
    reporterName: row.reporterName,
    reporterPhone: row.reporterPhone,
    source: row.source,
    verified: row.verified,
    assignedTo: row.assignedTo,
    assignedToName: r.assignedToName,
    duplicateOf: row.duplicateOf,
    possibleDuplicateOf: row.possibleDuplicateOf,
    possibleDuplicateRef: r.possibleDuplicateRef,
    cancelRequested: Boolean(r.cancelRequested),
    hasPhoto: Boolean(r.hasPhoto),
    clientCreatedAt: row.clientCreatedAt.toISOString(),
    receivedAt: row.receivedAt.toISOString(),
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * `time~area`, or `exacttime~area~id` in the middle of a run of pages: the database's own
 * timestamp (microseconds) plus the last row's id, so rows that share an instant (an incident
 * adopting hundreds of requests at once) are never skipped between pages.
 */
function makeCursor(at: Date | string, staff: StaffPrincipal, afterId?: string): string {
  const time = typeof at === 'string' ? at : at.toISOString();
  return [time, scopeKey(staff), ...(afterId ? [afterId] : [])].join('~');
}

type Cursor = { at: Date; exact: string; afterId: string | null };

/** Where this staff member continues from, or null to start over (other area, or unreadable). */
function readCursor(cursor: string, staff: StaffPrincipal): Cursor | null {
  const [exact = '', scope, afterId = null] = cursor.split('~');
  const at = new Date(exact);
  if (scope !== scopeKey(staff) || !Number.isFinite(at.getTime())) return null;
  if (afterId !== null && !isUuid(afterId)) return null;
  return { at, exact, afterId };
}

/** The row's update time exactly as stored (microseconds), for a page cursor. */
const exactUpdatedAt = sql<string>`to_char(${helpRequests.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/**
 * A text that names no place is on every responder's phone until the family says where they are.
 * From then on it is only in one area's changes, so the others are told to take it off: otherwise
 * it would stay on their phones as waiting, even after it was resolved. Not the one who took it,
 * until a colleague takes it over.
 */
async function leftTheArea(db: Db, staff: StaffPrincipal, since: Date): Promise<string[]> {
  const scope = barangayScope(staff);
  if (scope === null) return [];
  const rows = await db
    .select({ id: helpRequests.id })
    .from(helpRequests)
    .where(
      and(
        eq(helpRequests.orgId, staff.orgId),
        or(
          eq(helpRequests.source, 'sms'),
          sql`exists (select 1 from ${helpRequestEvents} where ${helpRequestEvents.helpRequestId} = ${helpRequests.id} and ${helpRequestEvents.actorUserId} = ${staff.id})`,
        ),
        notInArray(helpRequests.barangayId, scope),
        sql`${helpRequests.assignedTo} is distinct from ${staff.id}`,
        gte(helpRequests.updatedAt, since),
      ),
    );
  return rows.map((row) => row.id);
}

/**
 * The staff list: the full list, or the changes since `since`. Changes come oldest first in
 * pages of LIST_LIMIT (`more`), so a busy hour is never cut short. The full list never cuts an
 * open request: only the week's closed ones are limited.
 */
export async function listHelpRequests(
  db: Db,
  staff: StaffPrincipal,
  since: string | undefined,
): Promise<{
  items: StaffHelpRequest[];
  cursor: string;
  reset?: boolean;
  more?: boolean;
  gone?: string[];
  serverTime: string;
}> {
  const startedAt = Date.now();
  const cursor = makeCursor(new Date(startedAt - CURSOR_OVERLAP_MS), staff);
  const serverTime = new Date(startedAt).toISOString();
  const after = since ? readCursor(since, staff) : null;
  const reset = since !== undefined && after === null ? { reset: true } : {};
  if (hasNoBarangays(staff)) return { items: [], cursor, ...reset, serverTime };

  const select = () =>
    db
      .select(listColumns)
      .from(helpRequests)
      .leftJoin(assignee, eq(assignee.id, helpRequests.assignedTo))
      .leftJoin(possible, possibleInScope(staff));

  if (after) {
    const rows = await db
      .select({ ...listColumns, exactAt: exactUpdatedAt })
      .from(helpRequests)
      .leftJoin(assignee, eq(assignee.id, helpRequests.assignedTo))
      .leftJoin(possible, possibleInScope(staff))
      .where(
        and(
          scopeCondition(staff),
          after.afterId
            ? sql`(${helpRequests.updatedAt}, ${helpRequests.id}) > (${after.exact}::timestamptz, ${after.afterId}::uuid)`
            : gte(helpRequests.updatedAt, after.at),
        ),
      )
      .orderBy(asc(helpRequests.updatedAt), asc(helpRequests.id))
      .limit(LIST_LIMIT);
    const left = await leftTheArea(db, staff, after.at);
    const gone = left.length > 0 ? { gone: left } : {};
    const last = rows.at(-1);
    // A full page: the next one starts right after its last row.
    if (rows.length === LIST_LIMIT && last) {
      return {
        items: rows.map(toStaffHelpRequest),
        cursor: makeCursor(last.exactAt, staff, last.row.id),
        more: true,
        ...gone,
        serverTime,
      };
    }
    return { items: rows.map(toStaffHelpRequest), cursor, ...gone, serverTime };
  }

  const isOpen = inArray(helpRequests.status, [...OPEN_HELP_STATUSES]);
  const [open, closed] = await Promise.all([
    select()
      .where(and(scopeCondition(staff), isOpen))
      // If a flood ever reaches the limit, the ones waiting longest must stay on the list.
      .orderBy(asc(helpRequests.receivedAt))
      .limit(OPEN_LIMIT),
    select()
      .where(
        and(
          scopeCondition(staff),
          not(isOpen),
          gte(helpRequests.updatedAt, new Date(startedAt - RECENT_CLOSED_MS)),
        ),
      )
      .orderBy(desc(helpRequests.updatedAt))
      .limit(LIST_LIMIT),
  ]);
  return { items: [...open, ...closed].map(toStaffHelpRequest), cursor, ...reset, serverTime };
}

export async function getHelpRequestDetail(
  db: Db,
  staff: StaffPrincipal,
  id: string,
): Promise<HelpRequestDetail | null> {
  if (hasNoBarangays(staff)) return null;
  const [row] = await db
    .select(listColumns)
    .from(helpRequests)
    .leftJoin(assignee, eq(assignee.id, helpRequests.assignedTo))
    .leftJoin(possible, possibleInScope(staff))
    .where(and(eq(helpRequests.id, id), scopeCondition(staff)));
  if (!row) return null;

  const events = await db
    .select({ event: helpRequestEvents, actorName: users.name })
    .from(helpRequestEvents)
    .leftJoin(users, eq(users.id, helpRequestEvents.actorUserId))
    .where(eq(helpRequestEvents.helpRequestId, id))
    .orderBy(helpRequestEvents.receivedAt);
  const duplicates = await db
    .select({ id: helpRequests.id, refCode: helpRequests.refCode, hasPhoto })
    .from(helpRequests)
    .where(eq(helpRequests.duplicateOf, id))
    .orderBy(helpRequests.refCode);

  return {
    request: toStaffHelpRequest(row),
    events: events.map(({ event, actorName }) => ({
      id: event.id,
      kind: event.kind,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      note: event.note,
      actor: event.actorUserId ? 'staff' : event.actorResidentId ? 'resident' : 'system',
      actorName,
      at: event.clientCreatedAt.toISOString(),
    })),
    duplicates,
  };
}
