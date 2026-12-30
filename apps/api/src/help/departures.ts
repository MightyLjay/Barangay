import { and, eq, inArray, max } from 'drizzle-orm';
import type { Db } from '../db/client';
import { helpRequestEvents } from '../db/schema';
import type { HelpRow } from './scope';

/**
 * When a responder set out for these requests, as the server heard it. The time is only in a
 * request's history; one merged into another follows that one, so its history counts as well.
 */
export async function departures(db: Db, rows: HelpRow[]): Promise<(row: HelpRow) => Date | null> {
  const left = rows.filter((row) => row.status === 'en_route' || row.status === 'resolved');
  const ids = left.flatMap((row) => (row.duplicateOf ? [row.id, row.duplicateOf] : [row.id]));
  if (ids.length === 0) return () => null;
  const found = await db
    .select({ id: helpRequestEvents.helpRequestId, at: max(helpRequestEvents.receivedAt) })
    .from(helpRequestEvents)
    .where(
      and(
        inArray(helpRequestEvents.helpRequestId, ids),
        eq(helpRequestEvents.kind, 'status'),
        eq(helpRequestEvents.toStatus, 'en_route'),
      ),
    )
    .groupBy(helpRequestEvents.helpRequestId);
  const times = new Map(found.map((event) => [event.id, event.at]));
  return (row) => times.get(row.id) ?? times.get(row.duplicateOf ?? '') ?? null;
}
