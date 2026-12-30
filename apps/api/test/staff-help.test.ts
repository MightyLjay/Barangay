import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { HelpRequestInput, StaffHelpRequest } from '@barangay/shared';
import { barangays, helpRequests } from '../src/db/schema';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

let app: TestApp;
let responder: string;
let admin: string;
const brgy: Record<string, number> = {};

beforeAll(async () => {
  app = await startTestApp({ SMS_WEBHOOK_TOKEN: 'test-webhook-token-0123456789' });
  responder = await app.login(RESPONDER);
  admin = await app.login(ADMIN);
  for (const b of await app.db.select().from(barangays)) brgy[b.name] = b.id;
});
afterAll(() => app.close());

function newDevice() {
  const id = randomUUID();
  return { id, token: `${id}.${randomBytes(32).toString('base64url')}` };
}

function op(type: string, data: unknown) {
  return { opId: randomUUID(), type, data };
}

let spot = 0;
/** Spread requests around the map so possible-duplicate checks only fire when a test wants them. */
function helpRequest(overrides: Partial<HelpRequestInput> = {}): HelpRequestInput {
  spot += 1;
  return {
    id: randomUUID(),
    type: 'rescue',
    peopleCount: 2,
    barangayId: brgy['Poblacion']!,
    landmark: null,
    lat: 15 + spot * 0.01,
    lng: 121 + spot * 0.01,
    accuracyM: 20,
    notes: null,
    reporterName: 'Lito',
    reporterPhone: null,
    at: new Date().toISOString(),
    ...overrides,
  };
}

/** A resident sends a request from their phone; returns its id and the phone. */
async function residentRequest(overrides: Partial<HelpRequestInput> = {}) {
  const device = newDevice();
  const request = helpRequest(overrides);
  const res = await app.call('POST', '/sync/push', {
    device: device.token,
    body: { ops: [op('help_request.create', request)] },
  });
  expect(res.body.results[0].status).toBe('applied');
  return { id: request.id, device, ref: res.body.results[0].ref as number };
}

function event(
  helpRequestId: string,
  kind: 'status' | 'note',
  toStatus: string | null,
  note: string | null = null,
  at = new Date().toISOString(),
) {
  return { eventId: randomUUID(), helpRequestId, kind, toStatus, note, at };
}

async function staffPush(token: string, ...ops: ReturnType<typeof op>[]) {
  const res = await app.call('POST', '/sync/push', { token, body: { ops } });
  expect(res.status).toBe(200);
  return res.body.results as { status: string; reason?: string; ref?: number }[];
}

async function list(token: string, since?: string) {
  const query = since ? `?since=${encodeURIComponent(since)}` : '';
  const res = await app.call('GET', `/help-requests${query}`, { token });
  expect(res.status).toBe(200);
  return res.body as {
    items: StaffHelpRequest[];
    cursor: string;
    reset?: boolean;
    more?: boolean;
    gone?: string[];
  };
}

describe('responder list and detail', () => {
  it('shows responders only their barangays; admins see everything', async () => {
    const mine = await residentRequest({ barangayId: brgy['Poblacion']! });
    const other = await residentRequest({ barangayId: brgy['Mabini']! });

    const responderIds = (await list(responder)).items.map((r) => r.id);
    expect(responderIds).toContain(mine.id);
    expect(responderIds).not.toContain(other.id);
    const adminIds = (await list(admin)).items.map((r) => r.id);
    expect(adminIds).toEqual(expect.arrayContaining([mine.id, other.id]));

    expect((await app.call('GET', `/help-requests/${other.id}`, { token: responder })).status).toBe(
      404,
    );
    expect((await app.call('GET', '/help-requests')).status).toBe(401);
  });

  it('names a possible duplicate only if the responder may open it', async () => {
    // Same need, same spot, a few metres apart — but one is in a barangay the responder lacks.
    const other = await residentRequest({ barangayId: brgy['Mabini']!, lat: 16.5, lng: 121.5 });
    const mine = await residentRequest({ barangayId: brgy['Poblacion']!, lat: 16.5, lng: 121.5 });
    const asAdmin = (await list(admin)).items.find((r) => r.id === mine.id);
    expect(asAdmin).toMatchObject({
      possibleDuplicateOf: other.id,
      possibleDuplicateRef: other.ref,
    });
    const asResponder = (await list(responder)).items.find((r) => r.id === mine.id);
    expect(asResponder?.possibleDuplicateRef).toBeNull();
    const detail = await app.call('GET', `/help-requests/${mine.id}`, { token: responder });
    expect(detail.body.request.possibleDuplicateRef).toBeNull();
  });

  it('returns only what changed since the cursor', async () => {
    const first = await list(responder);
    const fresh = await residentRequest();
    const delta = await list(responder, first.cursor);
    expect(delta.items.map((r) => r.id)).toContain(fresh.id);
    // The cursor is "time~area"; a time in the future has nothing after it.
    const future = first.cursor.replace(/^[^~]+/, new Date(Date.now() + 60_000).toISOString());
    const later = await list(responder, future);
    expect(later.items).toEqual([]);
    expect(later.reset).toBeUndefined();
  });

  const textFrom = (from: string) => (message: string) =>
    app.call('POST', '/webhooks/sms/inbound?token=test-webhook-token-0123456789', {
      body: { from, message, id: randomUUID() },
    });

  it('takes a texted request off the list of responders whose area it turns out not to be in', async () => {
    const text = textFrom('+639175550123');
    expect((await text('HELP 3')).status).toBe(200);
    const before = await list(responder);
    const placeless = before.items.find((r) => r.reporterPhone === '+639175550123');
    expect(placeless).toMatchObject({ barangayId: null });
    await text('HELP Mabini');
    const after = await list(responder, before.cursor);
    expect(after.items.map((r) => r.id)).not.toContain(placeless!.id);
    expect(after.gone).toContain(placeless!.id);
    // An admin covers every barangay: for them it just changed.
    const forAdmin = await list(admin, (await list(admin)).cursor);
    expect(forAdmin.gone).toBeUndefined();
  });

  it('says so too when hundreds of other requests changed after it', async () => {
    const text = textFrom('+639175550124');
    await text('HELP 3');
    let { cursor, items } = await list(responder);
    const placeless = items.find((r) => r.reporterPhone === '+639175550124')!;
    await text('HELP Mabini');
    const at = new Date(Date.now() + 5 * 60_000);
    await app.db.insert(helpRequests).values(
      Array.from({ length: 520 }, () => ({
        orgId: app.orgId,
        id: randomUUID(),
        type: 'food_water' as const,
        source: 'staff' as const,
        barangayId: brgy['Poblacion']!,
        clientCreatedAt: at,
        updatedAt: at,
      })),
    );
    const gone: string[] = [];
    for (let more = true, pages = 0; more && pages < 5; pages++) {
      const page = await list(responder, cursor);
      gone.push(...(page.gone ?? []));
      ({ cursor, more = false } = page);
    }
    expect(gone).toContain(placeless.id);
  });

  it('leaves a request with the responder who took it, wherever it turns out to be', async () => {
    const text = textFrom('+639175550125');
    await text('HELP 3');
    const before = await list(responder);
    const { id } = before.items.find((r) => r.reporterPhone === '+639175550125')!;
    const step = (toStatus: string) =>
      app.call('POST', `/help-requests/${id}/events`, {
        token: responder,
        body: event(id, 'status', toStatus),
      });
    expect((await step('en_route')).status).toBe(200);
    await text('HELP Mabini');
    const after = await list(responder, before.cursor);
    expect(after.gone ?? []).not.toContain(id);
    expect(after.items.find((r) => r.id === id)).toMatchObject({ status: 'en_route' });
    expect((await step('resolved')).status).toBe(200);
  });

  it('accepts "On the way" pressed without signal before the family said where they are', async () => {
    const text = textFrom('+639175550126');
    await text('HELP 3');
    const before = await list(responder);
    const { id } = before.items.find((r) => r.reporterPhone === '+639175550126')!;
    const pressed = new Date().toISOString();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await text('HELP Mabini');
    // Pressed now, it is another area's request; pressed then, somebody is on the road.
    const [late] = await staffPush(
      responder,
      op('help_request.event', event(id, 'status', 'en_route')),
    );
    expect(late).toMatchObject({ status: 'rejected', reason: 'not_found' });
    const [early] = await staffPush(
      responder,
      op('help_request.event', event(id, 'status', 'en_route', null, pressed)),
    );
    expect(early).toMatchObject({ status: 'applied' });
    expect((await list(responder)).items.find((r) => r.id === id)).toMatchObject({
      status: 'en_route',
    });
  });

  it('keeps a responder who moved to another area up to date about the requests they took', async () => {
    const { id } = await residentRequest({ barangayId: brgy['Poblacion']! });
    await staffPush(responder, op('help_request.event', event(id, 'status', 'acknowledged')));
    const me = (await app.call('GET', '/auth/me', { token: responder })).body;
    const move = (barangayIds: number[]) =>
      app.call('PATCH', `/users/${me.id}`, { token: admin, body: { barangayIds } });
    try {
      await move([brgy['Santa Cruz']!]);
      const mine = await list(responder);
      expect(mine.items.map((r) => r.id)).toContain(id);
      // Their dashboard counts what their list shows.
      const { byStatus } = (await app.call('GET', '/dashboard/summary', { token: responder })).body
        .helpRequests as { byStatus: Record<string, number> };
      const open = mine.items.filter(
        (r) => !r.duplicateOf && ['new', 'acknowledged', 'en_route'].includes(r.status),
      );
      expect(byStatus['new']! + byStatus['acknowledged']! + byStatus['en_route']!).toBe(
        open.length,
      );
      // A colleague takes over: it is no longer theirs, and their phone is told.
      await staffPush(admin, op('help_request.event', event(id, 'status', 'en_route')));
      expect((await list(responder, mine.cursor)).gone).toContain(id);
    } finally {
      await move(me.barangayIds);
    }
  });

  it('pages through changes without skipping rows that share one instant', async () => {
    const before = await list(admin);
    // 620 requests updated in the same instant, e.g. an incident adopting them all at once.
    const at = new Date(Date.now() + 5 * 60_000);
    const ids = Array.from({ length: 620 }, () => randomUUID());
    await app.db.insert(helpRequests).values(
      ids.map((id) => ({
        id,
        orgId: app.orgId,
        type: 'food_water' as const,
        source: 'staff' as const,
        barangayId: brgy['Mabini']!,
        clientCreatedAt: at,
        updatedAt: at,
      })),
    );
    const seen = new Set<string>();
    let cursor = before.cursor;
    let pages = 0;
    for (;;) {
      const res = await app.call('GET', `/help-requests?since=${encodeURIComponent(cursor)}`, {
        token: admin,
      });
      for (const item of res.body.items as StaffHelpRequest[]) seen.add(item.id);
      cursor = res.body.cursor;
      pages += 1;
      if (!res.body.more) break;
    }
    expect(pages).toBeGreaterThan(1);
    expect(ids.filter((id) => !seen.has(id))).toEqual([]);
  });

  it('starts the list over when the cursor was made for another area', async () => {
    const mine = await residentRequest({ barangayId: brgy['Poblacion']! });
    // The admin's cursor covers every barangay; the responder covers fewer: a full, fresh list.
    const adminCursor = (await list(admin)).cursor;
    const fresh = await list(responder, adminCursor);
    expect(fresh.reset).toBe(true);
    expect(fresh.items.map((r) => r.id)).toContain(mine.id);
    // An old-style cursor (a bare time) is treated the same way.
    expect((await list(responder, new Date().toISOString())).reset).toBe(true);
  });
});

describe('status changes', () => {
  it('acknowledge claims it, then on the way and resolved; the family sees each step', async () => {
    const { id, device } = await residentRequest();
    const results = await staffPush(
      responder,
      op('help_request.event', event(id, 'status', 'acknowledged')),
      op('help_request.event', event(id, 'status', 'en_route', 'Boat from the river side')),
    );
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied']);

    const detail = await app.call('GET', `/help-requests/${id}`, { token: responder });
    expect(detail.body.request).toMatchObject({
      status: 'en_route',
      assignedToName: expect.any(String),
    });
    expect(detail.body.request.acknowledgedAt).not.toBeNull();
    const kinds = detail.body.events.map((e: { kind: string }) => e.kind);
    expect(kinds).toEqual(['created', 'status', 'status']);
    expect(detail.body.events[2]).toMatchObject({
      actor: 'staff',
      note: 'Boat from the river side',
    });
    expect(detail.body.events[0]).toMatchObject({ actor: 'resident', actorName: null });

    const pull = await app.call('GET', '/sync/pull', { device: device.token });
    expect(pull.body.helpRequests[0]).toMatchObject({ id, status: 'en_route' });
    // The family sees since when: not before it was seen, whatever the responder's phone says.
    const { acknowledgedAt, enRouteAt } = pull.body.helpRequests[0];
    expect(Date.parse(enRouteAt)).toBeGreaterThanOrEqual(Date.parse(acknowledgedAt));

    await staffPush(responder, op('help_request.event', event(id, 'status', 'resolved')));
    // A late "on the way" from a phone without signal does not change it.
    await staffPush(responder, op('help_request.event', event(id, 'status', 'en_route')));
    const after = await app.call('GET', '/sync/pull', { device: device.token });
    expect(after.body.helpRequests[0]).toMatchObject({ status: 'resolved', enRouteAt });
    const [row] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, id));
    expect(row!.status).toBe('resolved');
    expect(row!.resolvedAt).not.toBeNull();
  });

  it('keeps the furthest-along status when offline updates arrive out of order', async () => {
    const { id } = await residentRequest();
    const earlier = new Date(Date.now() - 60_000).toISOString();
    const enRoute = op('help_request.event', event(id, 'status', 'en_route'));
    const lateAck = op('help_request.event', event(id, 'status', 'acknowledged', null, earlier));

    const [first] = await staffPush(admin, enRoute);
    const [second] = await staffPush(responder, lateAck);
    expect(first!.status).toBe('applied');
    expect(second).toMatchObject({ status: 'duplicate', reason: 'superseded' });

    const detail = await app.call('GET', `/help-requests/${id}`, { token: admin });
    expect(detail.body.request.status).toBe('en_route');
    expect(detail.body.events.map((e: { kind: string }) => e.kind)).toContain('status_superseded');

    // The same op again (lost response) is recognised.
    const [retry] = await staffPush(admin, { ...enRoute, opId: randomUUID() });
    expect(retry!.status).toBe('duplicate');
  });

  it('needs a reason to close as cancelled, and a signed-in staff member', async () => {
    const { id } = await residentRequest();
    const [noReason] = await staffPush(
      responder,
      op('help_request.event', event(id, 'status', 'cancelled')),
    );
    expect(noReason).toMatchObject({ status: 'rejected', reason: 'reason_required' });
    const [withReason] = await staffPush(
      responder,
      op('help_request.event', event(id, 'status', 'cancelled', 'Already evacuated by neighbors')),
    );
    expect(withReason!.status).toBe('applied');

    const device = newDevice();
    const res = await app.call('POST', '/sync/push', {
      device: device.token,
      body: { ops: [op('help_request.event', event(id, 'note', null, 'hi'))] },
    });
    expect(res.body.results[0]).toMatchObject({ status: 'rejected', reason: 'unauthorized' });
  });

  it('adds notes, and shows when the family asked to cancel too late', async () => {
    const { id, device } = await residentRequest();
    await staffPush(responder, op('help_request.event', event(id, 'status', 'en_route')));
    await app.call('POST', '/sync/push', {
      device: device.token,
      body: {
        ops: [
          op('help_request.cancel', {
            eventId: randomUUID(),
            helpRequestId: id,
            at: new Date().toISOString(),
          }),
        ],
      },
    });
    const res = await app.call('POST', `/help-requests/${id}/events`, {
      token: responder,
      body: event(id, 'note', null, 'Called the family, they are fine'),
    });
    expect(res.status).toBe(200);
    expect(res.body.request.cancelRequested).toBe(true);
    expect(res.body.events.at(-1)).toMatchObject({ kind: 'note', actor: 'staff' });
  });
});

describe('requests logged by responders', () => {
  it('records radio and walk-in requests, in their barangays only', async () => {
    const request = helpRequest({ reporterPhone: '0917 555 0199', type: 'medical' });
    const [logged] = await staffPush(responder, op('help_request.log', request));
    expect(logged!.status).toBe('applied');
    const [row] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, request.id));
    expect(row).toMatchObject({ source: 'staff', verified: true, residentId: null });

    const [again] = await staffPush(responder, op('help_request.log', request));
    expect(again).toMatchObject({ status: 'duplicate', ref: logged!.ref });

    const [outside] = await staffPush(
      responder,
      op('help_request.log', helpRequest({ barangayId: brgy['Mabini']! })),
    );
    expect(outside).toMatchObject({ status: 'rejected', reason: 'out_of_scope' });

    const res = await app.call('POST', '/help-requests', {
      token: admin,
      body: helpRequest({ barangayId: brgy['Mabini']! }),
    });
    expect(res.status).toBe(201);
    expect(res.body.request.source).toBe('staff');
  });
});

describe('duplicates', () => {
  it('merges a flagged request; it then follows the main request', async () => {
    const shared = { lat: 16.5, lng: 122.5 };
    const main = await residentRequest(shared);
    const dup = await residentRequest({ lat: 16.5002, lng: 122.5 });

    const flagged = await app.call('GET', `/help-requests/${dup.id}`, { token: responder });
    expect(flagged.body.request).toMatchObject({
      possibleDuplicateOf: main.id,
      possibleDuplicateRef: main.ref,
    });

    expect(
      (
        await app.call('POST', `/help-requests/${dup.id}/merge`, {
          token: responder,
          body: { intoId: dup.id },
        })
      ).status,
    ).toBe(400);
    const merged = await app.call('POST', `/help-requests/${dup.id}/merge`, {
      token: responder,
      body: { intoId: main.id },
    });
    expect(merged.status).toBe(200);
    expect(merged.body.duplicates).toEqual([{ id: dup.id, refCode: dup.ref, hasPhoto: false }]);

    // Can't merge into a request that is itself a duplicate.
    const third = await residentRequest();
    const intoDup = await app.call('POST', `/help-requests/${third.id}/merge`, {
      token: responder,
      body: { intoId: dup.id },
    });
    expect(intoDup.status).toBe(409);

    await staffPush(responder, op('help_request.event', event(main.id, 'status', 'en_route')));
    const pull = await app.call('GET', '/sync/pull', { device: dup.device.token });
    expect(pull.body.helpRequests[0]).toMatchObject({
      id: dup.id,
      status: 'en_route',
      enRouteAt: expect.any(String),
    });
  });

  it('lets a responder say "not the same emergency"', async () => {
    const main = await residentRequest({ lat: 17.5, lng: 123.5 });
    const other = await residentRequest({ lat: 17.5001, lng: 123.5 });
    const res = await app.call('POST', `/help-requests/${other.id}/not-duplicate`, {
      token: responder,
    });
    expect(res.status).toBe(200);
    expect(res.body.request.possibleDuplicateOf).toBeNull();
    expect(res.body.events.at(-1).kind).toBe('not_duplicate');
    expect(main.id).not.toBe(other.id);
  });
});
