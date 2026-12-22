import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { PRIVACY_NOTICE_VERSION } from '@barangay/shared';
import { helpRequests } from '../src/db/schema';
import { ADMIN, startTestApp, type TestApp } from './helpers';

/**
 * The app never checks that a mobile number belongs to the person who typed it (that is Phase 2).
 * So a mistyped, shared or borrowed number must not give one phone power over what the number's
 * owner sends by text, or the other way round.
 */
const TOKEN = 'test-webhook-token-0123456789';
let t: TestApp;
let admin: string;
beforeAll(async () => {
  t = await startTestApp({ SMS_WEBHOOK_TOKEN: TOKEN });
  admin = await t.login(ADMIN);
});
afterAll(() => t.close());

async function push(device: string, type: string, data: unknown) {
  const res = await t.call('POST', '/sync/push', {
    device,
    body: { ops: [{ opId: randomUUID(), type, data }] },
  });
  return res.body.results[0] as { status: string; reason?: string };
}

/** A phone that registered in the app with this number typed in its profile. */
async function phoneWithNumber(phone: string) {
  const id = randomUUID();
  const token = `${id}.${randomBytes(32).toString('base64url')}`;
  const result = await push(token, 'resident.upsert', {
    id,
    displayName: 'Someone Else',
    barangayId: 1,
    phone,
    language: 'tl',
    consentVersion: PRIVACY_NOTICE_VERSION,
    consentAt: new Date().toISOString(),
    smsAlerts: false,
    household: [],
  });
  expect(result.status).toBe('applied');
  return token;
}

const text = (from: string, message: string) =>
  t.call('POST', `/webhooks/sms/inbound?token=${TOKEN}`, {
    body: { from, message, id: randomUUID() },
  });

const requestsFrom = (phone: string) =>
  t.db
    .select()
    .from(helpRequests)
    .where(eq(helpRequests.reporterPhone, phone))
    .orderBy(asc(helpRequests.refCode));

const cancelOp = (helpRequestId: string) => ({
  eventId: randomUUID(),
  helpRequestId,
  at: new Date().toISOString(),
});

describe('a phone registered with another person’s number', () => {
  it('cannot see, cancel or add a photo to what that person texts', async () => {
    const ben = '+639181110001';
    const stranger = await phoneWithNumber(ben);
    await text(ben, 'TULONG SAGIP 5 San Isidro tabi ng kapilya');
    const [request] = await requestsFrom(ben);

    const pull = await t.call('GET', '/sync/pull', { device: stranger });
    expect(pull.body.helpRequests).toEqual([]);

    expect(await push(stranger, 'help_request.cancel', cancelOp(request!.id))).toMatchObject({
      status: 'rejected',
      reason: 'not_found',
    });
    const photo = await fetch(`${t.base}/residents/me/help-requests/${request!.id}/photo`, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg', 'x-device-token': stranger },
      body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
    });
    expect(photo.status).toBe(404);
    expect((await requestsFrom(ben))[0]).toMatchObject({ status: 'new' });
  });

  it('does not take the callback number off the texted request when it removes its own data', async () => {
    const ben = '+639181110002';
    const stranger = await phoneWithNumber(ben);
    await text(ben, 'TULONG SAGIP 5 San Isidro tabi ng kapilya');
    const [request] = await requestsFrom(ben);

    expect((await t.call('DELETE', '/residents/me', { device: stranger })).status).toBe(204);
    const after = await t.call('GET', `/help-requests/${request!.id}`, { token: admin });
    // The number belongs to the text; the name came from the profile, so it goes.
    expect(after.body.request).toMatchObject({ reporterPhone: ben, reporterName: null });
  });

  it('keeps its own request when the number’s owner texts CANCEL about theirs', async () => {
    const ben = '+639181110003';
    const stranger = await phoneWithNumber(ben);
    await text(ben, 'HELP FOOD 2 San Isidro');
    const appRequest = {
      id: randomUUID(),
      type: 'rescue',
      peopleCount: 3,
      barangayId: 2,
      landmark: 'Blue gate',
      lat: null,
      lng: null,
      accuracyM: null,
      notes: null,
      reporterName: null,
      reporterPhone: null,
      at: new Date().toISOString(),
    };
    expect((await push(stranger, 'help_request.create', appRequest)).status).toBe('applied');

    await text(ben, 'CANCEL');
    const [texted] = await requestsFrom(ben);
    expect(texted).toMatchObject({ type: 'food_water', status: 'cancelled' });
    const [rescue] = await t.db
      .select()
      .from(helpRequests)
      .where(eq(helpRequests.id, appRequest.id));
    expect(rescue!.status).toBe('new');
  });
});
