import { asc, eq, inArray } from 'drizzle-orm';
import { OPEN_HELP_STATUSES, canTransition, type HelpRequestStatus } from '@barangay/shared';
import type { Db } from '../db/client';
import { helpRequestEvents, helpRequests } from '../db/schema';
import type { StaffPrincipal } from '../auth/middleware';
import { loadInScope } from './scope';
import { propagateToDuplicates, statusChanges } from './actions';

export type MergeOutcome =
  { ok: true } | { ok: false; status: number; code: string; message: string; ref?: number };

const isOpen = (status: HelpRequestStatus) =>
  (OPEN_HELP_STATUSES as readonly string[]).includes(status);

/**
 * "Same emergency": `duplicate` is folded into `target`. It disappears from lists, keeps its
 * own history, and from now on follows the target's status — so the family that sent it still
 * sees progress. Requests already merged into `duplicate` move along with it.
 */
export async function mergeHelpRequests(
  db: Db,
  staff: StaffPrincipal,
  duplicateId: string,
  targetId: string,
): Promise<MergeOutcome> {
  if (duplicateId === targetId) {
    return {
      ok: false,
      status: 400,
      code: 'invalid',
      message: 'Cannot merge a request into itself',
    };
  }
  return db.transaction(async (tx) => {
    // Lock both, always in the same order: two people merging the same pair in opposite directions
    // would otherwise hide both requests, and nobody would see either.
    await tx
      .select({ id: helpRequests.id })
      .from(helpRequests)
      .where(inArray(helpRequests.id, [duplicateId, targetId]))
      .orderBy(asc(helpRequests.id))
      .for('update');
    const duplicate = await loadInScope(tx, staff, duplicateId);
    const target = await loadInScope(tx, staff, targetId);
    if (!duplicate || !target) {
      return { ok: false, status: 404, code: 'not_found', message: 'Request not found' };
    }
    if (duplicate.duplicateOf) {
      return { ok: false, status: 409, code: 'already_merged', message: 'Already merged' };
    }
    if (target.duplicateOf) {
      return {
        ok: false,
        status: 409,
        code: 'target_is_duplicate',
        message: 'That request was itself merged into another one',
      };
    }
    // Following a closed request would close this one too, with nobody asked for a reason.
    if (isOpen(duplicate.status) && !isOpen(target.status)) {
      return {
        ok: false,
        status: 409,
        code: 'target_closed',
        message: 'That request is already closed; this one still needs an answer',
      };
    }

    const now = new Date();
    const follow = canTransition(duplicate.status, target.status, 'staff')
      ? statusChanges(duplicate, target.status, staff.id, now)
      : { updatedAt: now };
    await tx
      .update(helpRequests)
      .set({ ...follow, duplicateOf: target.id, possibleDuplicateOf: null })
      .where(eq(helpRequests.id, duplicate.id));
    await tx
      .update(helpRequests)
      .set({ duplicateOf: target.id, updatedAt: now })
      .where(eq(helpRequests.duplicateOf, duplicate.id));
    // Reports merged into it earlier may be further behind.
    await propagateToDuplicates(tx, target.id, target.status, staff.id, now);
    await tx.update(helpRequests).set({ updatedAt: now }).where(eq(helpRequests.id, target.id));
    await tx.insert(helpRequestEvents).values([
      {
        id: crypto.randomUUID(),
        helpRequestId: duplicate.id,
        actorUserId: staff.id,
        kind: 'merged',
        note: String(target.refCode),
        clientCreatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        helpRequestId: target.id,
        actorUserId: staff.id,
        kind: 'merged_in',
        note: String(duplicate.refCode),
        clientCreatedAt: now,
      },
    ]);
    return { ok: true };
  });
}

/** A responder looked and decided the flagged request is a separate emergency. */
export async function dismissPossibleDuplicate(
  db: Db,
  staff: StaffPrincipal,
  id: string,
): Promise<boolean> {
  const request = await loadInScope(db, staff, id);
  if (!request) return false;
  if (!request.possibleDuplicateOf) return true;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(helpRequests)
      .set({ possibleDuplicateOf: null, updatedAt: now })
      .where(eq(helpRequests.id, id));
    await tx.insert(helpRequestEvents).values({
      id: crypto.randomUUID(),
      helpRequestId: id,
      actorUserId: staff.id,
      kind: 'not_duplicate',
      clientCreatedAt: now,
    });
  });
  return true;
}
