import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db, Tx } from '../db/client';
import { helpRequests } from '../db/schema';
import { barangayScope, type StaffPrincipal } from '../auth/middleware';

/** Which requests a staff member may see: an admin all of them, a responder their barangays’. */

export type HelpRow = typeof helpRequests.$inferSelect;

export const possible = alias(helpRequests, 'possible');

/**
 * Requests this staff member may see: their organization, and for responders their barangays —
 * plus requests with no barangay yet (an SMS that named no place). Those belong to nobody's area,
 * so every responder sees them rather than none. A request someone took stays theirs, also when the
 * family then texts a place in another area: they may be on the road already.
 */
export function scopeCondition(staff: StaffPrincipal) {
  const scope = barangayScope(staff);
  return and(
    eq(helpRequests.orgId, staff.orgId),
    scope === null
      ? undefined
      : or(
          inArray(helpRequests.barangayId, scope),
          isNull(helpRequests.barangayId),
          eq(helpRequests.assignedTo, staff.id),
        ),
  );
}

/** The same rule as `scopeCondition`, for a request that was already read. */
export function canSee(
  staff: Pick<StaffPrincipal, 'id' | 'orgId' | 'role' | 'barangayIds'>,
  request: Pick<HelpRow, 'orgId' | 'barangayId' | 'assignedTo'>,
): boolean {
  if (request.orgId !== staff.orgId) return false;
  const scope = barangayScope(staff);
  if (scope === null) return true;
  if (scope.length === 0) return false;
  return (
    request.barangayId === null ||
    scope.includes(request.barangayId) ||
    request.assignedTo === staff.id
  );
}

/**
 * Joins the possible duplicate only when this staff member may open it. A responder must not be
 * offered "Open #1002" or "Merge into #1002" for a request in a barangay they don't cover.
 */
export function possibleInScope(staff: StaffPrincipal) {
  const scope = barangayScope(staff);
  return and(
    eq(possible.id, helpRequests.possibleDuplicateOf),
    scope === null
      ? undefined
      : or(inArray(possible.barangayId, scope), isNull(possible.barangayId)),
  );
}

export function hasNoBarangays(staff: StaffPrincipal) {
  const scope = barangayScope(staff);
  return scope !== null && scope.length === 0;
}

/** What the staff member may see, written into the cursor so a change of area is noticed. */
export function scopeKey(staff: StaffPrincipal): string {
  const scope = barangayScope(staff);
  return scope === null ? 'all' : [...scope].sort((a, b) => a - b).join('.') || 'none';
}

export async function loadInScope(db: Db | Tx, staff: StaffPrincipal, id: string) {
  if (hasNoBarangays(staff)) return null;
  const [row] = await db
    .select()
    .from(helpRequests)
    .where(and(eq(helpRequests.id, id), scopeCondition(staff)));
  return row ?? null;
}
