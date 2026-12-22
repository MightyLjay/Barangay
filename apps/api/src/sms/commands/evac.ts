import { and, eq, isNull } from 'drizzle-orm';
import { effectiveFacilityStatus } from '@barangay/shared';
import { facilities } from '../../db/schema';
import { replies } from '../replies';
import { type Outcome, type Scope, barangayName, registered } from './scope';

/** EVAC: the open evacuation centers with room, their own barangay's first. */
export async function evac(s: Scope, asked: number | null): Promise<Outcome> {
  const barangayId = asked ?? registered(s)?.barangayId ?? s.known[0]?.barangayId ?? null;
  const rows = await s.tx
    .select({
      name: facilities.name,
      barangayId: facilities.barangayId,
      status: facilities.status,
      capacity: facilities.capacity,
      headcount: facilities.headcount,
    })
    .from(facilities)
    .where(
      and(
        eq(facilities.orgId, s.orgId),
        eq(facilities.kind, 'evacuation_center'),
        isNull(facilities.archivedAt),
      ),
    );
  const open = rows
    .filter((f) => effectiveFacilityStatus(f) === 'open')
    .map((f) => ({
      name: f.name,
      here: f.barangayId === barangayId,
      free: f.capacity != null ? Math.max(0, f.capacity - (f.headcount ?? 0)) : null,
    }))
    // Their barangay first, then the most room.
    .sort((a, b) => Number(b.here) - Number(a.here) || (b.free ?? 0) - (a.free ?? 0))
    .slice(0, 3);
  return {
    reply: replies.evac(s.lang, { barangayName: barangayName(s, barangayId), centers: open }),
  };
}
