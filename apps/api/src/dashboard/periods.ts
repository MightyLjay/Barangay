import { isNotNull, sql, and, type SQL } from 'drizzle-orm';
import type { DashboardReport } from '@barangay/shared';
import type { Db } from '../db/client';
import { helpRequests } from '../db/schema';

const HOUR_MS = 3_600_000;

/** Up to 36 periods in the first four days and a half; after that, two a day. */
function hoursPerPeriod(spanMs: number): number {
  if (spanMs <= 36 * HOUR_MS) return 1;
  return spanMs <= 108 * HOUR_MS ? 3 : 12;
}

/**
 * Requests that came in per period, and how many were open when each period ended. Requests from
 * before the first period only raise the open line.
 */
export async function requestsPerPeriod(
  db: Db,
  where: SQL | undefined,
  start: Date,
  end: Date,
): Promise<DashboardReport['periods']> {
  const hours = hoursPerPeriod(end.getTime() - start.getTime());
  const step = hours * HOUR_MS;
  const first = Math.floor(start.getTime() / step) * step;
  const count = Math.max(1, Math.ceil((end.getTime() - first) / step));

  /** Which period a time falls in; -1 for anything earlier. */
  const periodOf = (time: SQL) =>
    sql<number>`greatest(-1, floor((extract(epoch from ${time}) * 1000 - ${first}::bigint) / ${step}::bigint))::int`;
  const closedAt = sql`case when ${helpRequests.status} in ('resolved', 'cancelled') then coalesce(${helpRequests.resolvedAt}, ${helpRequests.updatedAt}) end`;
  const perPeriod = (time: SQL) =>
    db
      .select({ period: periodOf(time), count: sql<number>`count(*)::int` })
      .from(helpRequests)
      .where(and(where, isNotNull(time)))
      .groupBy(sql`1`);
  const [received, closed] = await Promise.all([
    perPeriod(sql`${helpRequests.receivedAt}`),
    perPeriod(closedAt),
  ]);

  const at = (rows: typeof received, period: number) =>
    rows.find((row) => row.period === period)?.count ?? 0;
  let open = at(received, -1) - at(closed, -1);
  const items = Array.from({ length: count }, (_, i) => {
    const arrived = at(received, i);
    open += arrived - at(closed, i);
    return { from: new Date(first + i * step).toISOString(), received: arrived, open };
  });
  return { hours, items };
}
