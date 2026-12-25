import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { PushNotice } from '@barangay/shared';
import { createDatabase } from '../src/db/client';
import { barangays, pushKeys, pushSubscriptions, staffSessions, users } from '../src/db/schema';
import { resetDemo } from '../src/demo/reset';
import { createStaffPush, type SendPush, type SendResult } from '../src/push/service';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

/**
 * Notifications for responders whose app is closed. The browsers' push services are played by
 * `sent`: what the server hands over, and to which phone.
 */

let t: TestApp;
let sent: { endpoint: string; notice: PushNotice }[];
let answer: (endpoint: string) => SendResult;

const send: SendPush = async (phone, notice) => {
  sent.push({ endpoint: phone.endpoint, notice });
  return answer(phone.endpoint);
};

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.close());
beforeEach(async () => {
  sent = [];
  answer = () => 'sent';
  await t.db.delete(staffSessions); // and with them the phones
  t.ctx.push = await createStaffPush(t.db, { send, gapMs: 150, retryMs: 20 });
});
afterEach(() => {
  vi.restoreAllMocks();
});

function phone(name: string, language: 'en' | 'tl' = 'en') {
  const key = createECDH('prime256v1');
  key.generateKeys();
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: {
      p256dh: key.getPublicKey('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
    language,
  };
}

const turnOn = (token: string, body: unknown) =>
  t.call('PUT', '/push/subscription', { token, body });

/** Signs in and turns notifications on; the notification that confirms it is not counted. */
async function onDuty(who: { email: string; password: string }, name: string, language?: 'tl') {
  const token = await t.login(who);
  const res = await turnOn(token, phone(name, language));
  expect(res.status).toBe(204);
  sent = [];
  return token;
}

const newDevice = () => `${randomUUID()}.${randomBytes(32).toString('base64url')}`;

/** From a resident's phone, or logged by the staff member whose token it is. */
async function askForHelp(over: Record<string, unknown> = {}, staff?: { token: string }) {
  const id = randomUUID();
  const res = await t.call('POST', '/sync/push', {
    ...(staff ?? { device: newDevice() }),
    body: {
      ops: [
        {
          opId: randomUUID(),
          type: staff ? 'help_request.log' : 'help_request.create',
          data: {
            id,
            type: 'rescue',
            peopleCount: 4,
            barangayId: 1,
            landmark: 'Blue gate behind the chapel',
            lat: 14.61,
            lng: 121.01,
            accuracyM: 10,
            notes: 'Grandmother cannot walk',
            reporterName: 'Maria Santos',
            reporterPhone: '09171234567',
            at: new Date().toISOString(),
            ...over,
          },
        },
      ],
    },
  });
  expect(res.body.results[0].status).toBe('applied');
  return { id, ref: res.body.results[0].ref as number };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 400));
const phonesSaved = async () =>
  (await t.db.select().from(pushSubscriptions)).map((row) => row.endpoint.split('/').pop());

describe('a new request', () => {
  it('reaches a responder at once: the need, how many people and the barangay', async () => {
    await onDuty(RESPONDER, 'responder');
    const [barangay] = await t.db.select().from(barangays).where(eq(barangays.id, 1));
    const { id, ref } = await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.notice).toEqual({
      title: 'New request: Rescue',
      body: `${barangay!.name} · 4 people · #${ref}`,
      tag: 'new-request',
      path: `/staff/requests/${id}`,
    });
  });

  it('never carries a name, a phone number, a place or a note: it shows on a locked screen', async () => {
    await onDuty(RESPONDER, 'responder');
    await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(JSON.stringify(sent)).not.toMatch(/Maria|0917|Blue gate|Grandmother|14\.61/);
  });

  it('comes in the language of that phone', async () => {
    await onDuty(ADMIN, 'admin', 'tl');
    const { ref } = await askForHelp({ type: 'food_water', barangayId: 1, peopleCount: 1 });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.notice.title).toBe('Bagong request: Pagkain o tubig');
    expect(sent[0]!.notice.body).toMatch(new RegExp(`· 1 tao · #${ref}$`));
  });

  it('by text message is told too, but not when the same text is sent again', async () => {
    const token = await onDuty(ADMIN, 'admin');
    const text = () =>
      t.call('POST', '/sms/simulate', {
        token,
        body: { from: '09181112222', message: 'HELP RESCUE Mabini 3 tabi ng tulay' },
      });
    expect((await text()).status).toBe(200);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.notice.title).toBe('New request: Rescue');
    await text();
    await settled();
    expect(sent).toHaveLength(1);
  });

  it('logged by a colleague is told to the others, not to the one who logged it', async () => {
    const admin = await onDuty(ADMIN, 'admin');
    await onDuty(RESPONDER, 'responder');
    const res = await askForHelp({ reporterPhone: null, type: 'medical' }, { token: admin });
    expect(res.ref).toBeGreaterThan(0);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await settled();
    expect(sent.map((s) => s.endpoint.split('/').pop())).toEqual(['responder']);
  });

  it('is answered to the resident without waiting for the push services', async () => {
    await onDuty(RESPONDER, 'responder');
    let release = () => {};
    t.ctx.push = await createStaffPush(t.db, {
      send: () => new Promise((resolve) => (release = () => resolve('sent'))),
    });
    const { ref } = await askForHelp(); // would hang here
    expect(ref).toBeGreaterThan(0);
    release();
  });

  it('is saved also when telling the responders goes wrong', async () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {});
    await onDuty(RESPONDER, 'responder');
    t.ctx.push = await createStaffPush(t.db, {
      send: () => Promise.reject(new Error('push service down')),
      retryMs: 20,
    });
    await askForHelp();
    await vi.waitFor(() => expect(complaint).toHaveBeenCalled());
  });
});

describe('who is told', () => {
  it('only responders who cover the barangay; an admin always', async () => {
    await onDuty(ADMIN, 'admin');
    await onDuty(RESPONDER, 'responder');
    const all = await t.db.select().from(barangays);
    const token = await t.login(RESPONDER);
    const mine = (await t.call('GET', '/auth/me', { token })).body.barangayIds as number[];
    const elsewhere = all.find((b) => !mine.includes(b.id))!;
    await askForHelp({ barangayId: elsewhere.id });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await settled();
    expect(sent.map((s) => s.endpoint.split('/').pop())).toEqual(['admin']);
  });

  it('everyone, when the barangay is not known: it may be in anyone’s area', async () => {
    const admin = await onDuty(ADMIN, 'admin');
    await onDuty(RESPONDER, 'responder');
    await t.call('POST', '/sms/simulate', {
      token: admin,
      body: { from: '09183334444', message: 'TULONG' },
    });
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]!.notice.body).toContain('Barangay unknown');
  });

  it('nobody who signed out', async () => {
    const token = await onDuty(RESPONDER, 'responder');
    await t.call('POST', '/auth/logout', { token });
    await askForHelp();
    await settled();
    expect(sent).toEqual([]);
    expect(await phonesSaved()).toEqual([]);
  });

  it('nobody whose account is switched off', async () => {
    await onDuty(RESPONDER, 'responder');
    await t.db.update(users).set({ isActive: false }).where(eq(users.email, RESPONDER.email));
    await askForHelp();
    await settled();
    await t.db.update(users).set({ isActive: true });
    expect(sent).toEqual([]);
  });

  it('a phone whose sign-in ran out only that: once, and nothing about the request', async () => {
    await onDuty(RESPONDER, 'responder');
    await t.db.update(staffSessions).set({ expiresAt: new Date(Date.now() - 1000) });
    await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.notice).toEqual({
      title: 'You are signed out',
      body: 'Sign in again to be told about new requests.',
      tag: 'signed-out',
      path: '/staff',
    });
    await askForHelp();
    await settled();
    expect(sent).toHaveLength(1);
    expect(await phonesSaved()).toEqual([]);
  });
});

describe('several requests', () => {
  const gapMs = 1500; // room for a slow computer to send the next requests within it
  const nextRound = () => new Promise((resolve) => setTimeout(resolve, gapMs + 200));
  beforeEach(async () => {
    t.ctx.push = await createStaffPush(t.db, { send, gapMs });
  });

  it('close together come as one notification, with the most urgent need', async () => {
    await onDuty(RESPONDER, 'responder');
    await askForHelp({ type: 'food_water' });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await askForHelp({ type: 'shelter' });
    const urgent = await askForHelp({ type: 'rescue' });
    await askForHelp({ type: 'food_water' });
    await nextRound();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.notice.title).toBe('3 new requests. Most urgent: Rescue');
    expect(sent[1]!.notice.body).toContain(`#${urgent.ref}`);
    expect(sent[1]!.notice.path).toBe('/staff');
  });

  it('leaves out one that somebody has taken or that was cancelled in the meantime', async () => {
    const token = await onDuty(RESPONDER, 'responder');
    await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const { id } = await askForHelp({ type: 'medical' });
    const taken = await t.call('POST', `/help-requests/${id}/events`, {
      token,
      body: {
        eventId: randomUUID(),
        helpRequestId: id,
        kind: 'status',
        toStatus: 'acknowledged',
        note: null,
        at: new Date().toISOString(),
      },
    });
    expect(taken.status).toBeLessThan(300);
    await nextRound();
    expect(sent).toHaveLength(1);
  });
});

describe('turning notifications on', () => {
  it('is confirmed by a first notification, so nobody counts on a phone that stays silent', async () => {
    const token = await t.login(RESPONDER);
    expect((await turnOn(token, phone('new', 'tl'))).status).toBe(204);
    expect(sent.map((s) => s.notice.title)).toEqual(['Nakabukas na ang notifications']);
    expect(await phonesSaved()).toEqual(['new']);
  });

  it('is refused when the push service does not know the phone or does not answer', async () => {
    const token = await t.login(RESPONDER);
    for (const result of ['gone', 'failed'] as const) {
      answer = () => result;
      const res = await turnOn(token, phone('dead'));
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('push_not_delivered');
      expect(await phonesSaved()).toEqual([]);
    }
  });

  it('again with the same phone is silent, and takes over the new language', async () => {
    const token = await t.login(RESPONDER);
    const mine = phone('same');
    await turnOn(token, mine);
    sent = [];
    expect((await turnOn(token, { ...mine, language: 'tl' })).status).toBe(204);
    expect(sent).toEqual([]);
    const [row] = await t.db.select().from(pushSubscriptions);
    expect(row!.language).toBe('tl');
  });

  it('keeps one address per sign-in: a browser that made a new one replaces the old', async () => {
    const token = await t.login(RESPONDER);
    await turnOn(token, phone('old'));
    await turnOn(token, phone('new'));
    expect(await phonesSaved()).toEqual(['new']);
  });

  it('moves with the phone to the next person who signs in on it', async () => {
    const shared = phone('shared');
    await turnOn(await t.login(RESPONDER), shared);
    await turnOn(await t.login(ADMIN), shared);
    sent = [];
    await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await settled();
    expect(sent).toHaveLength(1);
  });

  it('can be undone', async () => {
    const token = await onDuty(RESPONDER, 'responder');
    expect((await t.call('DELETE', '/push/subscription', { token })).status).toBe(204);
    expect(await phonesSaved()).toEqual([]);
  });

  it('needs a signed-in staff member', async () => {
    expect((await t.call('GET', '/push/key')).status).toBe(401);
    expect(
      (await t.call('PUT', '/push/subscription', { body: phone('x'), device: newDevice() })).status,
    ).toBe(401);
    expect((await t.call('DELETE', '/push/subscription')).status).toBe(401);
  });

  it('never makes the server call another address', async () => {
    const token = await t.login(RESPONDER);
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evil.example/#.push.apple.com/x',
      'https://evil.example\\.push.apple.com/x',
      'https://fcm.googleapis.com@evil.example/x',
      'https://user:pass@fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://169.254.169.254/latest/meta-data',
      'https://android.googleapis.com/gcm/send/x',
      'file:///etc/passwd',
      'not an address',
    ]) {
      const res = await turnOn(token, { ...phone('x'), endpoint });
      expect([endpoint, res.status]).toEqual([endpoint, 400]);
    }
    expect(sent).toEqual([]);
  });

  it('knows the push services of Chrome, Firefox, Safari and Edge', async () => {
    const token = await t.login(RESPONDER);
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://fcm.googleapis.com/wp/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]) {
      const res = await turnOn(token, { ...phone('x'), endpoint });
      expect([endpoint, res.status]).toEqual([endpoint, 204]);
    }
  });

  it('refuses keys that could not encrypt anything', async () => {
    const token = await t.login(RESPONDER);
    const good = phone('x');
    for (const keys of [
      { ...good.keys, p256dh: 'AAAA' },
      { ...good.keys, auth: 'AAAA' },
      { ...good.keys, p256dh: `<${good.keys.p256dh.slice(1)}` },
    ]) {
      expect((await turnOn(token, { ...good, keys })).status).toBe(400);
    }
  });
});

describe('in the public demo', () => {
  beforeEach(async () => {
    t.ctx.push = await createStaffPush(t.db, { send, gapMs: 150, demo: true });
  });

  it('every notification says so: on a locked screen it must not pass for a real emergency', async () => {
    await turnOn(await t.login(RESPONDER), phone('visitor'));
    await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map((s) => s.notice.title)).toEqual([
      'Demo · Notifications are on',
      'Demo · New request: Rescue',
    ]);
  });

  it('a visitor who left an hour ago hears nothing; opening the app again starts a new hour', async () => {
    const token = await t.login(RESPONDER);
    const visitor = phone('visitor');
    await turnOn(token, visitor);
    sent = [];
    const longAgo = new Date(Date.now() - 61 * 60_000);
    await t.db.update(pushSubscriptions).set({ lastOpenedAt: longAgo });
    await askForHelp();
    await settled();
    expect(sent).toEqual([]);
    await turnOn(token, visitor);
    await askForHelp();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
  });
});

describe('the push services', () => {
  it('saying a phone is gone ends its notifications; one that is only busy gets a second try', async () => {
    await onDuty(ADMIN, 'gone');
    await onDuty(RESPONDER, 'busy');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer = (endpoint) => (endpoint.endsWith('gone') ? 'gone' : 'failed');
    await askForHelp();
    await settled();
    expect(sent.filter((s) => s.endpoint.endsWith('gone'))).toHaveLength(1);
    expect(sent.filter((s) => s.endpoint.endsWith('busy'))).toHaveLength(2);
    expect(await phonesSaved()).toEqual(['busy']);
  });

  it('see the same key after a restart, or every phone would fall silent', async () => {
    const before = t.ctx.push!.publicKey;
    const after = await createStaffPush(t.db, { send });
    expect(after.publicKey).toBe(before);
    const token = await t.login(RESPONDER);
    expect((await t.call('GET', '/push/key', { token })).body).toEqual({ publicKey: before });
    expect(await t.db.select().from(pushKeys)).toHaveLength(1);
  });

  it('see the same key after the public demo’s daily reset', async () => {
    const database = await createDatabase({});
    try {
      await database.migrate();
      await resetDemo(database.db);
      const { publicKey } = await createStaffPush(database.db, { send });
      await resetDemo(database.db);
      expect((await createStaffPush(database.db, { send })).publicKey).toBe(publicKey);
    } finally {
      await database.close();
    }
  });
});
