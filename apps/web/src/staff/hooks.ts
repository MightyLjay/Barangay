import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Barangay, Facility, HelpRequestInput, StaffEventInput } from '@barangay/shared';
import { useConnectivity } from '../hooks/useConnectivity';
import { useReference } from '../hooks/useReference';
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

/**
 * Names for the barangays in `ids`. The list saved on the phone leaves archived ones out, but their
 * requests can still be open: the server is asked for those names.
 */
export function useBarangayName(ids: (number | null)[]): (id: number | null) => string {
  const { t } = useTranslation();
  const { loaded, barangays } = useReference();
  const online = useConnectivity();
  const [all, setAll] = useState<Barangay[]>([]);
  const names = new Map([...all, ...barangays].map((b) => [b.id, b.name]));
  const missing = loaded && ids.some((id) => id !== null && !names.has(id));
  useEffect(() => {
    if (!missing || !online) return;
    // Loaded only when it is needed: the list opens without the admin's code.
    void import('../lib/admin')
      .then(({ fetchBarangays }) => fetchBarangays())
      .then(setAll, () => {});
  }, [missing, online]);
  return (id) => {
    if (id === null) return t('staff.noBarangay');
    return names.get(id) ?? (loaded ? t('staff.barangayGone') : '…');
  };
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
