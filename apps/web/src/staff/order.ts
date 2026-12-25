import type { HelpRequestStatus, HelpRequestType, StaffHelpRequest } from '@barangay/shared';
import { STATUS_RANK } from './StatusBadge';

/**
 * How soon each need can cost a life. "Other" comes before shelter and food: it holds the texts
 * whose words the system could not read, so it may be anything.
 */
const NEED_RANK: Record<HelpRequestType, number> = {
  rescue: 0,
  medical: 1,
  other: 2,
  shelter: 3,
  food_water: 4,
};

type Item = { request: StaffHelpRequest; status: HelpRequestStatus };

/** Open requests: the ones nobody has taken, then the most urgent need, then the longest wait. */
export function byUrgency(a: Item, b: Item): number {
  return (
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    NEED_RANK[a.request.type] - NEED_RANK[b.request.type] ||
    a.request.receivedAt.localeCompare(b.request.receivedAt)
  );
}

/** Closed requests: the latest change first. */
export function byLastChange(a: Item, b: Item): number {
  return b.request.updatedAt.localeCompare(a.request.updatedAt);
}
