import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import {
  DASHBOARD_FALLBACK_DAYS,
  HELP_REQUEST_STATUSES,
  HELP_REQUEST_TYPES,
  OPEN_HELP_STATUSES,
  effectiveFacilityStatus,
  type DashboardBarangayRow,
  type DashboardSummary,
  type HelpRequestStatus,
} from '@barangay/shared';
import type { Db } from '../db/client';
import { barangays, checkIns, facilities, helpRequests, incidents, residents } from '../db/schema';
import { barangayScope, type StaffPrincipal } from '../auth/middleware';
import { scopeCondition } from '../help/scope';
import { HttpError } from '../http';
import { toIncident } from '../mappers';
import { requestsPerPeriod } from './periods';

const DAY_MS = 86_400_000;
const OPEN: HelpRequestStatus[] = [...OPEN_HELP_STATUSES];

/**
 * Counts for the dashboard. Everything is aggregated in Postgres — a city-wide incident can have
 * thousands of requests, and the dashboard polls every 30 s, so rows never travel to Node.
 */
export async function dashboardSummary(
  db: Db,
  staff: StaffPrincipal,
  incidentId?: number,
): Promise<DashboardSummary> {
  const now = new Date();
  const [incident] = await db
    .select()
    .from(incidents)
    .where(
      and(
        eq(incidents.orgId, staff.orgId),
        incidentId ? eq(incidents.id, incidentId) : eq(incidents.status, 'active'),
      ),
    );
  if (incidentId && !incident) throw new HttpError(404, 'not_found', 'No such incident');
  const from = incident?.startedAt ?? new Date(now.getTime() - DASHBOARD_FALLBACK_DAYS * DAY_MS);

  const scope = barangayScope(staff);
  /** Responders see their barangays only; one with no barangays sees nothing. */
  const inScope = (column: AnyPgColumn): SQL | undefined =>
    scope === null ? undefined : scope.length > 0 ? inArray(column, scope) : sql`false`;
  const stillOpen = inArray(helpRequests.status, OPEN);

  // ── Help requests ──────────────────────────────────────────────────────────────────────────
  const helpWhere = and(
    eq(helpRequests.orgId, staff.orgId),
    // A merged duplicate is the same emergency as its main request: count it once.
    isNull(helpRequests.duplicateOf),
    incident?.status === 'closed'
      ? eq(helpRequests.incidentId, incident.id)
      : // Now: this incident (or, without one, the last week), plus anything still open. A request
        // the last emergency left open keeps its place on the list, so it counts here too.
        or(
          incident ? eq(helpRequests.incidentId, incident.id) : gte(helpRequests.receivedAt, from),
          stillOpen,
        ),
    // The same ones as on the responder's list (help/scope.ts), so the two always agree.
    scope !== null && scope.length > 0 ? scopeCondition(staff) : inScope(helpRequests.barangayId),
  );

  /** Answered after at least `from` and less than `to` minutes. */
  const answeredWithin = (from: number, to: number | null) => {
    const waited = sql`${helpRequests.acknowledgedAt} - ${helpRequests.receivedAt}`;
    return sql<number>`(count(*) filter (where ${and(
      from > 0 ? sql`${waited} >= make_interval(mins => ${from}::int)` : undefined,
      to === null ? undefined : sql`${waited} < make_interval(mins => ${to}::int)`,
    )}))::int`;
  };
  const [groups, [extra], [answered], periods] = await Promise.all([
    db
      .select({
        status: helpRequests.status,
        type: helpRequests.type,
        barangayId: helpRequests.barangayId,
        count: sql<number>`count(*)::int`,
        people: sql<number>`coalesce(sum(${helpRequests.peopleCount}), 0)::int`,
      })
      .from(helpRequests)
      .where(helpWhere)
      .groupBy(helpRequests.status, helpRequests.type, helpRequests.barangayId),
    db
      .select({
        oldestWaitingAt:
          sql<Date | null>`min(${helpRequests.receivedAt}) filter (where ${helpRequests.status} = 'new')`.mapWith(
            helpRequests.receivedAt,
          ),
        medianAckMinutes: sql<
          number | null
        >`percentile_cont(0.5) within group (order by extract(epoch from ${helpRequests.acknowledgedAt} - ${helpRequests.receivedAt}) / 60)`,
        possibleDuplicates: sql<number>`(count(*) filter (where ${and(stillOpen, isNotNull(helpRequests.possibleDuplicateOf))}))::int`,
        unverified: sql<number>`(count(*) filter (where ${and(stillOpen, eq(helpRequests.verified, false))}))::int`,
      })
      .from(helpRequests)
      .where(helpWhere),
    db
      .select({
        under15: answeredWithin(0, 15),
        under30: answeredWithin(15, 30),
        under60: answeredWithin(30, 60),
        under120: answeredWithin(60, 120),
        over120: answeredWithin(120, null),
      })
      .from(helpRequests)
      .where(helpWhere),
    requestsPerPeriod(db, helpWhere, from, incident?.closedAt ?? now),
  ]);

  // ── Check-ins: each person's latest status ────────────────────────────────────────────────
  // A resident and each household member are separate people; member_id null = the resident. So is
  // a neighbour who borrowed the phone: a text that names someone else counts beside its owner's.
  // "Ana", "ANA SANTOS" and "Ana Santos" are one person.
  const words = (name: AnyPgColumn) => sql`regexp_split_to_array(lower(trim(${name})), '\\s+')`;
  const texted = words(checkIns.personName);
  const owner = words(residents.displayName);
  const someoneElse = sql`case when ${checkIns.source} = 'sms' and ${checkIns.memberId} is null
    and not (${texted} <@ ${owner} or ${owner} <@ ${texted})
    then lower(${checkIns.personName}) end`;
  const latest = db
    .selectDistinctOn([checkIns.residentId, checkIns.memberId, someoneElse], {
      status: checkIns.status,
      barangayId: checkIns.barangayId,
      peopleCount: checkIns.peopleCount,
    })
    .from(checkIns)
    .leftJoin(residents, eq(residents.id, checkIns.residentId))
    .where(
      and(
        eq(checkIns.orgId, staff.orgId),
        incident ? eq(checkIns.incidentId, incident.id) : gte(checkIns.receivedAt, from),
      ),
    )
    // By arrival: a phone's own clock can be years off.
    .orderBy(
      checkIns.residentId,
      checkIns.memberId,
      someoneElse,
      desc(checkIns.receivedAt),
      desc(checkIns.clientCreatedAt),
    )
    .as('latest');
  const people = await db
    .select({
      status: latest.status,
      barangayId: latest.barangayId,
      // An SMS "LIGTAS 4 …" is one row for four people.
      count: sql<number>`coalesce(sum(${latest.peopleCount}), 0)::int`,
    })
    .from(latest)
    // Scoped after picking the latest row, so someone who moved shows only where they are now.
    .where(inScope(latest.barangayId))
    .groupBy(latest.status, latest.barangayId);

  // ── Evacuation centers (now, not per incident) ─────────────────────────────────────────────
  const centers = await db
    .select({
      status: facilities.status,
      capacity: facilities.capacity,
      headcount: facilities.headcount,
    })
    .from(facilities)
    .where(
      and(
        eq(facilities.orgId, staff.orgId),
        eq(facilities.kind, 'evacuation_center'),
        isNull(facilities.archivedAt),
        inScope(facilities.barangayId),
      ),
    );

  const inScopeBarangays = await db
    .select({ id: barangays.id })
    .from(barangays)
    .where(
      and(eq(barangays.orgId, staff.orgId), isNull(barangays.archivedAt), inScope(barangays.id)),
    )
    .orderBy(asc(barangays.name));

  // ── Assemble ───────────────────────────────────────────────────────────────────────────────
  const byStatus = Object.fromEntries(HELP_REQUEST_STATUSES.map((s) => [s, 0])) as Record<
    HelpRequestStatus,
    number
  >;
  const needs = HELP_REQUEST_TYPES.map((type) => ({
    type,
    total: 0,
    open: 0,
    peopleOpen: 0,
    resolved: 0,
  }));
  const rows = new Map<number | null, DashboardBarangayRow>();
  const row = (barangayId: number | null) => {
    let found = rows.get(barangayId);
    if (!found) {
      found = {
        barangayId,
        waiting: 0,
        open: 0,
        peopleWaiting: 0,
        resolved: 0,
        safe: 0,
        evacuated: 0,
      };
      rows.set(barangayId, found);
    }
    return found;
  };
  for (const { id } of inScopeBarangays) row(id);

  let total = 0;
  let peopleWaiting = 0;
  let peopleHelped = 0;
  for (const group of groups) {
    const open = OPEN.includes(group.status);
    total += group.count;
    byStatus[group.status] += group.count;
    const need = needs.find((n) => n.type === group.type)!;
    need.total += group.count;
    const brgy = row(group.barangayId);
    if (open) {
      need.open += group.count;
      need.peopleOpen += group.people;
      peopleWaiting += group.people;
      brgy.open += group.count;
      brgy.peopleWaiting += group.people;
    }
    if (group.status === 'new') brgy.waiting += group.count;
    if (group.status === 'resolved') {
      brgy.resolved += group.count;
      need.resolved += group.count;
      peopleHelped += group.people;
    }
  }

  const checkInTotals = { safe: 0, evacuated: 0 };
  for (const group of people) {
    checkInTotals[group.status] += group.count;
    row(group.barangayId)[group.status] += group.count;
  }

  const evacuationCenters = { open: 0, full: 0, closed: 0, capacity: 0, headcount: 0 };
  for (const center of centers) {
    const status = effectiveFacilityStatus(center);
    evacuationCenters[status] += 1;
    if (status === 'closed') continue;
    evacuationCenters.capacity += center.capacity ?? 0;
    evacuationCenters.headcount += center.headcount ?? 0;
  }

  return {
    incident: incident ? toIncident(incident) : null,
    from: from.toISOString(),
    helpRequests: {
      total,
      byStatus,
      byType: needs.map(({ type, open, total: all }) => ({ type, open, total: all })),
      peopleWaiting,
      oldestWaitingAt: extra?.oldestWaitingAt?.toISOString() ?? null,
      medianAckMinutes:
        extra?.medianAckMinutes == null ? null : Math.round(Number(extra.medianAckMinutes)),
      possibleDuplicates: extra?.possibleDuplicates ?? 0,
      unverified: extra?.unverified ?? 0,
    },
    checkIns: checkInTotals,
    evacuationCenters,
    barangays: [...rows.values()],
    report: { peopleHelped, needs, answered: answered!, periods },
    generatedAt: now.toISOString(),
  };
}
