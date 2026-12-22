import type { HelpRequestStatus } from './constants';

/**
 * Forward-only status rules (DESIGN §7). Used by the API to decide what to apply and by the
 * web app to decide which buttons to show — one implementation, so they can never disagree.
 */
const RANK: Record<HelpRequestStatus, number> = {
  new: 0,
  acknowledged: 1,
  en_route: 2,
  resolved: 3,
  cancelled: 3,
};

export function isFinalStatus(status: HelpRequestStatus): boolean {
  return status === 'resolved' || status === 'cancelled';
}

/**
 * Can a request move from `from` to `to`?
 * - Status only moves forward, so two offline updates that collide resolve to the
 *   furthest-along one, whatever order they arrive in.
 * - Nothing moves out of a final status: a closed request can't be reopened, a new one is logged.
 * - A resident may cancel only while nobody is on the way yet.
 */
export function canTransition(
  from: HelpRequestStatus,
  to: HelpRequestStatus,
  actor: 'staff' | 'resident',
): boolean {
  if (from === to || isFinalStatus(from)) return false;
  if (actor === 'resident')
    return to === 'cancelled' && (from === 'new' || from === 'acknowledged');
  if (to === 'cancelled') return true; // staff can close a request as cancelled (e.g. false alarm)
  return RANK[to] > RANK[from];
}
