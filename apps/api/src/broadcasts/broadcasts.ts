import { and, desc, eq, gte, inArray, isNotNull, isNull, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  ALERTS_IN_BOOTSTRAP,
  ALERT_VISIBLE_HOURS,
  countSmsSegments,
  toGsm7,
  type Alert,
  type Broadcast,
  type BroadcastPreview,
  type SmsTextPreview,
} from '@barangay/shared';
import type { BroadcastInputSchema, SendBroadcastSchema, UiLanguage } from '@barangay/shared';
import type { z } from 'zod';
import type { AppContext } from '../context';
import type { Db, Tx } from '../db/client';
import {
  auditLogs,
  barangays,
  broadcasts,
  incidents,
  organizations,
  residents,
  smsMessages,
  users,
} from '../db/schema';
import { HttpError } from '../http';

type Input = z.output<typeof BroadcastInputSchema>;
type Recipient = { phone: string; language: UiLanguage };

const INSERT_CHUNK = 1000;
const optedOut = alias(residents, 'opted_out');

/**
 * Numbers that get an alert by SMS: registered for alerts (app checkbox or REG), in the chosen
 * barangays, one row per number (a shared family phone gets one text). A number that texted STOP
 * is left out — even if someone later ticks "SMS alerts" for it in the app, because STOP came
 * from the phone itself; texting REG turns it back on.
 */
async function recipients(db: Db | Tx, orgId: number, input: Input): Promise<Recipient[]> {
  const rows = await db
    .selectDistinctOn([residents.phone], { phone: residents.phone, language: residents.language })
    .from(residents)
    .where(
      and(
        eq(residents.orgId, orgId),
        isNotNull(residents.phone),
        eq(residents.smsAlerts, true),
        input.targetBarangayIds.length > 0
          ? inArray(residents.barangayId, input.targetBarangayIds)
          : undefined,
        notExists(
          db
            .select({ one: sql`1` })
            .from(optedOut)
            .where(
              and(
                eq(optedOut.orgId, residents.orgId),
                eq(optedOut.phone, residents.phone),
                eq(optedOut.smsOptOut, true),
              ),
            ),
        ),
      ),
    )
    // The most recently updated profile on a shared phone decides the language.
    .orderBy(residents.phone, desc(residents.updatedAt));
  return rows.map((r) => ({
    phone: r.phone!,
    // Tagalog speakers get the Tagalog version when there is one; everyone else English.
    language: r.language === 'tl' && input.bodyTl ? 'tl' : 'en',
  }));
}

/** The alert as it will arrive: "Demo Municipality: …", in plain GSM-7. */
function smsText(orgName: string, body: string): SmsTextPreview {
  const raw = `${orgName}: ${body.replace(/\s+/g, ' ').trim()}`;
  const text = toGsm7(raw);
  const { length, segments } = countSmsSegments(text);
  return { text, length, segments, changed: text !== raw };
}

async function checkTargets(db: Db | Tx, orgId: number, ids: number[]) {
  if (ids.length === 0) return;
  const found = await db
    .select({ id: barangays.id })
    .from(barangays)
    .where(
      and(eq(barangays.orgId, orgId), inArray(barangays.id, ids), isNull(barangays.archivedAt)),
    );
  if (found.length !== new Set(ids).size) {
    throw new HttpError(400, 'validation_error', 'Unknown barangay', [
      { path: 'targetBarangayIds', message: 'One of the barangays does not exist' },
    ]);
  }
}

async function orgName(db: Db | Tx, orgId: number) {
  const [org] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org!.name;
}

async function compute(ctx: AppContext, db: Db | Tx, orgId: number, input: Input) {
  await checkTargets(db, orgId, input.targetBarangayIds);
  const name = await orgName(db, orgId);
  const list = await recipients(db, orgId, input);
  const en = smsText(name, input.bodyEn);
  const tl = input.bodyTl ? smsText(name, input.bodyTl) : null;
  const tlCount = list.filter((r) => r.language === 'tl').length;
  const enCount = list.length - tlCount;
  const totalSegments = enCount * en.segments + tlCount * (tl?.segments ?? 0);
  const perSegment = ctx.env.SMS_COST_PER_SEGMENT > 0 ? ctx.env.SMS_COST_PER_SEGMENT : null;
  const preview: BroadcastPreview = {
    recipients: list.length,
    byLanguage: { en: enCount, tl: tlCount },
    sms: { en, tl },
    totalSegments,
    costPerSegment: perSegment,
    estimatedCost: perSegment === null ? null : Math.round(totalSegments * perSegment * 100) / 100,
  };
  return { preview, list };
}

export async function previewBroadcast(ctx: AppContext, orgId: number, input: Input) {
  return (await compute(ctx, ctx.db, orgId, input)).preview;
}

const SEND_AGAIN_MS = 24 * 3_600_000;

/**
 * The alert an earlier try with this `sendId` sent, if any. The activity log written with every
 * alert remembers the id; the lock makes a second try wait until the first is saved. A withdrawn
 * alert doesn't count: "sent" must mean residents see it.
 */
async function sentBefore(tx: Tx, orgId: number, sendId: string): Promise<number | null> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${sendId}, 0))`);
  const [entry] = await tx
    .select({ broadcastId: broadcasts.id })
    .from(auditLogs)
    .innerJoin(broadcasts, eq(sql`${broadcasts.id}::text`, auditLogs.entityId))
    .where(
      and(
        eq(auditLogs.orgId, orgId),
        gte(auditLogs.createdAt, new Date(Date.now() - SEND_AGAIN_MS)),
        eq(auditLogs.action, 'broadcast.send'),
        sql`${auditLogs.after} ->> 'sendId' = ${sendId}`,
        isNull(broadcasts.withdrawnAt),
      ),
    )
    .limit(1);
  return entry?.broadcastId ?? null;
}

/**
 * Sends an alert: saved (and shown in the app from the next `/bootstrap`), and — if asked — one
 * queued SMS per number through the bulk provider. The recipient list is worked out again here,
 * inside the transaction, so it is exactly who gets texted (people register during disasters).
 */
export async function sendBroadcast(
  ctx: AppContext,
  staff: { id: string; orgId: number },
  input: z.output<typeof SendBroadcastSchema>,
  audit: (tx: Tx, entry: { broadcastId: number; preview: BroadcastPreview }) => Promise<void>,
): Promise<number> {
  return ctx.db.transaction(async (tx) => {
    const earlier = input.sendId ? await sentBefore(tx, staff.orgId, input.sendId) : null;
    if (earlier !== null) return earlier;
    const { preview, list } = await compute(ctx, tx, staff.orgId, input);
    const [incident] = await tx
      .select({ id: incidents.id })
      .from(incidents)
      .where(and(eq(incidents.orgId, staff.orgId), eq(incidents.status, 'active')))
      .limit(1);
    const [row] = await tx
      .insert(broadcasts)
      .values({
        orgId: staff.orgId,
        incidentId: incident?.id ?? null,
        createdBy: staff.id,
        bodyEn: input.bodyEn,
        bodyTl: input.bodyTl,
        targetBarangayIds: input.targetBarangayIds,
        sendSms: input.sendSms,
        recipientCount: input.sendSms ? preview.recipients : 0,
        segmentCount: input.sendSms ? preview.totalSegments : 0,
      })
      .returning({ id: broadcasts.id });
    const broadcastId = row!.id;

    if (input.sendSms) {
      const now = new Date();
      for (let i = 0; i < list.length; i += INSERT_CHUNK) {
        await tx.insert(smsMessages).values(
          list.slice(i, i + INSERT_CHUNK).map((r) => ({
            orgId: staff.orgId,
            direction: 'out' as const,
            phone: r.phone,
            body: r.language === 'tl' && preview.sms.tl ? preview.sms.tl.text : preview.sms.en.text,
            provider: ctx.env.SMS_BULK_PROVIDER,
            status: 'queued' as const,
            broadcastId,
            nextAttemptAt: now,
          })),
        );
      }
    }
    await audit(tx, { broadcastId, preview });
    return broadcastId;
  });
}

/**
 * Alerts residents' phones get with `/bootstrap`: recent, not withdrawn, newest first. The newest
 * few for each barangay and for everyone, so a busy barangay can't push out the others' alerts.
 */
export async function recentAlerts(db: Db, orgId: number): Promise<Alert[]> {
  const rows = await db
    .select()
    .from(broadcasts)
    .where(
      and(
        eq(broadcasts.orgId, orgId),
        isNull(broadcasts.withdrawnAt),
        gte(broadcasts.createdAt, new Date(Date.now() - ALERT_VISIBLE_HOURS * 3_600_000)),
      ),
    )
    .orderBy(desc(broadcasts.createdAt));
  const kept = new Map<number | 'everyone', number>();
  return rows
    .filter(({ targetBarangayIds: ids }) => {
      const places = ids.length > 0 ? ids : (['everyone'] as const);
      const keep = places.some((place) => (kept.get(place) ?? 0) < ALERTS_IN_BOOTSTRAP);
      if (keep) for (const place of places) kept.set(place, (kept.get(place) ?? 0) + 1);
      return keep;
    })
    .map(toAlert);
}

function toAlert(row: typeof broadcasts.$inferSelect): Alert {
  return {
    id: row.id,
    bodyEn: row.bodyEn,
    bodyTl: row.bodyTl,
    targetBarangayIds: row.targetBarangayIds,
    createdAt: row.createdAt.toISOString(),
  };
}

const PAGE = 50;

/** Sent alerts with how their SMS went (staff). Pass `id` for just one. */
export async function listBroadcasts(db: Db, orgId: number, id?: number): Promise<Broadcast[]> {
  const rows = await db
    .select({ row: broadcasts, createdByName: users.name })
    .from(broadcasts)
    .leftJoin(users, eq(users.id, broadcasts.createdBy))
    .where(and(eq(broadcasts.orgId, orgId), id === undefined ? undefined : eq(broadcasts.id, id)))
    .orderBy(desc(broadcasts.createdAt))
    .limit(PAGE);
  const ids = rows.map((r) => r.row.id);
  const counts =
    ids.length === 0
      ? []
      : await db
          .select({
            broadcastId: smsMessages.broadcastId,
            status: smsMessages.status,
            count: sql<number>`count(*)::int`,
          })
          .from(smsMessages)
          .where(inArray(smsMessages.broadcastId, ids))
          .groupBy(smsMessages.broadcastId, smsMessages.status);
  return rows.map(({ row, createdByName }) => {
    const mine = counts.filter((c) => c.broadcastId === row.id);
    const sum = (...statuses: string[]) =>
      mine.filter((c) => statuses.includes(c.status)).reduce((n, c) => n + c.count, 0);
    return {
      ...toAlert(row),
      incidentId: row.incidentId,
      sendSms: row.sendSms,
      recipientCount: row.recipientCount,
      segmentCount: row.segmentCount,
      createdByName,
      withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
      delivery: { queued: sum('queued', 'sending'), sent: sum('sent'), failed: sum('failed') },
    };
  });
}

/**
 * Takes an alert off residents' screens and cancels its texts that haven't gone out yet.
 * Texts already sent can't be recalled — the admin should send a correction.
 */
export async function withdrawBroadcast(
  db: Db,
  orgId: number,
  id: number,
  audit: (tx: Tx, cancelled: number) => Promise<void>,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(broadcasts)
      .where(and(eq(broadcasts.id, id), eq(broadcasts.orgId, orgId)));
    if (!row) throw new HttpError(404, 'not_found', 'Alert not found');
    if (row.withdrawnAt) return;
    await tx.update(broadcasts).set({ withdrawnAt: new Date() }).where(eq(broadcasts.id, id));
    const cancelled = await tx
      .update(smsMessages)
      .set({ status: 'failed', error: 'Withdrawn before sending', nextAttemptAt: null })
      // 'sending' too: a call that fails or a lease that runs out would otherwise send it later.
      .where(
        and(eq(smsMessages.broadcastId, id), inArray(smsMessages.status, ['queued', 'sending'])),
      )
      .returning({ id: smsMessages.id });
    await audit(tx, cancelled.length);
  });
}
