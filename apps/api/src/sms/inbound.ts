import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import {
  OPEN_HELP_STATUSES,
  PRIVACY_NOTICE_VERSION,
  canTransition,
  effectiveFacilityStatus,
  normalizePhMobile,
  parseSms,
  type HelpRequestStatus,
  type ParsedSms,
} from '@barangay/shared';
import type { AppContext } from '../context';
import type { Tx } from '../db/client';
import {
  barangays,
  checkIns,
  facilities,
  helpRequestEvents,
  helpRequests,
  householdMembers,
  incidents,
  residents,
  smsMessages,
} from '../db/schema';
import { findPossibleDuplicate, releaseDuplicates, tellMainRequest } from '../help/duplicates';
import { queueSms, repliesInLastHour } from './queue';
import { replies, type ReplyLanguage } from './replies';

/** Same number, same command within this window → "already received" instead of a new record. */
const REPEAT_WINDOW_MS = 15 * 60_000;
const MAX_NOTE = 500;

export type InboundSms = {
  /** `android-gateway`, `webhook` (plain form) or `simulator` (development screen). */
  provider: string;
  providerMsgId: string | null;
  from: string;
  body: string;
  /** When the phone received it (gateway time); never later than now. */
  receivedAt?: Date;
};

export type InboundResult =
  { duplicate: true } | { duplicate: false; messageId: string; replyIds: string[] };

type Resident = typeof residents.$inferSelect;
type Barangay = { id: number; name: string };

/** What handling one command produced. */
type Outcome = {
  reply: string | null;
  related?: { type: 'help_request' | 'resident' | 'check_in'; id: string };
};

type Scope = {
  tx: Tx;
  orgId: number;
  phone: string;
  body: string;
  at: Date;
  lang: ReplyLanguage;
  barangays: Barangay[];
  /** Every resident row with this number, the registered (consented) ones first. */
  known: Resident[];
};

/**
 * Handles one incoming text: stores it, carries out the command, queues the reply. All in one
 * transaction, so if anything fails the gateway's retry starts clean — an emergency is never
 * stored as "already seen" without having been handled.
 */
export async function handleInboundSms(ctx: AppContext, sms: InboundSms): Promise<InboundResult> {
  const orgId = ctx.defaultOrgId;
  const phone = normalizePhMobile(sms.from);
  const at = new Date(Math.min(sms.receivedAt?.getTime() ?? Date.now(), Date.now()));

  return ctx.db.transaction(async (tx) => {
    const [stored] = await tx
      .insert(smsMessages)
      .values({
        orgId,
        direction: 'in',
        phone: phone ?? sms.from.slice(0, 40),
        body: sms.body.slice(0, 2000),
        provider: sms.provider,
        providerMsgId: sms.providerMsgId,
        status: 'received',
        createdAt: at,
      })
      // The gateway retries webhooks: the same provider message id is handled once.
      .onConflictDoNothing()
      .returning({ id: smsMessages.id });
    if (!stored) return { duplicate: true } as const;

    // Network promos, bank codes, short codes: not a resident. Keep it, but don't answer.
    if (!phone || !sms.body.trim()) {
      await tx
        .update(smsMessages)
        .set({ parseStatus: 'ignored', handledAt: new Date() })
        .where(eq(smsMessages.id, stored.id));
      return { duplicate: false, messageId: stored.id, replyIds: [] } as const;
    }

    const orgBarangays = await tx
      .select({ id: barangays.id, name: barangays.name })
      .from(barangays)
      .where(and(eq(barangays.orgId, orgId), isNull(barangays.archivedAt)))
      .orderBy(asc(barangays.name));
    const parsed = parseSms(sms.body, orgBarangays);
    const known = await tx
      .select()
      .from(residents)
      .where(and(eq(residents.orgId, orgId), eq(residents.phone, phone)))
      .orderBy(sql`${residents.consentAt} is null`, desc(residents.updatedAt));

    const scope: Scope = {
      tx,
      orgId,
      phone,
      body: sms.body.replace(/\s+/g, ' ').trim(),
      at,
      lang: await replyLanguage(
        tx,
        { orgId, phone, messageId: stored.id },
        parsed,
        known[0],
        sms.body,
      ),
      barangays: orgBarangays,
      known,
    };
    const outcome = await carryOut(scope, parsed);

    await tx
      .update(smsMessages)
      .set({
        parsedCommand: parsed.command,
        parseStatus: parsed.command ? 'ok' : 'failed',
        // Commands are handled by the server; unreadable texts wait for a person.
        handledAt: parsed.command ? new Date() : null,
        relatedType: outcome.related?.type ?? null,
        relatedId: outcome.related?.id ?? null,
      })
      .where(eq(smsMessages.id, stored.id));

    const replyIds: string[] = [];
    if (outcome.reply) {
      const sent = await repliesInLastHour(tx, orgId, phone);
      // Over the cap: the command still counts (a HELP is still created), only the reply is skipped.
      if (sent < ctx.env.SMS_REPLY_LIMIT_PER_HOUR) {
        const row = await queueSms(tx, {
          orgId,
          phone,
          body: outcome.reply,
          provider: ctx.env.SMS_PROVIDER,
          relatedType: 'sms',
          relatedId: stored.id,
        });
        replyIds.push(row.id);
      }
    }
    return { duplicate: false, messageId: stored.id, replyIds } as const;
  });
}

/** Words that only show up in Tagalog texts ("pls po tulong baha na dito"). */
const TAGALOG_WORDS = new Set([
  'po',
  'opo',
  'tulong',
  'saklolo',
  'salamat',
  'mga',
  'ang',
  'ng',
  'namin',
  'natin',
  'kami',
  'kayo',
  'paano',
  'saan',
  'dito',
  'wala',
  'baha',
]);

/**
 * The keyword's language; for neutral words (STATUS, EVAC…) the resident's; for a number we don't
 * know, Tagalog if the text has Tagalog words in it, or the language of their last keyword (TULONG,
 * then STATUS: both answers in Tagalog); else English.
 */
async function replyLanguage(
  tx: Tx,
  sender: { orgId: number; phone: string; messageId: string },
  parsed: ParsedSms,
  resident: Resident | undefined,
  body: string,
): Promise<ReplyLanguage> {
  const fromKeyword = keywordLanguage(parsed);
  if (fromKeyword) return fromKeyword;
  if (resident) return resident.language === 'tl' ? 'tl' : 'en';
  const words = body.toLowerCase().split(/[^a-z]+/);
  if (words.some((w) => TAGALOG_WORDS.has(w))) return 'tl';
  const earlier = await tx
    .select({ body: smsMessages.body })
    .from(smsMessages)
    .where(
      and(
        eq(smsMessages.orgId, sender.orgId),
        eq(smsMessages.phone, sender.phone),
        eq(smsMessages.direction, 'in'),
        ne(smsMessages.id, sender.messageId),
      ),
    )
    .orderBy(desc(smsMessages.createdAt))
    .limit(5);
  for (const text of earlier) {
    const language = keywordLanguage(parseSms(text.body, []));
    if (language) return language;
  }
  return 'en';
}

/** Bisaya keywords get English until a native speaker writes the replies (Q4). */
function keywordLanguage(parsed: ParsedSms): ReplyLanguage | null {
  if (!parsed.command || !parsed.language) return null;
  return parsed.language === 'tl' ? 'tl' : 'en';
}

function carryOut(s: Scope, parsed: ParsedSms): Promise<Outcome> {
  switch (parsed.command) {
    case 'HELP':
      return help(s, parsed);
    case 'SAFE':
      return safe(s, parsed);
    case 'STATUS':
      return status(s, parsed.ref);
    case 'CANCEL':
      return cancel(s, parsed.ref);
    case 'EVAC':
      return evac(s, parsed.barangayId);
    case 'REG':
      return register(s, parsed);
    case 'STOP':
      return stop(s);
    case null:
      return Promise.resolve({ reply: replies.unreadable(s.lang) });
  }
}

const barangayName = (s: Scope, id: number | null) =>
  s.barangays.find((b) => b.id === id)?.name ?? null;
const exampleBarangay = (s: Scope) => s.barangays[0]?.name ?? 'Poblacion';
/** A number counts as registered once someone agreed to the privacy notice (app or REG). */
const registered = (s: Scope) => s.known.find((r) => r.consentAt !== null) ?? null;

async function activeIncidentId(s: Scope): Promise<number | null> {
  const [incident] = await s.tx
    .select({ id: incidents.id })
    .from(incidents)
    .where(and(eq(incidents.orgId, s.orgId), eq(incidents.status, 'active')));
  return incident?.id ?? null;
}

/** Requests that belong to this number: sent from it, or by a resident registered with it. */
function fromThisNumber(s: Scope) {
  const ids = s.known.map((r) => r.id);
  return and(
    eq(helpRequests.orgId, s.orgId),
    ids.length > 0
      ? or(eq(helpRequests.reporterPhone, s.phone), inArray(helpRequests.residentId, ids))
      : eq(helpRequests.reporterPhone, s.phone),
  );
}

// ── HELP ──────────────────────────────────────────────────────────────────────────────────────

async function help(s: Scope, p: Extract<ParsedSms, { command: 'HELP' }>): Promise<Outcome> {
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
    (p.barangayId === null || main.barangayId === null || main.barangayId === p.barangayId);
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
      .where(eq(householdMembers.residentId, resident.id));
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
            peopleCount: peopleCount ?? 1,
            barangayName: barangayName(s, barangayId),
          }),
    related: { type: 'help_request', id },
  };
}

/** A request merged into another answers with the one responders are working on. */
async function followMerge(s: Scope, request: typeof helpRequests.$inferSelect) {
  if (!request.duplicateOf) return request;
  const [main] = await s.tx
    .select()
    .from(helpRequests)
    .where(eq(helpRequests.id, request.duplicateOf));
  return main ?? request;
}

// ── STATUS / CANCEL ───────────────────────────────────────────────────────────────────────────

/**
 * This number's request (by ref, or the latest). `follow`: answer with the request it was merged
 * into, which is the one responders work on — right for STATUS, wrong for CANCEL, which must only
 * ever touch this number's own report (DESIGN §6).
 */
async function findRequest(s: Scope, ref: number | null, openOnly = false, follow = true) {
  const [row] = await s.tx
    .select()
    .from(helpRequests)
    .where(
      and(
        fromThisNumber(s),
        ref === null ? undefined : eq(helpRequests.refCode, ref),
        openOnly ? inArray(helpRequests.status, [...OPEN_HELP_STATUSES]) : undefined,
      ),
    )
    .orderBy(desc(helpRequests.receivedAt))
    .limit(1);
  if (!row) return null;
  return follow ? followMerge(s, row) : row;
}

async function status(s: Scope, ref: number | null): Promise<Outcome> {
  const request = await findRequest(s, ref);
  if (!request) {
    return {
      reply: ref === null ? replies.statusNone(s.lang) : replies.statusNotFound(s.lang, ref),
    };
  }
  return {
    reply: replies.status(s.lang, {
      ref: request.refCode,
      status: request.status,
      at: request.updatedAt,
    }),
    related: { type: 'help_request', id: request.id },
  };
}

function isOpen(status: HelpRequestStatus) {
  return (OPEN_HELP_STATUSES as readonly string[]).includes(status);
}

async function cancel(s: Scope, ref: number | null): Promise<Outcome> {
  // Without a number, cancel the latest open one — never an old, closed one.
  const request = await findRequest(s, ref, ref === null, false);
  if (!request) {
    return {
      reply: ref === null ? replies.statusNone(s.lang) : replies.statusNotFound(s.lang, ref),
    };
  }
  const related = { type: 'help_request' as const, id: request.id };
  if (!isOpen(request.status)) {
    return {
      reply: replies.alreadyClosed(s.lang, { ref: request.refCode, status: request.status }),
      related,
    };
  }
  const now = new Date();
  if (canTransition(request.status, 'cancelled', 'resident')) {
    // The status is checked again in the UPDATE, so a responder's change in between wins.
    const updated = await s.tx
      .update(helpRequests)
      .set({ status: 'cancelled', resolvedAt: now, updatedAt: now })
      .where(and(eq(helpRequests.id, request.id), eq(helpRequests.status, request.status)))
      .returning({ id: helpRequests.id });
    if (updated.length > 0) {
      await s.tx.insert(helpRequestEvents).values({
        id: crypto.randomUUID(),
        helpRequestId: request.id,
        actorResidentId: request.residentId,
        kind: 'status',
        fromStatus: request.status,
        toStatus: 'cancelled',
        note: `SMS: ${s.body}`.slice(0, MAX_NOTE),
        clientCreatedAt: s.at,
      });
      await releaseDuplicates(s.tx, request.id, now);
      await tellMainRequest(s.tx, request, { note: mainNote(s, request), at: s.at }, now);
      return { reply: replies.cancelled(s.lang, request.refCode), related };
    }
  }
  // Someone is already on the way: keep the request open, tell responders (DESIGN §7).
  await s.tx.insert(helpRequestEvents).values({
    id: crypto.randomUUID(),
    helpRequestId: request.id,
    actorResidentId: request.residentId,
    kind: 'cancel_requested',
    fromStatus: request.status,
    note: `SMS: ${s.body}`.slice(0, MAX_NOTE),
    clientCreatedAt: s.at,
  });
  await s.tx.update(helpRequests).set({ updatedAt: now }).where(eq(helpRequests.id, request.id));
  // A merged report is hidden from responders: the main request is where they will see it.
  await tellMainRequest(s.tx, request, { note: mainNote(s, request), at: s.at }, now);
  return {
    reply: replies.cancelTooLate(s.lang, { ref: request.refCode, status: request.status }),
    related,
  };
}

/** The note on the main request: which merged report the text was about. */
function mainNote(s: Scope, report: { refCode: number }) {
  return `SMS #${report.refCode}: ${s.body}`.slice(0, MAX_NOTE);
}

// ── SAFE ──────────────────────────────────────────────────────────────────────────────────────

async function safe(s: Scope, p: Extract<ParsedSms, { command: 'SAFE' }>): Promise<Outcome> {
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

// ── EVAC ──────────────────────────────────────────────────────────────────────────────────────

async function evac(s: Scope, asked: number | null): Promise<Outcome> {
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

// ── REG / STOP ────────────────────────────────────────────────────────────────────────────────

async function register(s: Scope, p: Extract<ParsedSms, { command: 'REG' }>): Promise<Outcome> {
  const { tx } = s;
  const appResident = s.known.find((r) => r.deviceTokenHash !== null && r.consentAt !== null);
  const smsResident = s.known.find((r) => r.deviceTokenHash === null) ?? null;
  const barangayId = p.barangayId ?? appResident?.barangayId ?? smsResident?.barangayId ?? null;
  if (barangayId === null) return { reply: replies.regNeedsBarangay(s.lang, exampleBarangay(s)) };

  let id: string;
  if (appResident) {
    // Registered in the app already: the app owns name and barangay; just turn alerts on.
    await tx
      .update(residents)
      .set({ smsAlerts: true, smsOptOut: false, updatedAt: new Date() })
      .where(eq(residents.id, appResident.id));
    id = appResident.id;
  } else {
    // Texting REG is the person asking for alerts: that is their consent, recorded as such.
    const fields = {
      displayName: p.name ?? smsResident?.displayName ?? null,
      barangayId,
      language: s.lang,
      smsAlerts: true,
      smsOptOut: false,
      consentVersion: `sms:${PRIVACY_NOTICE_VERSION}`,
      consentAt: new Date(),
      updatedAt: new Date(),
    };
    if (smsResident) {
      await tx.update(residents).set(fields).where(eq(residents.id, smsResident.id));
      id = smsResident.id;
    } else {
      id = crypto.randomUUID();
      await tx.insert(residents).values({ id, orgId: s.orgId, phone: s.phone, ...fields });
    }
  }
  // STOP blocks the whole number (every profile on it), so REG from that number lifts it for all.
  // Their updated_at is left alone: the profile just used decides the alert language.
  const blocked = s.known.filter((r) => r.smsOptOut && r.id !== id).map((r) => r.id);
  if (blocked.length > 0) {
    await tx.update(residents).set({ smsOptOut: false }).where(inArray(residents.id, blocked));
  }
  return {
    reply: replies.regDone(s.lang, { barangayName: barangayName(s, barangayId) ?? '' }),
    related: { type: 'resident', id },
  };
}

async function stop(s: Scope): Promise<Outcome> {
  if (s.known.length > 0) {
    await s.tx
      .update(residents)
      .set({ smsOptOut: true, updatedAt: new Date() })
      .where(
        inArray(
          residents.id,
          s.known.map((r) => r.id),
        ),
      );
  }
  return { reply: replies.stopDone(s.lang) };
}
