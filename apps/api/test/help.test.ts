import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { PRIVACY_NOTICE_VERSION, type HelpRequestInput } from '@barangay/shared';
import { helpRequestEvents, helpRequests, residents } from '../src/db/schema';
import { startTestApp, type TestApp } from './helpers';

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

function newDevice() {
  const id = randomUUID();
  const secret = randomBytes(32).toString('base64url');
  return { id, secret, token: `${id}.${secret}` };
}

function op(type: string, data: unknown) {
  return { opId: randomUUID(), type, data };
}

/** Each test uses its own spot on the map so possible-duplicate checks don't cross tests. */
function helpRequest(overrides: Partial<HelpRequestInput> = {}): HelpRequestInput {
  return {
    id: randomUUID(),
    type: 'rescue',
    peopleCount: 4,
    barangayId: 1,
    landmark: 'Beside the chapel',
    lat: null,
    lng: null,
    accuracyM: null,
    notes: null,
    reporterName: null,
    reporterPhone: null,
    at: new Date().toISOString(),
    ...overrides,
  };
}

async function push(device: string, ...ops: ReturnType<typeof op>[]) {
  const res = await app.call('POST', '/sync/push', { device, body: { ops } });
  expect(res.status).toBe(200);
  return res.body.results as { opId: string; status: string; reason?: string; ref?: number }[];
}

async function setStatus(id: string, status: 'acknowledged' | 'en_route' | 'resolved') {
  const now = new Date();
  await app.db
    .update(helpRequests)
    .set({ status, updatedAt: now, ...(status === 'acknowledged' ? { acknowledgedAt: now } : {}) })
    .where(eq(helpRequests.id, id));
}

describe('help requests from the app', () => {
  it('works without registering, and a retry is stored once', async () => {
    const device = newDevice();
    const request = helpRequest({ lat: 14.6001, lng: 121.0001, accuracyM: 25 });
    const first = op('help_request.create', request);

    const [created] = await push(device.token, first);
    expect(created).toMatchObject({ status: 'applied' });
    expect(created!.ref).toBeGreaterThanOrEqual(1001);

    // The phone was registered quietly: no name, no consent, just its device token.
    const [resident] = await app.db.select().from(residents).where(eq(residents.id, device.id));
    expect(resident).toMatchObject({ displayName: null, consentAt: null, barangayId: 1 });
    expect(resident!.deviceTokenHash).toBeTruthy();

    const [row] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, request.id));
    expect(row).toMatchObject({ status: 'new', source: 'app', verified: true, peopleCount: 4 });
    const events = await app.db
      .select()
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.helpRequestId, request.id));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'created', toStatus: 'new' });

    // Lost response, phone retries the same op: same reference number, nothing new stored.
    const [retry] = await push(device.token, { ...first, opId: randomUUID() });
    expect(retry).toMatchObject({ status: 'duplicate', ref: created!.ref });
    const rows = await app.db.select().from(helpRequests).where(eq(helpRequests.id, request.id));
    expect(rows).toHaveLength(1);
  });

  it('rejects another phone reusing a request id, and a stolen device id', async () => {
    const owner = newDevice();
    const request = helpRequest();
    await push(owner.token, op('help_request.create', request));

    const other = newDevice();
    const [conflict] = await push(other.token, op('help_request.create', request));
    expect(conflict).toMatchObject({ status: 'rejected', reason: 'id_conflict' });

    const impostor = `${owner.id}.${randomBytes(32).toString('base64url')}`;
    const [mismatch] = await push(impostor, op('help_request.create', helpRequest()));
    expect(mismatch).toMatchObject({ status: 'rejected', reason: 'device_mismatch' });
  });

  it('rejects bad input without retrying', async () => {
    const device = newDevice();
    const results = await push(
      device.token,
      op('help_request.create', helpRequest({ barangayId: 999 })),
      op('help_request.create', helpRequest({ lat: 14.6, lng: null })),
      op('help_request.create', helpRequest({ peopleCount: 0 })),
    );
    expect(results.map((r) => r.reason)).toEqual(['unknown_barangay', 'invalid', 'invalid']);
  });

  it('never refuses a request because the phone was unsure where it is', async () => {
    const device = newDevice();
    const request = helpRequest({ lat: 14.62, lng: 121.02, accuracyM: 150_000 });
    const [created] = await push(device.token, op('help_request.create', request));
    expect(created).toMatchObject({ status: 'applied' });
    const [row] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, request.id));
    expect(row).toMatchObject({ lat: 14.62, lng: 121.02, accuracyM: 100_000 });
  });

  it('flags a possible duplicate but never merges it', async () => {
    const a = newDevice();
    const b = newDevice();
    const spot = { lat: 14.61, lng: 121.01 };
    const first = helpRequest({ ...spot, type: 'rescue' });
    await push(a.token, op('help_request.create', first));

    // ~30 m away, same type, different phone → flagged.
    const near = helpRequest({ lat: 14.6103, lng: 121.01, type: 'rescue' });
    // Same place, different type → a different need, not flagged.
    const otherType = helpRequest({ ...spot, type: 'medical' });
    await push(b.token, op('help_request.create', near));
    await push(newDevice().token, op('help_request.create', otherType));
    // Same phone again, anywhere → flagged.
    const again = helpRequest({ type: 'food_water' });
    await push(a.token, op('help_request.create', again));

    const flags = async (id: string) =>
      (await app.db.select().from(helpRequests).where(eq(helpRequests.id, id)))[0]!;
    expect((await flags(near.id)).possibleDuplicateOf).toBe(first.id);
    expect((await flags(otherType.id)).possibleDuplicateOf).toBeNull();
    expect((await flags(again.id)).possibleDuplicateOf).toBe(first.id);
    // Both stay open: a responder decides.
    expect((await flags(near.id)).status).toBe('new');
  });

  it('asks a help-only phone to register before marking people safe', async () => {
    const device = newDevice();
    await push(device.token, op('help_request.create', helpRequest()));
    const checkIn = {
      id: randomUUID(),
      memberId: null,
      status: 'safe',
      facilityId: null,
      at: new Date().toISOString(),
    };
    const [refused] = await push(device.token, op('check_in.create', checkIn));
    expect(refused).toMatchObject({ status: 'rejected', reason: 'not_registered' });

    const profile = {
      id: device.id,
      displayName: 'Jose Reyes',
      barangayId: 2,
      phone: null,
      language: 'en',
      consentVersion: PRIVACY_NOTICE_VERSION,
      consentAt: new Date().toISOString(),
      smsAlerts: false,
      household: [],
    };
    const results = await push(
      device.token,
      op('resident.upsert', profile),
      op('check_in.create', { ...checkIn, id: randomUUID() }),
    );
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied']);
  });
});

describe('cancelling a help request', () => {
  it('lets the requester cancel before anyone is on the way', async () => {
    const device = newDevice();
    const request = helpRequest();
    await push(device.token, op('help_request.create', request));
    const cancel = {
      eventId: randomUUID(),
      helpRequestId: request.id,
      at: new Date().toISOString(),
    };

    const [done] = await push(device.token, op('help_request.cancel', cancel));
    expect(done).toMatchObject({ status: 'applied' });
    const [row] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, request.id));
    expect(row!.status).toBe('cancelled');
    expect(row!.resolvedAt).not.toBeNull();

    const [retry] = await push(device.token, op('help_request.cancel', cancel));
    expect(retry!.status).toBe('duplicate');
  });

  it("refuses once responders are on the way, and for someone else's request", async () => {
    const device = newDevice();
    const request = helpRequest();
    await push(device.token, op('help_request.create', request));
    const cancel = () => ({
      eventId: randomUUID(),
      helpRequestId: request.id,
      at: new Date().toISOString(),
    });

    const stranger = newDevice();
    await push(stranger.token, op('help_request.create', helpRequest()));
    const [notMine] = await push(stranger.token, op('help_request.cancel', cancel()));
    expect(notMine).toMatchObject({ status: 'rejected', reason: 'not_found' });

    await setStatus(request.id, 'en_route');
    const lateCancel = op('help_request.cancel', cancel());
    const [late] = await push(device.token, lateCancel);
    expect(late).toMatchObject({ status: 'rejected', reason: 'cannot_cancel' });
    const [row] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, request.id));
    expect(row!.status).toBe('en_route');

    // The responder is told the family asked to cancel…
    const events = await app.db
      .select()
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.helpRequestId, request.id));
    expect(events.map((e) => e.kind)).toContain('cancel_requested');
    // …and a retry of that same cancellation is still refused, never mistaken for success.
    const [retry] = await push(device.token, { ...lateCancel, opId: randomUUID() });
    expect(retry).toMatchObject({ status: 'rejected', reason: 'cannot_cancel' });
  });
});

describe('GET /sync/pull', () => {
  it('needs a known device', async () => {
    const res = await app.call('GET', '/sync/pull', { device: newDevice().token });
    expect(res.status).toBe(401);
  });

  it("returns only this phone's requests, and what changed since the cursor", async () => {
    const device = newDevice();
    const request = helpRequest();
    await push(device.token, op('help_request.create', request));
    const other = newDevice();
    await push(other.token, op('help_request.create', helpRequest()));

    const first = await app.call('GET', '/sync/pull', { device: device.token });
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('no-store');
    expect(first.body.helpRequests).toHaveLength(1);
    expect(first.body.helpRequests[0]).toMatchObject({ id: request.id, status: 'new' });
    // Nothing internal leaks to the phone.
    expect(Object.keys(first.body.helpRequests[0]).sort()).toEqual(
      [
        'acknowledgedAt',
        'enRouteAt',
        'id',
        'refCode',
        'resolvedAt',
        'status',
        'type',
        'updatedAt',
      ].sort(),
    );

    await setStatus(request.id, 'acknowledged');
    const next = await app.call(
      'GET',
      `/sync/pull?since=${encodeURIComponent(first.body.cursor)}`,
      { device: device.token },
    );
    expect(next.body.helpRequests[0]).toMatchObject({ id: request.id, status: 'acknowledged' });
    expect(next.body.helpRequests[0].acknowledgedAt).not.toBeNull();

    // A cursor after the change returns nothing.
    const later = new Date(Date.now() + 60_000).toISOString();
    const empty = await app.call('GET', `/sync/pull?since=${encodeURIComponent(later)}`, {
      device: device.token,
    });
    expect(empty.body.helpRequests).toEqual([]);
  });
});
