import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { OPEN_HELP_STATUSES, type ParsedSms } from '@barangay/shared';
import { helpRequestEvents, helpRequests, householdMembers } from '../../db/schema';
import { findPossibleDuplicate } from '../../help/duplicates';
import { replies } from '../replies';
import {
  REPEAT_WINDOW_MS,
  MAX_NOTE,
  type Outcome,
  type Scope,
  barangayName,
  exampleBarangay,
  registered,
  activeIncidentId,
  fromThisNumber,
} from './scope';
import { followMerge, isOpen } from './requests';

const placeWords = (landmark: string) =>
  landmark
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 3 && !['tabi', 'likod', 'harap', 'near', 'malapit'].includes(w));

/** Another number of people at a place with nothing in common: one phone, two families. */
function isAnotherFamily(
  p: { peopleCount: number | null; landmark: string | null },
  main: { peopleCount: number; landmark: string | null },
): boolean {
  if (p.peopleCount === null || p.peopleCount === main.peopleCount) return false;
  if (!p.landmark || !main.landmark) return false;
  const known = placeWords(main.landmark);
  return !placeWords(p.landmark).some((w) => known.includes(w));
}

/** HELP / TULONG: a request for help, or more detail for the one just sent. */
export async function help(s: Scope, p: Extract<ParsedSms, { command: 'HELP' }>): Promise<Outcome> {
  const { tx } = s;
  const note = `SMS: ${s.body}`.slice(0, MAX_NOTE);

  // A second text within 15 minutes is usually the same emergency resent, or with more detail
  // ("we're in San Isidro") — add it to the first request and fill in what it was missing.
  // A different need or place is a new request (flagged as a possible duplicate for a person to
  // judge): folding "RESCUE" into an earlier "FOOD" request would hide the rescue.
  const [recent] = await tx
    .select()
    .from(helpRequests)
    .where(
      and(
        fromThisNumber(s),
        eq(helpRequests.source, 'sms'),
        inArray(helpRequests.status, [...OPEN_HELP_STATUSES]),
        gte(helpRequests.receivedAt, new Date(Date.now() - REPEAT_WINDOW_MS)),
      ),
    )
    .orderBy(desc(helpRequests.receivedAt))
    .limit(1);
  const followed = recent ? await followMerge(s, recent) : null;
  // Merged into a request that has since closed: this is news, not a repeat — open a new one.
  const main = followed && isOpen(followed.status) ? followed : null;
  const sameEmergency =
    main !== null &&
    (!p.typeGiven || main.type === 'other' || main.type === p.type) &&
    (p.barangayId === null || main.barangayId === null || main.barangayId === p.barangayId) &&
    !isAnotherFamily(p, main);
  if (main && sameEmergency) {
    await tx
      .update(helpRequests)
      .set({
        barangayId: main.barangayId ?? p.barangayId,
        type: main.type === 'other' && p.typeGiven ? p.type : main.type,
        landmark: main.landmark ?? p.landmark,
        peopleCount:
          p.peopleCount && p.peopleCount > main.peopleCount ? p.peopleCount : main.peopleCount,
        updatedAt: new Date(),
      })
      .where(eq(helpRequests.id, main.id));
    await tx.insert(helpRequestEvents).values({
      id: crypto.randomUUID(),
      helpRequestId: main.id,
      actorResidentId: main.residentId,
      kind: 'note',
      note,
      clientCreatedAt: s.at,
    });
    return {
      reply: replies.helpAlready(s.lang, { ref: main.refCode, status: main.status }),
      related: { type: 'help_request', id: main.id },
    };
  }

  const resident = registered(s) ?? s.known[0] ?? null;
  let peopleCount = p.peopleCount;
  if (peopleCount === null && resident?.consentAt) {
    const [household] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(householdMembers)
      .where(and(eq(householdMembers.residentId, resident.id), ne(householdMembers.name, '')));
    peopleCount = 1 + (household?.count ?? 0);
  }
  const id = crypto.randomUUID();
  const barangayId = p.barangayId ?? resident?.barangayId ?? null;
  const possibleDuplicateOf = await findPossibleDuplicate(tx, {
    id,
    orgId: s.orgId,
    residentId: resident?.id ?? null,
    reporterPhone: s.phone,
    type: p.type,
    lat: null,
    lng: null,
  });
  const [row] = await tx
    .insert(helpRequests)
    .values({
      id,
      orgId: s.orgId,
      incidentId: await activeIncidentId(s),
      residentId: resident?.id ?? null,
      reporterPhone: s.phone,
      reporterName: resident?.displayName ?? null,
      type: p.type,
      peopleCount: peopleCount ?? 1,
      barangayId,
      landmark: p.landmark,
      notes: note,
      possibleDuplicateOf,
      source: 'sms',
      // Anyone can text; only a number someone registered is treated as known.
      verified: Boolean(registered(s)),
      clientCreatedAt: s.at,
    })
    .returning({ refCode: helpRequests.refCode });
  await tx.insert(helpRequestEvents).values({
    id: crypto.randomUUID(),
    helpRequestId: id,
    actorResidentId: resident?.id ?? null,
    kind: 'created',
    toStatus: 'new',
    clientCreatedAt: s.at,
  });

  const ref = row!.refCode;
  return {
    reply:
      barangayId === null
        ? replies.helpNeedsPlace(s.lang, { ref, exampleBarangay: exampleBarangay(s) })
        : replies.helpReceived(s.lang, {
            ref,
            type: p.type,
            // Not in the text: don't confirm a number nobody said.
            peopleCount,
            barangayName: barangayName(s, barangayId),
          }),
    related: { type: 'help_request', id },
    isNewRequest: true,
  };
}
