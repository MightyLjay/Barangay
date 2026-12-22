import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import type { Facility, HelpRequestInput, StaffEventInput } from '@barangay/shared';
import { db, type OutboxOp } from '../lib/db';

export function useStaffSession() {
  const result = useLiveQuery(async () => ({ session: await db.staffSession.get('me') }));
  return { loaded: result !== undefined, session: result?.session };
}

/** The centers in use that this person looks after: their own barangays', or all for an admin. */
export function useMyCenters(facilities: Facility[] | undefined): Facility[] {
  const { session } = useStaffSession();
  return useMemo(() => {
    const scope = session?.user.role === 'admin' ? null : (session?.user.barangayIds ?? []);
    return (facilities ?? []).filter(
      (f) =>
        !f.archived && (scope === null || (f.barangayId !== null && scope.includes(f.barangayId))),
    );
  }, [facilities, session]);
}

export function useStaffRequests() {
  return useLiveQuery(() => db.staffRequests.toArray()) ?? [];
}

export function useStaffRequest(id: string | undefined) {
  const result = useLiveQuery(
    async () => ({ request: id ? await db.staffRequests.get(id) : undefined }),
    [id],
  );
  return { loaded: result !== undefined, request: result?.request };
}

export function useStaffTimeline(id: string | undefined) {
  return useLiveQuery(async () => (id ? await db.staffTimelines.get(id) : undefined), [id]);
}

export type PendingStaffOps = {
  events: (OutboxOp & { data: StaffEventInput })[];
  logs: (OutboxOp & { data: HelpRequestInput })[];
};

/** Responder updates still on the phone (pending or refused), oldest first. */
export function useStaffOutbox(): PendingStaffOps {
  return (
    useLiveQuery(async () => {
      const ops = await db.outbox.orderBy('createdAt').toArray();
      return {
        events: ops.filter((op) => op.type === 'help_request.event') as PendingStaffOps['events'],
        logs: ops.filter((op) => op.type === 'help_request.log') as PendingStaffOps['logs'],
      };
    }) ?? { events: [], logs: [] }
  );
}
