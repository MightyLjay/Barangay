import { createHmac, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { PRIVACY_NOTICE_VERSION } from '@barangay/shared';
import {
  checkIns,
  helpRequestEvents,
  helpRequests,
  householdMembers,
  residents,
  smsMessages,
} from '../src/db/schema';
import { drainSmsQueue, recordDeliveryReport } from '../src/sms/queue';
import { SmsSendError, type SmsProvider } from '../src/sms/providers';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

const TOKEN = 'test-webhook-token-0123456789';
const SIGNING_KEY = 'test-signing-key';

let t: TestApp;
let admin: string;
let responder: string;
let nextId = 1;

/** What SMS Gateway for Android posts for one received text. */
function received(sender: string, message: string, messageId = `m${nextId++}`) {
  return {
    deviceId: 'device-1',
    event: 'sms:received',
    id: `evt-${messageId}`,
    webhookId: 'wh-1',
    payload: { messageId, message, sender, receivedAt: new Date().toISOString() },
  };
}

function text(sender: string, message: string, messageId?: string) {
  return t.call('POST', `/webhooks/sms/inbound?token=${TOKEN}`, {
    body: received(sender, message, messageId),
  });
}

async function repliesTo(phone: string) {
  const rows = await t.db
    .select({ body: smsMessages.body, status: smsMessages.status })
    .from(smsMessages)
    .where(and(eq(smsMessages.phone, phone), eq(smsMessages.direction, 'out')))
    .orderBy(asc(smsMessages.createdAt));
  return rows.map((r) => r.body);
}

async function requestsFrom(phone: string) {
  return t.db
    .select()
    .from(helpRequests)
    .where(eq(helpRequests.reporterPhone, phone))
    .orderBy(asc(helpRequests.refCode));
}

beforeAll(async () => {
  t = await startTestApp({
    SMS_WEBHOOK_TOKEN: TOKEN,
    SMS_WEBHOOK_SIGNING_KEY: SIGNING_KEY,
    SMS_REPLY_LIMIT_PER_HOUR: '6',
  });
  admin = await t.login(ADMIN);
  responder = await t.login(RESPONDER);
});
afterAll(() => t.close());

describe('SMS webhook', () => {
  it('accepts only the gateway: shared token or a fresh signature', async () => {
    const body = received('09171110001', 'STATUS');
    expect((await t.call('POST', '/webhooks/sms/inbound', { body })).status).toBe(401);
    expect((await t.call('POST', '/webhooks/sms/inbound?token=wrong', { body })).status).toBe(401);

    const raw = JSON.stringify(received('09171110001', 'STATUS'));
    const sign = (timestamp: string) =>
      createHmac('sha256', SIGNING_KEY)
        .update(raw + timestamp)
        .digest('hex');
    const post = (timestamp: string, signature: string) =>
      fetch(`${t.base}/webhooks/sms/inbound`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-timestamp': timestamp,
          'x-signature': signature,
        },
        body: raw,
      });
    const now = String(Math.floor(Date.now() / 1000));
    expect((await post(now, sign(now))).status).toBe(200);
    const tampered = sign(now).replace(/.$/, (c) => (c === '0' ? '1' : '0'));
    expect((await post(now, tampered)).status).toBe(401);
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    expect((await post(old, sign(old))).status).toBe(401); // replayed later
  });

  it('turns HELP into a help request and answers with its number, once per message', async () => {
    const phone = '+639171110002';
    const first = await text('09171110002', 'TULONG SAGIP 5 San Isidro tabi ng kapilya', 'dup-1');
    expect(first.body).toEqual({ ok: true, received: 1, duplicates: 0 });
    // The gateway retries the same message: handled once.
    const retry = await text('09171110002', 'TULONG SAGIP 5 San Isidro tabi ng kapilya', 'dup-1');
    expect(retry.body).toEqual({ ok: true, received: 1, duplicates: 1 });

    const [request, ...others] = await requestsFrom(phone);
    expect(others).toHaveLength(0);
    expect(request).toMatchObject({
      type: 'rescue',
      peopleCount: 5,
      landmark: 'tabi ng kapilya',
      source: 'sms',
      verified: false,
      status: 'new',
      notes: 'SMS: TULONG SAGIP 5 San Isidro tabi ng kapilya',
    });
    expect(request!.incidentId).not.toBeNull();
    expect(await repliesTo(phone)).toEqual([
      `Natanggap ang TULONG #${request!.refCode} (SAGIP, 5 tao, San Isidro). I-text ang STATUS ${request!.refCode} para sa update. Kung lumala, tumawag sa 911.`,
    ]);

    // Responders see it in their list like any other request.
    const list = await t.call('GET', '/help-requests', { token: responder });
    expect(list.body.items.some((r: { id: string }) => r.id === request!.id)).toBe(true);
  });

  it('never drops an emergency, and a follow-up text fills in the place', async () => {
    const phone = '+639171110003';
    await text(phone, 'HELP');
    const [request] = await requestsFrom(phone);
    expect(request).toMatchObject({ type: 'other', barangayId: null, peopleCount: 1 });
    expect((await repliesTo(phone))[0]).toContain(
      `Received HELP #${request!.refCode}. Where are you?`,
    );

    // No barangay yet: every responder sees it, not only those of one area.
    const list = await t.call('GET', '/help-requests', { token: responder });
    expect(list.body.items.some((r: { id: string }) => r.id === request!.id)).toBe(true);

    await text(phone, 'HELP MEDICAL 3 Poblacion near the plaza');
    const after = await requestsFrom(phone);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      type: 'medical',
      peopleCount: 3,
      landmark: 'near the plaza',
    });
    expect(after[0]!.barangayId).not.toBeNull();
    const notes = await t.db
      .select({ kind: helpRequestEvents.kind, note: helpRequestEvents.note })
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.helpRequestId, request!.id));
    expect(notes).toContainEqual({
      kind: 'note',
      note: 'SMS: HELP MEDICAL 3 Poblacion near the plaza',
    });
    expect((await repliesTo(phone))[1]).toBe(
      `Already received HELP #${request!.refCode} (waiting for a responder). Your new text was added. If it gets worse, call 911.`,
    );
  });

  it('answers STATUS in the language of the sender’s last keyword', async () => {
    const phone = '+639171110041';
    await text(phone, 'TULONG SAGIP 2 Mabini tabi ng paaralan');
    await text(phone, 'STATUS');
    const [request] = await requestsFrom(phone);
    expect((await repliesTo(phone))[1]).toMatch(
      new RegExp(`^TULONG #${request!.refCode}: naghihintay ng tutulong`),
    );
    // They switch to English, and so do the answers.
    await text(phone, 'HELP FOOD 2 Mabini');
    await text(phone, 'STATUS');
    expect((await repliesTo(phone))[3]).toMatch(/^HELP #\d+: waiting for a responder/);
    // A number we have never heard from still gets English.
    await text('+639171110042', 'STATUS');
    expect((await repliesTo('+639171110042'))[0]).toMatch(/^No help request from this number/);
  });

  it('answers STATUS and CANCEL only about the sender’s own requests', async () => {
    const phone = '+639171110004';
    await text(phone, 'HELP FOOD 2 Mabini');
    // A different need and place within 15 min is a second request, flagged for a person to judge.
    await text(phone, 'HELP RESCUE 4 Poblacion');
    const [mine, rescue] = await requestsFrom(phone);
    expect(rescue).toMatchObject({ type: 'rescue', possibleDuplicateOf: mine!.id });
    const [someoneElse] = await requestsFrom('+639171110002');

    await text(phone, `STATUS ${someoneElse!.refCode}`);
    await text(phone, 'STATUS');
    let replies = await repliesTo(phone);
    expect(replies[2]).toBe(
      `No request #${someoneElse!.refCode} from this number. Text STATUS to see your latest one.`,
    );
    expect(replies[3]).toMatch(new RegExp(`^HELP #${rescue!.refCode}: waiting for a responder`));

    // A responder is already on the way: too late to cancel, but they're told.
    const go = await t.call('POST', `/help-requests/${someoneElse!.id}/events`, {
      token: responder,
      body: {
        eventId: crypto.randomUUID(),
        kind: 'status',
        toStatus: 'en_route',
        note: null,
        at: new Date().toISOString(),
      },
    });
    expect(go.status).toBe(200);
    await text('09171110002', 'CANCEL');
    expect((await repliesTo('+639171110002')).at(-1)).toBe(
      // In Tagalog, as they asked for help with TULONG.
      `Hindi na makansela ang #${someoneElse!.refCode}: papunta na ang tutulong. Sinabihan namin sila na gusto mong kanselahin.`,
    );
    const events = await t.db
      .select({ kind: helpRequestEvents.kind })
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.helpRequestId, someoneElse!.id));
    expect(events.map((e) => e.kind)).toContain('cancel_requested');

    await text(phone, `CANCEL ${mine!.refCode}`);
    replies = await repliesTo(phone);
    expect(replies.at(-1)).toBe(
      `HELP #${mine!.refCode} is cancelled. If you still need help, text HELP again or call 911.`,
    );
    expect((await requestsFrom(phone))[0]!.status).toBe('cancelled');
  });

  it('does not confirm a number of people that was not in the text', async () => {
    const phone = '+639171110012';
    await text(phone, 'TULONG SAGIP San Isidro tabi ng kapilya');
    expect((await repliesTo(phone))[0]).toContain('(SAGIP, San Isidro)');
    expect((await requestsFrom(phone))[0]).toMatchObject({ peopleCount: 1 });
  });

  it('STATUS without a number answers about the open request, not a later closed one', async () => {
    const phone = '+639171110011';
    await text(phone, 'TULONG SAGIP 5 San Isidro');
    await text(phone, 'TULONG PAGKAIN 2 Mabini');
    const [rescue, food] = await requestsFrom(phone);
    await text(phone, `CANCEL ${food!.refCode}`);
    await text(phone, 'STATUS');
    expect((await repliesTo(phone)).at(-1)).toContain(`#${rescue!.refCode}`);
  });

  it('CANCEL after a merge touches only the sender’s own report', async () => {
    const a = '+639171110021';
    const b = '+639171110022';
    await text(a, 'HELP RESCUE 3 San Isidro');
    await text(b, 'HELP RESCUE 3 San Isidro');
    const [mine] = await requestsFrom(a);
    const [theirs] = await requestsFrom(b);
    const merged = await t.call('POST', `/help-requests/${mine!.id}/merge`, {
      token: admin,
      body: { intoId: theirs!.id },
    });
    expect(merged.status).toBe(200);

    // A's family is fine: A's report closes; B's request stays open, its responders are told.
    await text(a, 'CANCEL');
    expect((await repliesTo(a)).at(-1)).toMatch(new RegExp(`^HELP #${mine!.refCode} is cancelled`));
    expect((await requestsFrom(a))[0]!.status).toBe('cancelled');
    expect((await requestsFrom(b))[0]!.status).toBe('new');
    const events = await t.db
      .select({ kind: helpRequestEvents.kind })
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.helpRequestId, theirs!.id));
    expect(events.map((e) => e.kind)).toContain('cancel_requested');
  });

  it('a too-late CANCEL from a merged report reaches the main request’s responders', async () => {
    const e = '+639171110025';
    const f = '+639171110026';
    await text(e, 'HELP SHELTER 4 Bagong Silang');
    await text(f, 'HELP SHELTER 4 Bagong Silang');
    const [eReport] = await requestsFrom(e);
    const [fReport] = await requestsFrom(f);
    await t.call('POST', `/help-requests/${eReport!.id}/merge`, {
      token: admin,
      body: { intoId: fReport!.id },
    });
    const go = await t.call('POST', `/help-requests/${fReport!.id}/events`, {
      token: admin,
      body: {
        eventId: crypto.randomUUID(),
        kind: 'status',
        toStatus: 'en_route',
        note: null,
        at: new Date().toISOString(),
      },
    });
    expect(go.status).toBe(200);

    await text(e, 'CANCEL');
    expect((await repliesTo(e)).at(-1)).toMatch(/can no longer be cancelled/);
    const events = await t.db
      .select({ kind: helpRequestEvents.kind })
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.helpRequestId, fReport!.id));
    expect(events.map((ev) => ev.kind)).toContain('cancel_requested');
  });

  it('puts merged reports back on the list when the main request is cancelled', async () => {
    const c = '+639171110023';
    const d = '+639171110024';
    await text(c, 'HELP FOOD 2 Santa Cruz');
    await text(d, 'HELP FOOD 2 Santa Cruz');
    const [cReport] = await requestsFrom(c);
    const [dReport] = await requestsFrom(d);
    await t.call('POST', `/help-requests/${cReport!.id}/merge`, {
      token: admin,
      body: { intoId: dReport!.id },
    });

    await text(d, 'CANCEL');
    expect((await requestsFrom(d))[0]!.status).toBe('cancelled');
    // C's emergency is still real: no longer hidden behind D's closed request.
    expect((await requestsFrom(c))[0]).toMatchObject({
      status: 'new',
      duplicateOf: null,
      possibleDuplicateOf: dReport!.id,
    });
  });

  it('records SAFE for a whole group from one text, once', async () => {
    const phone = '+639171110005';
    const before = await t.call('GET', '/dashboard/summary', { token: admin });
    await text(phone, 'LIGTAS 4 Juan Cruz Santa Cruz');
    await text(phone, 'LIGTAS 4 Juan Cruz Santa Cruz'); // resent: no second check-in
    const [resident] = await t.db.select().from(residents).where(eq(residents.phone, phone));
    expect(resident).toMatchObject({
      displayName: 'Juan Cruz',
      consentAt: null,
      deviceTokenHash: null,
      language: 'tl',
    });
    const rows = await t.db.select().from(checkIns).where(eq(checkIns.residentId, resident!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'safe', peopleCount: 4, source: 'sms' });
    expect(await repliesTo(phone)).toEqual([
      'Salamat. Naitalang LIGTAS: 4 tao, Santa Cruz. Mag-text ng TULONG kung magbago. Emergency: 911.',
      'Naitala na kayong LIGTAS. Salamat. Mag-text ng TULONG kung magbago.',
    ]);
    const after = await t.call('GET', '/dashboard/summary', { token: admin });
    expect(after.body.checkIns.safe).toBe(before.body.checkIns.safe + 4);
  });

  describe('SAFE from a registered household', () => {
    /** Someone with a household of this size (themselves included), registered in the app. */
    async function household(phone: string, size: number) {
      const id = crypto.randomUUID();
      await t.db.insert(residents).values({
        id,
        orgId: t.orgId,
        barangayId: 1,
        phone,
        displayName: 'Juan Cruz',
        consentAt: new Date(),
      });
      await t.db.insert(householdMembers).values(
        Array.from({ length: size - 1 }, (_, i) => ({
          id: crypto.randomUUID(),
          residentId: id,
          name: `Member ${i + 1}`,
          ageGroup: 'adult' as const,
        })),
      );
      return id;
    }
    const checkInsOf = (residentId: string) =>
      t.db.select().from(checkIns).where(eq(checkIns.residentId, residentId));

    it('marks everyone only when the text says so', async () => {
      const everyone = await household('+639171120001', 5);
      await text('+639171120001', 'LIGTAS po kami');
      expect(await checkInsOf(everyone)).toHaveLength(5);

      const counted = await household('+639171120002', 5);
      await text('+639171120002', 'LIGTAS 5 Juan Cruz San Isidro');
      expect(await checkInsOf(counted)).toHaveLength(5);

      // Two of the five are safe. The other three must not be counted as safe.
      const two = await household('+639171120003', 5);
      await text('+639171120003', 'LIGTAS 2 Juan Cruz San Isidro');
      expect(await checkInsOf(two)).toMatchObject([
        { memberId: null, personName: 'Juan Cruz', peopleCount: 2 },
      ]);
      expect((await repliesTo('+639171120003'))[0]).toContain('Naitalang LIGTAS: 2 tao');
    });

    it('does not mark the owner’s family when a neighbour borrows the phone', async () => {
      const owner = await household('+639171120004', 3);
      await text('+639171120004', 'SAFE 4 Pedro Reyes Mabini');
      expect(await checkInsOf(owner)).toMatchObject([
        { personName: 'Pedro Reyes', peopleCount: 4, barangayId: 5 },
      ]);
    });

    it('takes a plain SAFE as new until everyone it stands for is marked', async () => {
      const phone = '+639171120006';
      const owner = await household(phone, 5);
      await text(phone, 'SAFE 4 Pedro Reyes Mabini'); // a neighbour borrows the phone
      await text(phone, 'SAFE 2');
      await text(phone, 'SAFE');
      await text(phone, 'SAFE');
      const rows = await checkInsOf(owner);
      expect(rows.map((r) => [r.personName, r.peopleCount])).toEqual([
        ['Pedro Reyes', 4],
        ['Juan Cruz', 2],
        ['Juan Cruz', 1],
        ['Member 1', 1],
        ['Member 2', 1],
        ['Member 3', 1],
        ['Member 4', 1],
      ]);
      expect((await repliesTo(phone))[3]).toContain('already marked SAFE');
    });

    it('marks one person for "SAFE ako"', async () => {
      const owner = await household('+639171120007', 5);
      await text('+639171120007', 'SAFE po ako');
      expect(await checkInsOf(owner)).toMatchObject([{ personName: 'Juan Cruz', peopleCount: 1 }]);
    });

    it('counts two families who texted from one phone, and a corrected number once', async () => {
      const safe = async () =>
        (await t.call('GET', '/dashboard/summary', { token: admin })).body.checkIns.safe as number;
      const before = await safe();
      const phone = '+639171120008';
      await text(phone, 'SAFE 6 Pedro Reyes Mabini');
      await text(phone, 'SAFE 1 Juan Cruz San Isidro');
      expect((await safe()) - before).toBe(7);
      await text(phone, 'SAFE 2 Juan Cruz San Isidro');
      expect((await safe()) - before).toBe(8);
    });

    it('knows one person by a first name, in capitals or in full', async () => {
      const safe = async () =>
        (await t.call('GET', '/dashboard/summary', { token: admin })).body.checkIns.safe as number;
      const before = await safe();
      await text('+639171120009', 'SAFE 4 Lito Ramos San Isidro');
      await text('+639171120009', 'SAFE 5 LITO RAMOS San Isidro');
      expect((await safe()) - before).toBe(5);
      await text('+639171120010', 'SAFE Ana San Isidro');
      await text('+639171120010', 'REG Ana Santos San Isidro');
      await text('+639171120010', 'SAFE');
      expect((await safe()) - before).toBe(6);
    });

    it('records a second family from the same phone, but not the same text twice', async () => {
      const phone = '+639171120005';
      await text(phone, 'SAFE 1 Juan Cruz San Isidro');
      await text(phone, 'SAFE 6 Pedro Reyes Mabini');
      await text(phone, 'SAFE 6 Pedro Reyes Mabini');
      await text(phone, 'SAFE');
      const [resident] = await t.db.select().from(residents).where(eq(residents.phone, phone));
      const rows = await checkInsOf(resident!.id);
      expect(rows.map((r) => [r.personName, r.peopleCount])).toEqual([
        ['Juan Cruz', 1],
        ['Pedro Reyes', 6],
      ]);
      expect((await repliesTo(phone)).slice(2)).toEqual([
        'You are already marked SAFE. Thank you. Text HELP if that changes.',
        'You are already marked SAFE. Thank you. Text HELP if that changes.',
      ]);
    });
  });

  it('lists open evacuation centers for EVAC', async () => {
    const phone = '+639171110006';
    await text(phone, 'EVAC San Isidro');
    const [reply] = await repliesTo(phone);
    expect(reply).toMatch(/^Open evacuation centers: /);
    expect(reply).not.toContain('Santa Cruz National High School (0'); // full ones are left out
  });

  it('registers for alerts with REG and stops them with STOP', async () => {
    const phone = '+639171110007';
    await text(phone, 'REG Maria Santos');
    expect((await repliesTo(phone))[0]).toBe(
      'Please include your barangay. Example: REG Juan Cruz Bagong Silang',
    );
    await text(phone, 'REG Maria Santos Bagong Silang');
    let [resident] = await t.db.select().from(residents).where(eq(residents.phone, phone));
    expect(resident).toMatchObject({
      displayName: 'Maria Santos',
      smsAlerts: true,
      smsOptOut: false,
    });
    expect(resident!.consentVersion).toMatch(/^sms:/);
    await text(phone, 'STOP');
    [resident] = await t.db.select().from(residents).where(eq(residents.phone, phone));
    expect(resident!.smsOptOut).toBe(true);
    expect((await repliesTo(phone)).at(-1)).toContain('You will no longer get alerts');

    // Registered now: a HELP from this number counts as verified.
    await text(phone, 'HELP SHELTER');
    expect((await requestsFrom(phone))[0]).toMatchObject({ verified: true, type: 'shelter' });
  });

  it('keeps a STOP from a number it has never seen, and leaves it on the number', async () => {
    const phone = '+639171140001';
    await text(phone, 'STOP');
    const [row] = await t.db.select().from(residents).where(eq(residents.phone, phone));
    expect(row).toMatchObject({ smsOptOut: true, displayName: null, consentAt: null });

    // Someone who stopped alerts and then changes number in the app: the old number stays
    // stopped (it may go to somebody else), the new one never texted STOP.
    const id = crypto.randomUUID();
    const device = `${id}.${randomBytes(32).toString('base64url')}`;
    const register = (number: string) =>
      t.call('POST', '/sync/push', {
        device,
        body: {
          ops: [
            {
              opId: crypto.randomUUID(),
              type: 'resident.upsert',
              data: {
                id,
                displayName: 'Lina Ramos',
                barangayId: 1,
                phone: number,
                language: 'tl',
                consentVersion: PRIVACY_NOTICE_VERSION,
                consentAt: new Date().toISOString(),
                smsAlerts: true,
                household: [],
              },
            },
          ],
        },
      });
    await register('+639171140002');
    await text('+639171140002', 'STOP');
    await register('+639171140003');
    const optOut = async (number: string) =>
      (await t.db.select().from(residents).where(eq(residents.phone, number))).map(
        (r) => r.smsOptOut,
      );
    expect(await optOut('+639171140002')).toEqual([true]);
    expect(await optOut('+639171140003')).toEqual([false]);
  });

  it('confirms REG for the barangay in the profile, which decides the alerts', async () => {
    const phone = '+639171140004';
    await t.db.insert(residents).values({
      id: crypto.randomUUID(),
      orgId: t.orgId,
      barangayId: 2,
      phone,
      displayName: 'Juan Cruz',
      deviceTokenHash: 'x'.repeat(64),
      consentAt: new Date(),
    });
    await text(phone, 'REG Juan Cruz Santa Cruz');
    expect((await repliesTo(phone))[0]).toContain('San Isidro');
  });

  it('sends unreadable texts to the staff inbox', async () => {
    const phone = '+639171110008';
    await text(phone, 'pls po tulong baha na');
    await text(phone, 'hello is this the city hall');
    const inbox = await t.call('GET', '/sms/inbox', { token: responder });
    expect(inbox.status).toBe(200);
    expect(inbox.body.canSimulate).toBe(false); // admins only
    const mine = inbox.body.items.filter((m: { phone: string }) => m.phone === phone);
    expect(
      mine.map((m: { body: string; mentionsHelp: boolean }) => [m.body, m.mentionsHelp]),
    ).toEqual([
      ['pls po tulong baha na', true], // help words first
      ['hello is this the city hall', false],
    ]);
    // No keyword, unknown number: Tagalog words in the text → a Tagalog answer.
    expect((await repliesTo(phone))[0]).toContain('Babasahin ito ng aming staff.');
    expect((await repliesTo(phone))[1]).toContain('Our staff will read this.');

    const list = await t.call('GET', '/help-requests', { token: responder });
    expect(list.body.textsWaiting).toBe(inbox.body.items.length);

    const handled = await t.call('POST', `/sms/${mine[0].id}/handled`, {
      token: responder,
      body: { helpRequestId: null },
    });
    expect(handled.status).toBe(200);
    expect(handled.body).toMatchObject({ handledByName: 'Demo Responder' });
    const again = await t.call('GET', '/sms/inbox', { token: responder });
    expect(again.body.items.some((m: { id: string }) => m.id === mine[0].id)).toBe(false);
  });

  it('never pushes a call for help off the inbox, however many texts wait', async () => {
    const [help] = await t.db
      .insert(smsMessages)
      .values({
        orgId: t.orgId,
        direction: 'in',
        phone: '+639171130001',
        body: 'Tulungan nyo po kami, nasa bubong na kami',
        provider: 'webhook',
        status: 'received',
        parseStatus: 'failed',
        createdAt: new Date(Date.now() - 3_600_000),
      })
      .returning({ id: smsMessages.id });
    const chatter = await t.db
      .insert(smsMessages)
      .values(
        Array.from({ length: 210 }, () => ({
          orgId: t.orgId,
          direction: 'in' as const,
          phone: '+639171130002',
          body: 'ok po salamat',
          provider: 'webhook',
          status: 'received' as const,
          parseStatus: 'failed' as const,
        })),
      )
      .returning({ id: smsMessages.id });
    const inbox = await t.call('GET', '/sms/inbox', { token: responder });
    expect(inbox.body.items).toHaveLength(200);
    expect(inbox.body.items.map((m: { id: string }) => m.id)).toContain(help!.id);
    await t.db.delete(smsMessages).where(
      inArray(
        smsMessages.id,
        [help!, ...chatter].map((m) => m.id),
      ),
    );
  });

  it('handles the good texts of a batch when one of them is unusable', async () => {
    const phone = '+639171130003';
    const res = await t.call('POST', `/webhooks/sms/inbound?token=${TOKEN}`, {
      body: {
        event: 'sms:batch:received',
        id: 'evt-batch',
        payload: {
          messages: [
            { messageId: 'b1', message: 'no sender' },
            { messageId: 'b2', message: 42, sender: '09171130009' },
            { messageId: 'b3', message: `HELP FOOD 2 Mabini ${'x'.repeat(3000)}`, sender: phone },
            { messageId: 'b4', message: 'TULONG\u0000 SAGIP 5 San Isidro', sender: '09171130004' },
            { messageId: 'b5', message: 'TULONG', sender: '09171130005', receivedAt: null },
          ],
        },
      },
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, received: 3, duplicates: 0 });
    expect(await requestsFrom(phone)).toHaveLength(1);
    expect((await requestsFrom('+639171130004'))[0]).toMatchObject({ peopleCount: 5 });
    expect(await requestsFrom('+639171130005')).toHaveLength(1);
  });

  it('shows an answer in other words on the open request it belongs to', async () => {
    const phone = '+639171130006';
    await text(phone, 'TULONG SAGIP 5');
    const [request] = await requestsFrom(phone);
    await text(phone, 'Sa likod po kami ng simbahan sa San Isidro, pula ang gate');
    const thread = await t.call('GET', `/help-requests/${request!.id}/texts`, { token: admin });
    expect(thread.body.items.map((m: { body: string }) => m.body)).toContain(
      'Sa likod po kami ng simbahan sa San Isidro, pula ang gate',
    );
    const detail = await t.call('GET', `/help-requests/${request!.id}`, { token: admin });
    expect(detail.body.events.at(-1)).toMatchObject({
      kind: 'note',
      note: 'SMS: Sa likod po kami ng simbahan sa San Isidro, pula ang gate',
    });
    // It still waits for a person: nobody has read it yet.
    const inbox = await t.call('GET', '/sms/inbox', { token: responder });
    expect(inbox.body.items.some((m: { phone: string }) => m.phone === phone)).toBe(true);
  });

  it('opens a second request for another family texting from the same phone', async () => {
    const phone = '+639171130007';
    await text(phone, 'TULONG SAGIP 5 San Isidro tabi ng kapilya');
    await text(phone, 'TULONG SAGIP 5 San Isidro tabi ng kapilya, nasa bubong');
    expect(await requestsFrom(phone)).toHaveLength(1);
    await text(phone, 'TULONG SAGIP 3 San Isidro likod ng palengke, ibang pamilya');
    const [first, second] = await requestsFrom(phone);
    expect(second).toMatchObject({ peopleCount: 3, possibleDuplicateOf: first!.id });
  });

  it('ignores texts that are not from a mobile number', async () => {
    const res = await text('GLOBE', 'Promo: load 50 get 1GB');
    expect(res.status).toBe(200);
    const [row] = await t.db.select().from(smsMessages).where(eq(smsMessages.phone, 'GLOBE'));
    expect(row).toMatchObject({ parseStatus: 'ignored' });
    expect(await repliesTo('GLOBE')).toEqual([]);
  });

  it('takes HELP from a network whose numbers start with 08', async () => {
    await text('08951110010', 'TULONG SAGIP 5 San Isidro');
    expect(await requestsFrom('+638951110010')).toHaveLength(1);
    expect(await repliesTo('+638951110010')).toHaveLength(1);
  });

  it('puts a text from a number abroad in the staff inbox, marked when it asks for help', async () => {
    const phone = '+85291234567';
    await text(phone, 'TULONG SAGIP 5 San Isidro, ang nanay ko');
    const inbox = await t.call('GET', '/sms/inbox', { token: responder });
    expect(inbox.body.items.filter((m: { phone: string }) => m.phone === phone)).toMatchObject([
      { mentionsHelp: true, handledAt: null },
    ]);
    expect(await repliesTo(phone)).toEqual([]); // no paid texts abroad
  });

  it('caps replies per number per hour but still records the emergency', async () => {
    const phone = '+639171110009';
    for (let i = 0; i < 8; i++) await text(phone, `STATUS`);
    await text(phone, 'HELP RESCUE Mabini');
    expect(await repliesTo(phone)).toHaveLength(6);
    expect(await requestsFrom(phone)).toHaveLength(1);
  });
});

describe('SMS queue', () => {
  it('sends, retries temporary failures and gives up on permanent ones', async () => {
    const sent: string[] = [];
    let mode: 'ok' | 'down' | 'bad' = 'down';
    const provider: SmsProvider = {
      name: 'console',
      async send({ to, body }) {
        if (mode === 'down') throw new SmsSendError('gateway offline', false);
        if (mode === 'bad') throw new SmsSendError('HTTP 400: invalid number', true);
        sent.push(`${to}: ${body}`);
        return { providerMsgId: `p-${sent.length}` };
      },
    };
    // Everything queued by the tests above, 20 at a time; each failure is pushed back.
    let tried = 0;
    for (
      let n = await drainSmsQueue(t.db, [provider]);
      n > 0;
      n = await drainSmsQueue(t.db, [provider])
    ) {
      tried += n;
    }
    expect(tried).toBeGreaterThan(20);
    expect(sent).toHaveLength(0);
    const [retrying] = await t.db
      .select()
      .from(smsMessages)
      .where(and(eq(smsMessages.direction, 'out'), eq(smsMessages.status, 'queued')))
      .limit(1);
    expect(retrying).toMatchObject({ attempts: 1, error: 'gateway offline' });
    expect(retrying!.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());

    // Make the retries due now, then send for real.
    await t.db
      .update(smsMessages)
      .set({ nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(smsMessages.status, 'queued'));
    mode = 'ok';
    while ((await drainSmsQueue(t.db, [provider])) > 0) {
      /* drain */
    }
    expect(sent).toHaveLength(tried); // every reply went out on its second attempt
    expect(await countOut('sent')).toBe(tried);
    expect(await countOut('queued')).toBe(0);

    // A number the network refuses: failed at once, no retries.
    await text('09171110010', 'STATUS');
    mode = 'bad';
    await drainSmsQueue(t.db, [provider]);
    const [failed] = await t.db
      .select()
      .from(smsMessages)
      .where(and(eq(smsMessages.phone, '+639171110010'), eq(smsMessages.direction, 'out')));
    expect(failed).toMatchObject({ status: 'failed', attempts: 1 });

    // A delivery report can still turn a sent reply into a failed one.
    await recordDeliveryReport(t.db, {
      provider: 'console',
      providerMsgId: 'p-1',
      failed: true,
      reason: 'Network error',
    });
    const [reported] = await t.db
      .select({ status: smsMessages.status, error: smsMessages.error })
      .from(smsMessages)
      .where(eq(smsMessages.providerMsgId, 'p-1'));
    expect(reported).toEqual({ status: 'failed', error: 'Network error' });
  });
});

describe('SMS staff screens', () => {
  it('lets admins see the log and try texts in development', async () => {
    expect((await t.call('GET', '/sms/messages', { token: responder })).status).toBe(403);
    const log = await t.call('GET', '/sms/messages', { token: admin });
    expect(log.status).toBe(200);
    expect(log.body.items.length).toBe(50);
    const older = await t.call(
      'GET',
      `/sms/messages?before=${encodeURIComponent(log.body.items.at(-1).id)}`,
      { token: admin },
    );
    expect(older.body.items.length).toBeGreaterThan(0);

    expect(
      (
        await t.call('POST', '/sms/simulate', {
          token: responder,
          body: { from: '09171110011', message: 'EVAC' },
        })
      ).status,
    ).toBe(403);
    const sim = await t.call('POST', '/sms/simulate', {
      token: admin,
      body: { from: '09171110011', message: 'SAFE 2 Pedro Poblacion' },
    });
    expect(sim.status).toBe(200);
    expect(sim.body.message).toMatchObject({
      direction: 'in',
      parsedCommand: 'SAFE',
      parseStatus: 'ok',
    });
    expect(sim.body.replies).toHaveLength(1);
    expect(sim.body.replies[0].body).toBe(
      'Thank you. Marked SAFE: 2 people, Poblacion. Text HELP if that changes. Emergency: 911.',
    );
  });
});

async function countOut(status: 'sent' | 'queued') {
  const rows = await t.db
    .select({ id: smsMessages.id })
    .from(smsMessages)
    .where(and(eq(smsMessages.direction, 'out'), eq(smsMessages.status, status)));
  return rows.length;
}

describe('the conversation behind a request', () => {
  it('shows the text and its reply, lets staff text back, and keeps other areas out', async () => {
    const phone = '+639171110099';
    await text('09171110099', 'HELP RESCUE 2 Poblacion near the plaza');
    const [request] = await requestsFrom(phone);

    const thread = await t.call('GET', `/help-requests/${request!.id}/texts`, { token: admin });
    expect(thread.status).toBe(200);
    expect(thread.body.phone).toBe(phone);
    // The text first, then the reply saved with it in the same instant.
    expect(thread.body.items.map((m: { direction: string }) => m.direction)).toEqual(['in', 'out']);
    expect(thread.body.items[1].body).toMatch(/^Received HELP #\d+/);

    const reply = 'Team is on the way. Stay where you are.';
    const sent = await t.call('POST', `/help-requests/${request!.id}/texts`, {
      token: responder, // Poblacion is in the demo responder's area
      body: { body: reply },
    });
    expect(sent.status).toBe(201);
    expect(sent.body.items.at(-1)).toMatchObject({
      direction: 'out',
      body: reply,
      status: 'queued',
    });
    expect(await repliesTo(phone)).toContain(reply);

    // Many texts from the family use up their own automatic replies, not the staff's.
    for (let i = 0; i < 6; i++) await text('09171110099', 'STATUS');
    for (let i = 0; i < 6; i++) {
      const again = await t.call('POST', `/help-requests/${request!.id}/texts`, {
        token: responder,
        body: { body: `We are at the plaza now (${i}).` },
      });
      expect(again.status).toBe(201);
    }

    const empty = await t.call('POST', `/help-requests/${request!.id}/texts`, {
      token: admin,
      body: { body: '   ' },
    });
    expect(empty.status).toBe(400);

    // Santa Cruz is outside the demo responder's barangays.
    await text('09171110098', 'HELP RESCUE 3 Santa Cruz by the market');
    const [outside] = await requestsFrom('+639171110098');
    const hidden = await t.call('GET', `/help-requests/${outside!.id}/texts`, { token: responder });
    expect(hidden.status).toBe(404);

    // Nor may a responder file a text under a request they can't open.
    await text('09171110097', 'saan po ang evacuation');
    const inbox = await t.call('GET', '/sms/inbox', { token: responder });
    const waiting = inbox.body.items.find((m: { phone: string }) => m.phone === '+639171110097');
    const filed = await t.call('POST', `/sms/${waiting.id}/handled`, {
      token: responder,
      body: { helpRequestId: outside!.id },
    });
    expect(filed.status).toBe(404);
  });
});
