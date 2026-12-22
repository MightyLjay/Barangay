import { and, eq, gte, inArray } from 'drizzle-orm';
import type { ParsedSms } from '@barangay/shared';
import { checkIns, householdMembers, residents } from '../../db/schema';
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

/** SAFE / LIGTAS: a check-in for the people named or counted in the text. */
export async function safe(s: Scope, p: Extract<ParsedSms, { command: 'SAFE' }>): Promise<Outcome> {
  const { tx } = s;
  const ids = s.known.map((r) => r.id);
  if (ids.length > 0) {
    const [recent] = await tx
      .select({ id: checkIns.id })
      .from(checkIns)
      .where(
        and(
          inArray(checkIns.residentId, ids),
          eq(checkIns.source, 'sms'),
          eq(checkIns.status, 'safe'),
          gte(checkIns.receivedAt, new Date(Date.now() - REPEAT_WINDOW_MS)),
        ),
      )
      .limit(1);
    if (recent)
      return { reply: replies.safeAlready(s.lang), related: { type: 'check_in', id: recent.id } };
  }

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
  const members = r.consentAt
    ? await tx
        .select({ id: householdMembers.id, name: householdMembers.name })
        .from(householdMembers)
        .where(eq(householdMembers.residentId, r.id))
    : [];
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
  await tx.insert(checkIns).values(rows);
  const count = rows.reduce((sum, row) => sum + row.peopleCount, 0);
  return {
    reply: replies.safeReceived(s.lang, { count, barangayName: barangayName(s, barangayId) }),
    related: { type: 'check_in', id: rows[0]!.id },
  };
}
