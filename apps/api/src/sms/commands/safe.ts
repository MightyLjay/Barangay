import { and, eq, gte, inArray, ne } from 'drizzle-orm';
import type { ParsedSms } from '@barangay/shared';
import { checkIns, householdMembers, residents, smsMessages } from '../../db/schema';
import { replies } from '../replies';
import {
  REPEAT_WINDOW_MS,
  type Resident,
  type Outcome,
  type Scope,
  barangayName,
  registered,
  activeIncidentId,
} from './scope';

const words = (name: string | null) =>
  (name ?? '')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 2);

/** Nothing but "SAFE", or a text that counts everyone and doesn't name someone from another home. */
function isWholeHousehold(
  p: { count: number | null; name: string | null },
  resident: Resident,
  members: { name: string }[],
): boolean {
  if (p.count === null && p.name === null) return true;
  if (p.count !== members.length + 1) return false;
  const known = [resident.displayName, ...members.map((m) => m.name)].flatMap(words);
  return p.name === null || words(p.name).some((w) => known.includes(w));
}

type Person = { memberId: string | null; personName: string | null };

/**
 * The earlier check-in this text repeats, if it does: the same text again, or a plain "SAFE" when
 * everyone it stands for was just marked. Another name or number is news: a second family, a fix.
 */
async function findRepeat(
  s: Scope,
  p: { count: number | null; name: string | null },
  people: readonly Person[],
): Promise<{ id: string } | null> {
  const since = new Date(Date.now() - REPEAT_WINDOW_MS);
  const ids = s.known.map((r) => r.id);
  if (ids.length === 0) return null;
  const recent = await s.tx
    .select({
      id: checkIns.id,
      memberId: checkIns.memberId,
      personName: checkIns.personName,
    })
    .from(checkIns)
    .where(
      and(
        inArray(checkIns.residentId, ids),
        eq(checkIns.source, 'sms'),
        eq(checkIns.status, 'safe'),
        gte(checkIns.receivedAt, since),
      ),
    );
  if (!recent[0]) return null;
  if (p.count === null && p.name === null) {
    const marked = people.every((person) =>
      recent.some((r) => r.memberId === person.memberId && r.personName === person.personName),
    );
    return marked ? recent[0] : null;
  }
  const earlier = await s.tx
    .select({ body: smsMessages.body })
    .from(smsMessages)
    .where(
      and(
        eq(smsMessages.orgId, s.orgId),
        eq(smsMessages.phone, s.phone),
        eq(smsMessages.direction, 'in'),
        eq(smsMessages.parsedCommand, 'SAFE'),
        gte(smsMessages.createdAt, since),
      ),
    );
  const same = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
  return earlier.some((m) => same(m.body) === same(s.body)) ? recent[0] : null;
}

/** SAFE / LIGTAS: a check-in for the people named or counted in the text. */
export async function safe(s: Scope, p: Extract<ParsedSms, { command: 'SAFE' }>): Promise<Outcome> {
  const { tx } = s;
  // A check-in needs a resident row. A number we've never seen gets a minimal one: the number,
  // and the name and barangay they texted — nothing else.
  let resident: Resident | null | undefined = registered(s) ?? s.known[0] ?? null;
  if (!resident) {
    [resident] = await tx
      .insert(residents)
      .values({
        id: crypto.randomUUID(),
        orgId: s.orgId,
        phone: s.phone,
        displayName: p.name,
        barangayId: p.barangayId,
        language: s.lang,
      })
      .returning();
  } else if (!resident.consentAt && (p.name || p.barangayId)) {
    [resident] = await tx
      .update(residents)
      .set({
        displayName: p.name ?? resident.displayName,
        barangayId: p.barangayId ?? resident.barangayId,
        updatedAt: new Date(),
      })
      .where(eq(residents.id, resident.id))
      .returning();
  }
  const r = resident!;
  const barangayId = p.barangayId ?? r.barangayId;
  const incidentId = await activeIncidentId(s);
  const base = {
    orgId: s.orgId,
    incidentId,
    residentId: r.id,
    status: 'safe' as const,
    barangayId,
    source: 'sms' as const,
    clientCreatedAt: s.at,
  };

  // A registered household: "SAFE" marks everyone on it, one row per person like the app does.
  // "SAFE 2" from a household of five doesn't: the other three may be the ones being looked for.
  const household = r.consentAt
    ? await tx
        .select({ id: householdMembers.id, name: householdMembers.name })
        .from(householdMembers)
        // Without a name: removed from the household, kept only for their earlier check-ins.
        .where(and(eq(householdMembers.residentId, r.id), ne(householdMembers.name, '')))
    : [];
  const members = isWholeHousehold(p, r, household) ? household : [];
  const rows =
    members.length > 0
      ? [
          {
            ...base,
            id: crypto.randomUUID(),
            memberId: null,
            personName: r.displayName,
            peopleCount: 1,
          },
          ...members.map((m) => ({
            ...base,
            id: crypto.randomUUID(),
            memberId: m.id,
            personName: m.name,
            peopleCount: 1,
          })),
        ]
      : [
          {
            ...base,
            id: crypto.randomUUID(),
            memberId: null,
            personName: p.name ?? r.displayName,
            peopleCount: p.count ?? 1,
          },
        ];
  const repeat = await findRepeat(s, p, rows);
  if (repeat) {
    return { reply: replies.safeAlready(s.lang), related: { type: 'check_in', id: repeat.id } };
  }
  await tx.insert(checkIns).values(rows);
  const count = rows.reduce((sum, row) => sum + row.peopleCount, 0);
  return {
    reply: replies.safeReceived(s.lang, { count, barangayName: barangayName(s, barangayId) }),
    related: { type: 'check_in', id: rows[0]!.id },
  };
}
