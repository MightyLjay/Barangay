import type { HelpRequestStatus, StaffHelpRequest } from '@barangay/shared';
import type { TrackStep } from '../../components/RequestTrack';

/** The staff track: received, seen, on the way, resolved (or received, seen, closed). */
export function staffSteps(
  request: StaffHelpRequest,
  status: HelpRequestStatus,
  /** When someone left for it, from its history: the request itself does not keep that time. */
  leftAt: string | undefined,
  clock: (iso: string) => string,
  label: Record<'received' | 'acknowledged' | 'en_route' | 'resolved' | 'cancelled', string>,
): TrackStep[] {
  const rank = { new: 0, acknowledged: 1, en_route: 2, resolved: 3, cancelled: -1 }[status];
  const state = (reached: boolean, isNext: boolean) =>
    reached ? ('done' as const) : isNext ? ('current' as const) : ('todo' as const);
  const received: TrackStep = {
    key: 'received',
    label: label.received,
    state: 'done',
    time: clock(request.receivedAt),
  };
  if (status === 'cancelled') {
    return [
      received,
      {
        key: 'acknowledged',
        label: label.acknowledged,
        state: request.acknowledgedAt ? 'done' : 'todo',
        time: request.acknowledgedAt ? clock(request.acknowledgedAt) : undefined,
      },
      {
        key: 'cancelled',
        label: label.cancelled,
        state: 'done',
        time: request.resolvedAt ? clock(request.resolvedAt) : undefined,
      },
    ];
  }
  return [
    received,
    {
      key: 'acknowledged',
      label: label.acknowledged,
      state: state(rank >= 1, rank === 0),
      time: request.acknowledgedAt ? clock(request.acknowledgedAt) : undefined,
    },
    {
      key: 'en_route',
      label: label.en_route,
      state: state(rank >= 2, rank === 1),
      time: leftAt ? clock(leftAt) : undefined,
    },
    {
      key: 'resolved',
      label: label.resolved,
      state: state(rank >= 3, rank === 2),
      time: request.resolvedAt ? clock(request.resolvedAt) : undefined,
    },
  ];
}
