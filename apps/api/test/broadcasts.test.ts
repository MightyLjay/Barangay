import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, isNotNull } from 'drizzle-orm';
import { auditLogs, barangays, residents, smsMessages } from '../src/db/schema';
import { drainSmsQueue, queueSms } from '../src/sms/queue';
import type { SmsProvider } from '../src/sms/providers';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

let t: TestApp;
let admin: string;
let responder: string;
let brgy: Record<string, number>;

const EN = 'Covered court is FULL. Go to Poblacion Elementary School.';
const TL = 'PUNO na ang covered court. Pumunta sa Poblacion Elementary School.';

async function addResident(values: Partial<typeof residents.$inferInsert>) {
  await t.db.insert(residents).values({
    id: crypto.randomUUID(),
    orgId: t.orgId,
    barangayId: brgy.Poblacion,
    smsAlerts: true,
    ...values,
  });
}

const preview = (body: object, token = admin) =>
  t.call('POST', '/broadcasts/preview', { token, body });
const send = (body: object) => t.call('POST', '/broadcasts', { token: admin, body });

beforeAll(async () => {
  t = await startTestApp({ SMS_COST_PER_SEGMENT: '0.5' });
  admin = await t.login(ADMIN);
  responder = await t.login(RESPONDER);
  const rows = await t.db.select().from(barangays).where(eq(barangays.orgId, t.orgId));
  brgy = Object.fromEntries(rows.map((b) => [b.name, b.id]));

  const hourAgo = new Date(Date.now() - 3_600_000);
  await addResident({ phone: '+639170000001', language: 'en' });
  await addResident({ phone: '+639170000002', language: 'tl' });
  await addResident({ phone: '+639170000003', barangayId: brgy['San Isidro'] });
  await addResident({ phone: '+639170000004', smsAlerts: false }); // didn't ask for alerts
  await addResident({ phone: null }); // app only, no number
  // A family phone: one text, in the language of the profile updated last.
  await addResident({ phone: '+639170000005', language: 'en', updatedAt: hourAgo });
  await addResident({ phone: '+639170000005', language: 'tl' });
  // Someone ticked "SMS alerts" in the app, but the phone itself texted STOP.
  await addResident({
    phone: '+639170000006',
    deviceTokenHash: 'hash',
    consentAt: new Date(),
  });
  await addResident({ phone: '+639170000006', smsAlerts: false, smsOptOut: true });
});
afterAll(() => t.close());

describe('broadcasts', () => {
  it('previews who gets the alert, the exact text and the cost', async () => {
    const all = await preview({ bodyEn: EN, bodyTl: TL, targetBarangayIds: [], sendSms: true });
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ recipients: 4, byLanguage: { en: 2, tl: 2 } });
    expect(all.body.sms.en).toMatchObject({
      text: `Demo Municipality: ${EN}`,
      segments: 1,
      changed: false,
    });
    expect(all.body.sms.tl.text).toBe(`Demo Municipality: ${TL}`);
    expect(all.body.totalSegments).toBe(4);
    expect(all.body.estimatedCost).toBe(2);

    // One barangay; no Tagalog version means everyone gets English.
    const one = await preview({ bodyEn: EN, targetBarangayIds: [brgy.Poblacion], sendSms: true });
    expect(one.body).toMatchObject({ recipients: 3, byLanguage: { en: 3, tl: 0 } });
    expect(one.body.sms.tl).toBeNull();

    // Curly quotes and emoji would turn the text into 70-character UCS-2 pieces.
    const fancy = await preview({ bodyEn: 'Don’t panic 🙏', targetBarangayIds: [], sendSms: true });
    expect(fancy.body.sms.en).toMatchObject({
      text: "Demo Municipality: Don't panic ?",
      changed: true,
    });
  });

  it('is for admins only and checks the barangays', async () => {
    const body = { bodyEn: EN, targetBarangayIds: [], sendSms: false };
    expect((await preview(body, responder)).status).toBe(403);
    expect((await t.call('POST', '/broadcasts', { token: responder, body })).status).toBe(403);
    expect((await preview({ ...body, targetBarangayIds: [999999] })).status).toBe(400);
    expect((await preview({ ...body, bodyEn: '   ' })).status).toBe(400);
    expect((await preview({ ...body, bodyEn: 'x'.repeat(451) })).status).toBe(400);
  });

  it('sends: shows in the app, queues one text per number, and is audited', async () => {
    const res = await send({
      bodyEn: EN,
      bodyTl: TL,
      targetBarangayIds: [brgy.Poblacion],
      sendSms: true,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      recipientCount: 3,
      segmentCount: 3,
      withdrawnAt: null,
      createdByName: expect.any(String),
      delivery: { queued: 3, sent: 0, failed: 0 },
    });

    const texts = await t.db
      .select({ phone: smsMessages.phone, body: smsMessages.body })
      .from(smsMessages)
      .where(eq(smsMessages.broadcastId, res.body.id));
    expect(Object.fromEntries(texts.map((m) => [m.phone, m.body]))).toEqual({
      '+639170000001': `Demo Municipality: ${EN}`,
      '+639170000002': `Demo Municipality: ${TL}`,
      '+639170000005': `Demo Municipality: ${TL}`,
    });

    const boot = await t.call('GET', '/bootstrap');
    expect(boot.body.alerts).toEqual([
      expect.objectContaining({ id: res.body.id, bodyTl: TL, targetBarangayIds: [brgy.Poblacion] }),
    ]);
    // Public data: no names, numbers or counts.
    expect(boot.body.alerts[0]).not.toHaveProperty('recipientCount');

    const [audit] = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(eq(auditLogs.action, 'broadcast.send'), eq(auditLogs.entityId, String(res.body.id))),
      );
    expect(audit!.after).toMatchObject({ recipients: 3, segments: 3 });
    expect(JSON.stringify(audit!.after)).not.toContain('+63917');

    // Responders see what was sent so they can repeat it on the ground.
    const list = await t.call('GET', '/broadcasts', { token: responder });
    expect(list.status).toBe(200);
    expect(list.body.items[0].id).toBe(res.body.id);
  });

  it('sends one call per text through the bulk provider, replies first', async () => {
    await queueSms(t.db, {
      orgId: t.orgId,
      phone: '+639170000009',
      body: 'Reply to someone who texted us',
      provider: 'console',
    });
    const calls: { to: string[]; body: string }[] = [];
    const bulk: SmsProvider = {
      name: 'console',
      maxRecipients: 500,
      async send() {
        throw new Error('bulk providers use sendToMany');
      },
      async sendToMany(to, body) {
        calls.push({ to, body });
        return new Map(to.map((phone, i) => [phone, `b-${calls.length}-${i}`]));
      },
    };
    await drainSmsQueue(t.db, [bulk]);
    expect(calls[0]!.body).toBe('Reply to someone who texted us');
    expect(calls).toHaveLength(3); // the reply, the English alert, the Tagalog alert
    expect(calls.find((c) => c.body.endsWith(TL))!.to.sort()).toEqual([
      '+639170000002',
      '+639170000005',
    ]);

    const list = await t.call('GET', '/broadcasts', { token: admin });
    expect(list.body.items[0].delivery).toEqual({ queued: 0, sent: 3, failed: 0 });
  });

  it('withdraws: off residents’ screens, unsent texts cancelled', async () => {
    const res = await send({ bodyEn: 'Wrong alert', targetBarangayIds: [], sendSms: true });
    expect(res.body.delivery.queued).toBe(4);
    expect((await t.call('GET', '/bootstrap')).body.alerts[0].id).toBe(res.body.id);

    expect(
      (await t.call('POST', `/broadcasts/${res.body.id}/withdraw`, { token: responder })).status,
    ).toBe(403);
    const done = await t.call('POST', `/broadcasts/${res.body.id}/withdraw`, { token: admin });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({
      withdrawnAt: expect.any(String),
      delivery: { queued: 0, sent: 0, failed: 4 },
    });
    const ids = (await t.call('GET', '/bootstrap')).body.alerts.map((a: { id: number }) => a.id);
    expect(ids).not.toContain(res.body.id);
    // Twice is fine.
    expect(
      (await t.call('POST', `/broadcasts/${res.body.id}/withdraw`, { token: admin })).status,
    ).toBe(200);
    expect((await t.call('POST', '/broadcasts/999999/withdraw', { token: admin })).status).toBe(
      404,
    );
  });

  it('a withdraw during a send stops the texts in flight from going out later', async () => {
    const res = await send({ bodyEn: 'Mistake alert', targetBarangayIds: [], sendSms: true });
    const flaky: SmsProvider = {
      name: 'console',
      maxRecipients: 500,
      async send() {
        throw new Error('bulk providers use sendToMany');
      },
      async sendToMany() {
        // The admin withdraws while this call is out; then the call times out.
        await t.call('POST', `/broadcasts/${res.body.id}/withdraw`, { token: admin });
        throw new Error('timeout');
      },
    };
    await drainSmsQueue(t.db, [flaky]);
    const rows = await t.db
      .select({ status: smsMessages.status })
      .from(smsMessages)
      .where(eq(smsMessages.broadcastId, res.body.id));
    expect(rows).toHaveLength(4);
    // Not put back in the queue for a retry: withdrawn means nobody gets it.
    expect(rows.every((row) => row.status === 'failed')).toBe(true);
  });

  it('goes out once when the answer was lost and the admin presses Send again', async () => {
    const body = {
      bodyEn: 'Relief at the covered court, 2 PM.',
      targetBarangayIds: [],
      sendSms: true,
      sendId: crypto.randomUUID(),
    };
    // Two tries at the same moment, then a later one.
    const [first, second] = await Promise.all([send(body), send(body)]);
    const third = await send(body);
    expect(first.body.id).toEqual(expect.any(Number));
    expect([second.body.id, third.body.id]).toEqual([first.body.id, first.body.id]);
    const texts = await t.db
      .select({ phone: smsMessages.phone })
      .from(smsMessages)
      .where(eq(smsMessages.body, `Demo Municipality: ${body.bodyEn}`));
    expect(texts).toHaveLength(first.body.recipientCount);

    // The same words checked and sent anew are a new alert.
    const repeat = await send({ ...body, sendId: crypto.randomUUID() });
    expect(repeat.body.id).not.toBe(first.body.id);

    // So is one sent after the first was withdrawn: "sent" must mean residents see it.
    await t.call('POST', `/broadcasts/${first.body.id}/withdraw`, { token: admin });
    const anew = await send(body);
    expect(anew.body).toMatchObject({ withdrawnAt: null });
    expect(anew.body.id).not.toBe(first.body.id);
    expect((await send(body)).body.id).toBe(anew.body.id);
  });

  it('can go to the app only, without texts', async () => {
    const res = await send({
      bodyEn: 'Relief at 2 PM, bring ID',
      targetBarangayIds: [],
      sendSms: false,
    });
    expect(res.body).toMatchObject({
      recipientCount: 0,
      delivery: { queued: 0, sent: 0, failed: 0 },
    });
    const texts = await t.db
      .select()
      .from(smsMessages)
      .where(and(eq(smsMessages.broadcastId, res.body.id), isNotNull(smsMessages.id)));
    expect(texts).toHaveLength(0);
  });

  it('REG from a number lifts its STOP for every profile on it', async () => {
    const simulate = await t.call('POST', '/sms/simulate', {
      token: admin,
      body: { from: '+639170000006', message: 'REG Poblacion' },
    });
    expect(simulate.status).toBe(200);
    const rows = await t.db.select().from(residents).where(eq(residents.phone, '+639170000006'));
    expect(rows.map((r) => r.smsOptOut)).toEqual([false, false]);
    const all = await preview({ bodyEn: EN, targetBarangayIds: [], sendSms: true });
    expect(all.body.recipients).toBe(5);
  });
});

describe('alerts on residents’ phones', () => {
  it('busy barangays do not push out the alerts of a quiet one, or those for everyone', async () => {
    const alert = (bodyEn: string, targetBarangayIds: number[]) =>
      send({ bodyEn, targetBarangayIds, sendSms: false });
    await alert('Everyone: boil your water', []);
    await alert('Poblacion: the bridge is closed', [brgy.Poblacion!]);
    for (let i = 1; i <= 6; i++) await alert(`San Isidro ${i}`, [brgy['San Isidro']!]);

    const { alerts } = (await t.call('GET', '/bootstrap')).body as { alerts: { bodyEn: string }[] };
    const texts = alerts.map((a) => a.bodyEn);
    expect(texts).toContain('Everyone: boil your water');
    expect(texts).toContain('Poblacion: the bridge is closed');
    // Still the newest 5 for one barangay, newest first.
    expect(texts.filter((text) => text.startsWith('San Isidro'))).toEqual(
      [6, 5, 4, 3, 2].map((i) => `San Isidro ${i}`),
    );
  });
});
