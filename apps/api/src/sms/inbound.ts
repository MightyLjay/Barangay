import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { normalizePhMobile, parseSms, type ParsedSms } from '@barangay/shared';
import type { AppContext } from '../context';
import { barangays, residents, smsMessages } from '../db/schema';
import { queueSms, repliesInLastHour } from './queue';
import { replyLanguage } from './language';
import type { Outcome, Scope } from './commands/scope';
import { help } from './commands/help';
import { status, cancel, unreadable } from './commands/requests';
import { safe } from './commands/safe';
import { evac } from './commands/evac';
import { register, stop } from './commands/register';

export type InboundSms = {
  /** `android-gateway`, `webhook` (plain form) or `simulator` (development screen). */
  provider: string;
  providerMsgId: string | null;
  from: string;
  body: string;
  /** When the phone received it (gateway time); never later than now. */
  receivedAt?: Date;
};

/**
 * A person's full number that isn't a Philippine mobile (a relative abroad, a roaming SIM), as
 * opposed to a network's promo name or short code.
 */
function isFullNumber(sender: string): boolean {
  return /^\+?\d[\d\s().-]*$/.test(sender.trim()) && sender.replace(/\D/g, '').length >= 9;
}

export type InboundResult =
  { duplicate: true } | { duplicate: false; messageId: string; replyIds: string[] };

/**
 * Handles one incoming text: stores it, carries out the command, queues the reply. All in one
 * transaction, so if anything fails the gateway's retry starts clean — an emergency is never
 * stored as "already seen" without having been handled.
 */
export async function handleInboundSms(
  ctx: AppContext,
  received: InboundSms,
): Promise<InboundResult> {
  const orgId = ctx.defaultOrgId;
  // Postgres can't store a NUL character, and a text must never be lost over one.
  const sms = {
    ...received,
    from: received.from.replaceAll('\0', ''),
    body: received.body.replaceAll('\0', '').slice(0, 2000),
  };
  const phone = normalizePhMobile(sms.from);
  const at = new Date(Math.min(sms.receivedAt?.getTime() ?? Date.now(), Date.now()));

  let newRequestId: string | undefined;
  const result = await ctx.db.transaction(async (tx): Promise<InboundResult> => {
    const [stored] = await tx
      .insert(smsMessages)
      .values({
        orgId,
        direction: 'in',
        phone: phone ?? sms.from.slice(0, 40),
        body: sms.body,
        provider: sms.provider,
        providerMsgId: sms.providerMsgId,
        status: 'received',
        createdAt: at,
      })
      // The gateway retries webhooks: the same provider message id is handled once.
      .onConflictDoNothing()
      .returning({ id: smsMessages.id });
    if (!stored) return { duplicate: true } as const;

    // Network promos, bank codes, short codes: not a resident. Keep it, but don't answer. A text
    // from a number abroad isn't answered either, but it waits for a person: it may ask for help.
    if (!phone || !sms.body.trim()) {
      const forStaff = Boolean(sms.body.trim()) && isFullNumber(sms.from);
      await tx
        .update(smsMessages)
        .set(
          forStaff ? { parseStatus: 'failed' } : { parseStatus: 'ignored', handledAt: new Date() },
        )
        .where(eq(smsMessages.id, stored.id));
      return { duplicate: false, messageId: stored.id, replyIds: [] } as const;
    }

    const orgBarangays = await tx
      .select({ id: barangays.id, name: barangays.name })
      .from(barangays)
      .where(and(eq(barangays.orgId, orgId), isNull(barangays.archivedAt)))
      .orderBy(asc(barangays.name));
    const known = await tx
      .select()
      .from(residents)
      .where(and(eq(residents.orgId, orgId), eq(residents.phone, phone)))
      .orderBy(sql`${residents.consentAt} is null`, desc(residents.updatedAt));
    const names = known.flatMap((resident) => resident.displayName ?? []);
    const parsed = parseSms(sms.body, orgBarangays, names);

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
    newRequestId = outcome.isNewRequest ? outcome.related?.id : undefined;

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
      const sent = await repliesInLastHour(tx, orgId, phone, 'sms');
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
  if (newRequestId) ctx.push?.requestCreated(newRequestId); // only once it is really saved
  return result;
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
      return unreadable(s);
  }
}
