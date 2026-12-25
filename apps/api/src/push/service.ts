import { and, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import { generateVAPIDKeys } from 'web-push';
import {
  NEED_RANK,
  type PushNotice,
  type PushSubscriptionInput,
  type UiLanguage,
} from '@barangay/shared';
import type { Db } from '../db/client';
import { describeError } from '../db/errors';
import {
  barangays,
  helpRequests,
  pushKeys,
  pushSubscriptions,
  staffSessions,
  userBarangays,
  users,
} from '../db/schema';
import { canSee } from '../help/scope';
import { sendWebPush, type Phone, type PushKeyPair, type SendPush } from './send';
import { newRequestNotice, signedOutNotice, turnedOnNotice } from './texts';

export type { SendPush, SendResult } from './send';

/** The first request goes out at once; what arrives in the next seconds goes together. */
const GAP_MS = 10_000;
const RETRY_MS = 5_000;
/** A cap on what one request can set in motion; the phones that opened the app last come first. */
const MAX_PHONES = 500;
const AT_ONCE = 25;
const DEMO_VISIT_MS = 60 * 60_000;

type Options = {
  send?: SendPush;
  /** Who push services may contact about these notifications: a web address of this project. */
  contact?: string;
  /** The public demo: say so in every notification, and stop an hour after the last visit. */
  demo?: boolean;
  gapMs?: number;
  retryMs?: number;
};

export type StaffPush = Awaited<ReturnType<typeof createStaffPush>>;

/** The server's own key pair, made on the first start and kept (schema.ts, pushKeys). */
async function loadKeys(db: Db): Promise<PushKeyPair> {
  const saved = () => db.select().from(pushKeys);
  if ((await saved()).length === 0) {
    // Two servers starting at once: the first one's pair stays.
    await db.insert(pushKeys).values(generateVAPIDKeys()).onConflictDoNothing();
  }
  const [pair] = await saved();
  return pair!;
}

/**
 * Notifications for staff whose app is closed. Nothing waits for them: a request is saved and
 * answered first, and if a notification fails, the list on every open staff screen still shows it.
 */
export async function createStaffPush(db: Db, options: Options = {}) {
  const { gapMs = GAP_MS, retryMs = RETRY_MS, demo = false } = options;
  const handOver =
    options.send ?? sendWebPush(options.contact ?? 'https://project-barangay.example');
  const send = (phone: Phone, notice: PushNotice) =>
    handOver(phone, demo ? { ...notice, title: `Demo · ${notice.title}` } : notice, keys);
  const keys = await loadKeys(db);

  let waiting = new Set<string>();
  let timer: NodeJS.Timeout | null = null;
  let lastRound = -Infinity;

  async function deliver(phone: Phone, notice: PushNotice) {
    let result = await send(phone, notice);
    if (result === 'failed') {
      await new Promise((resolve) => setTimeout(resolve, retryMs).unref());
      result = await send(phone, notice);
    }
    if (result === 'gone') {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, phone.endpoint));
    }
  }

  async function endSignedOut(phone: typeof pushSubscriptions.$inferSelect) {
    await deliver(phone, signedOutNotice(phone.language as UiLanguage));
    await turnOff(phone.sessionHash); // by the old sign-in: they may have signed in again just now
  }

  async function turnOff(sessionHash: string) {
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.sessionHash, sessionHash));
  }

  /** Tells everyone who may see them about the requests that nobody has taken since. */
  async function tellStaff(ids: string[]) {
    const requests = await db
      .select({ row: helpRequests, barangayName: barangays.name })
      .from(helpRequests)
      .leftJoin(barangays, eq(barangays.id, helpRequests.barangayId))
      .where(
        and(
          inArray(helpRequests.id, ids),
          eq(helpRequests.status, 'new'),
          isNull(helpRequests.duplicateOf),
        ),
      );
    if (requests.length === 0) return;
    requests.sort(
      (a, b) =>
        NEED_RANK[a.row.type] - NEED_RANK[b.row.type] ||
        a.row.receivedAt.getTime() - b.row.receivedAt.getTime(),
    );

    const phones = await db
      .select({ phone: pushSubscriptions, user: users, signedInUntil: staffSessions.expiresAt })
      .from(pushSubscriptions)
      .innerJoin(staffSessions, eq(staffSessions.tokenHash, pushSubscriptions.sessionHash))
      .innerJoin(users, eq(users.id, staffSessions.userId))
      .where(
        and(
          eq(users.isActive, true),
          demo
            ? gt(pushSubscriptions.lastOpenedAt, new Date(Date.now() - DEMO_VISIT_MS))
            : undefined,
        ),
      )
      .orderBy(desc(pushSubscriptions.lastOpenedAt))
      .limit(MAX_PHONES);
    if (phones.length === 0) return;
    const areas = await db
      .select()
      .from(userBarangays)
      .where(inArray(userBarangays.userId, [...new Set(phones.map(({ user }) => user.id))]));

    const jobs = phones.flatMap(({ phone, user, signedInUntil }) => {
      // Not silently: somebody may be counting on this phone.
      if (signedInUntil <= new Date()) return [() => endSignedOut(phone)];
      const barangayIds = areas.filter((a) => a.userId === user.id).map((a) => a.barangayId);
      const news = requests.filter(
        ({ row }) => row.createdByUserId !== user.id && canSee({ ...user, barangayIds }, row),
      );
      if (news.length === 0) return [];
      const notice = newRequestNotice(
        phone.language as UiLanguage,
        news.map(({ row, barangayName }) => ({ ...row, barangayName })),
      );
      return [() => deliver(phone, notice)];
    });
    for (let i = 0; i < jobs.length; i += AT_ONCE) {
      const results = await Promise.allSettled(jobs.slice(i, i + AT_ONCE).map((job) => job()));
      for (const result of results) {
        if (result.status === 'rejected')
          console.error('Notification not sent:', describeError(result.reason));
      }
    }
  }

  return {
    publicKey: keys.publicKey,

    /** Call it once the request is saved. It returns at once and never throws. */
    requestCreated(id: string) {
      waiting.add(id);
      if (timer) return; // goes along with the round that is due
      const wait = Math.max(0, lastRound + gapMs - Date.now());
      timer = setTimeout(() => {
        const ids = [...waiting];
        waiting = new Set();
        timer = null;
        lastRound = Date.now();
        tellStaff(ids).catch((error: unknown) =>
          console.error('Responders were not notified:', describeError(error)),
        );
      }, wait);
      timer.unref();
    },

    /**
     * Saves a phone. A new one is sent a first notification and saved only if its push service
     * takes it, so "on" always means that it worked. Returns whether it is on.
     */
    async turnOn(sessionHash: string, input: PushSubscriptionInput): Promise<boolean> {
      const { endpoint, keys: phoneKeys, language } = input;
      const phone = { endpoint, ...phoneKeys, language };
      const [known] = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, endpoint));
      if (!known && (await send(phone, turnedOnNotice(language))) !== 'sent') return false;
      await db.transaction(async (tx) => {
        // One address per sign-in: a browser that made a new one no longer listens to the old.
        await tx
          .delete(pushSubscriptions)
          .where(
            and(
              eq(pushSubscriptions.sessionHash, sessionHash),
              ne(pushSubscriptions.endpoint, endpoint),
            ),
          );
        await tx
          .insert(pushSubscriptions)
          .values({ ...phone, sessionHash })
          .onConflictDoUpdate({
            target: pushSubscriptions.endpoint,
            set: { ...phoneKeys, language, sessionHash, lastOpenedAt: new Date() },
          });
      });
      return true;
    },

    turnOff,
  };
}
