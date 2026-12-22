import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { DashboardSummary, HelpRequestInput } from '@barangay/shared';
import { barangays, helpRequests, householdMembers } from '../src/db/schema';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

let app: TestApp;
let responder: string;
let admin: string;
const brgy: Record<string, number> = {};

beforeAll(async () => {
  app = await startTestApp();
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
function helpRequest(overrides: Partial<HelpRequestInput> = {}): HelpRequestInput {
  spot += 1;
  return {
    id: randomUUID(),
    type: 'rescue',
    peopleCount: 1,
    barangayId: brgy['Poblacion']!,
    landmark: null,
    lat: 15 + spot * 0.01,
    lng: 121 + spot * 0.01,
    accuracyM: 20,
    notes: null,
    reporterName: null,
    reporterPhone: null,
    at: new Date().toISOString(),
    ...overrides,
  };
}

async function residentRequest(overrides: Partial<HelpRequestInput> = {}) {
  const request = helpRequest(overrides);
  const res = await app.call('POST', '/sync/push', {
    device: newDevice().token,
    body: { ops: [op('help_request.create', request)] },
  });
  expect(res.body.results[0].status).toBe('applied');
  return request.id;
}

async function staffStatus(token: string, id: string, toStatus: string) {
  const res = await app.call('POST', '/sync/push', {
    token,
    body: {
      ops: [
        op('help_request.event', {
          eventId: randomUUID(),
          helpRequestId: id,
          kind: 'status',
          toStatus,
          note: null,
          at: new Date().toISOString(),
        }),
      ],
    },
  });
  expect(res.body.results[0].status).toBe('applied');
}

async function summary(token: string, query = ''): Promise<DashboardSummary> {
  const res = await app.call('GET', `/dashboard/summary${query}`, { token });
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return res.body;
}

const row = (s: DashboardSummary, name: string) =>
  s.barangays.find((b) => b.barangayId === brgy[name]);

describe('dashboard summary', () => {
  it('counts requests, people and check-ins for the active incident', async () => {
    const before = await summary(admin);
    expect(before.incident?.status).toBe('active');

    const family = await residentRequest({ peopleCount: 4, type: 'rescue' });
    const medical = await residentRequest({ type: 'medical' });
    await residentRequest({ barangayId: brgy['Mabini']!, type: 'food_water', peopleCount: 2 });
    await staffStatus(responder, medical, 'acknowledged');

    // A merged duplicate is the same emergency: it must not be counted twice.
    const dup = await residentRequest({ peopleCount: 4 });
    const merged = await app.call('POST', `/help-requests/${dup}/merge`, {
      token: admin,
      body: { intoId: family },
    });
    expect(merged.status).toBe(200);

    // One household: the resident marks safe, then evacuated (latest wins); their child is safe.
    const device = newDevice();
    const child = randomUUID();
    const checkIn = (memberId: string | null, status: string, minutesAgo: number) =>
      op('check_in.create', {
        id: randomUUID(),
        memberId,
        status,
        facilityId: null,
        at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      });
    const pushed = await app.call('POST', '/sync/push', {
      device: device.token,
      body: {
        ops: [
          op('resident.upsert', {
            id: device.id,
            displayName: 'Maria',
            barangayId: brgy['Poblacion'],
            phone: null,
            language: 'en',
            consentVersion: 'test',
            consentAt: new Date().toISOString(),
            smsAlerts: false,
            household: [{ id: child, name: 'Ana', ageGroup: 'child' }],
          }),
          checkIn(null, 'safe', 30),
          checkIn(null, 'evacuated', 5),
          checkIn(child, 'safe', 5),
        ],
      },
    });
    expect(pushed.body.results.every((r: { status: string }) => r.status === 'applied')).toBe(true);

    const after = await summary(admin);
    const h = after.helpRequests;
    expect(h.total - before.helpRequests.total).toBe(3);
    expect(h.byStatus.new - before.helpRequests.byStatus.new).toBe(2);
    expect(h.byStatus.acknowledged - before.helpRequests.byStatus.acknowledged).toBe(1);
    expect(h.peopleWaiting - before.helpRequests.peopleWaiting).toBe(7);
    expect(h.byType.find((t) => t.type === 'food_water')!.open).toBeGreaterThanOrEqual(1);
    expect(h.oldestWaitingAt).not.toBeNull();
    expect(h.medianAckMinutes).toBe(0);
    expect(after.checkIns.safe - before.checkIns.safe).toBe(1);
    expect(after.checkIns.evacuated - before.checkIns.evacuated).toBe(1);

    expect(row(after, 'Poblacion')!.open - row(before, 'Poblacion')!.open).toBe(2);
    expect(row(after, 'Poblacion')!.waiting - row(before, 'Poblacion')!.waiting).toBe(1);
    expect(row(after, 'Mabini')!.peopleWaiting - row(before, 'Mabini')!.peopleWaiting).toBe(2);
    expect(after.barangays).toHaveLength(5); // every barangay listed, quiet ones too

    // Seeded centers: three open (one at 0/80), one full.
    expect(after.evacuationCenters).toEqual({
      open: 3,
      full: 1,
      closed: 0,
      capacity: 930,
      headcount: 305,
    });
  });

  it('keeps a person marked safe as their own person after they leave the household', async () => {
    const device = newDevice();
    const ana = randomUUID();
    const save = (household: unknown[]) =>
      op('resident.upsert', {
        id: device.id,
        displayName: 'Maria',
        barangayId: brgy['Poblacion'],
        phone: null,
        language: 'en',
        consentVersion: 'test',
        consentAt: new Date().toISOString(),
        smsAlerts: false,
        household,
      });
    const checkIn = (memberId: string | null, status: string) =>
      op('check_in.create', {
        id: randomUUID(),
        memberId,
        status,
        facilityId: null,
        at: new Date().toISOString(),
      });
    const push = async (...ops: ReturnType<typeof op>[]) => {
      const res = await app.call('POST', '/sync/push', { device: device.token, body: { ops } });
      return res.body.results.map((r: { status: string; reason?: string }) => r.reason ?? r.status);
    };
    const before = (await summary(admin)).checkIns;
    const change = async () => {
      const now = (await summary(admin)).checkIns;
      return { safe: now.safe - before.safe, evacuated: now.evacuated - before.evacuated };
    };
    await push(
      save([
        { id: ana, name: 'Ana', ageGroup: 'child' },
        { id: randomUUID(), name: 'Ben', ageGroup: 'adult' },
      ]),
      checkIn(null, 'safe'),
      checkIn(ana, 'evacuated'),
    );
    expect(await change()).toEqual({ safe: 1, evacuated: 1 });

    await push(save([]));
    // Maria is still safe, Ana still evacuated; Ana's name is gone and nothing new can be added.
    expect(await change()).toEqual({ safe: 1, evacuated: 1 });
    const left = await app.db
      .select({ id: householdMembers.id, name: householdMembers.name })
      .from(householdMembers)
      .where(eq(householdMembers.residentId, device.id));
    expect(left).toEqual([{ id: ana, name: '' }]);
    expect(await push(checkIn(ana, 'safe'))).toEqual(['unknown_member']);
    // Back in the household: the same person as before.
    expect(
      await push(save([{ id: ana, name: 'Ana', ageGroup: 'child' }]), checkIn(ana, 'safe')),
    ).toEqual(['applied', 'applied']);
    expect(await change()).toEqual({ safe: 2, evacuated: 0 });
  });

  it('limits a responder to their barangays', async () => {
    await residentRequest({ barangayId: brgy['Mabini']! });
    const mine = await summary(responder);
    expect(mine.barangays.map((b) => b.barangayId).sort()).toEqual(
      [brgy['Poblacion'], brgy['San Isidro']].sort(),
    );
    const all = await summary(admin);
    expect(mine.helpRequests.total).toBeLessThan(all.helpRequests.total);
    expect(mine.evacuationCenters).toMatchObject({ open: 1, full: 1, capacity: 450 });
  });

  it('falls back to the last week without an incident; a new incident adopts open requests', async () => {
    const active = (await summary(admin)).incident!;
    const closed = await app.call('POST', `/incidents/${active.id}/close`, { token: admin });
    expect(closed.status).toBe(200);

    const orphan = await residentRequest({ barangayId: brgy['Santa Cruz']! });
    const fallback = await summary(admin);
    expect(fallback.incident).toBeNull();
    expect(row(fallback, 'Santa Cruz')!.open).toBeGreaterThanOrEqual(1);

    // The closed incident can still be looked at.
    const past = await summary(admin, `?incidentId=${active.id}`);
    expect(past.incident).toMatchObject({ id: active.id, status: 'closed' });

    const created = await app.call('POST', '/incidents', {
      token: admin,
      body: { name: 'Flash flood', type: 'flood' },
    });
    expect(created.status).toBe(201);
    const [adopted] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, orphan));
    expect(adopted!.incidentId).toBe(created.body.id);
    const fresh = await summary(admin);
    expect(fresh.incident!.id).toBe(created.body.id);
    expect(row(fresh, 'Santa Cruz')!.open).toBeGreaterThanOrEqual(1);
  });

  it('keeps counting a request left open by a closed emergency after the next one starts', async () => {
    const first = (await summary(admin)).incident!;
    const left = await residentRequest({ barangayId: brgy['Mabini']!, peopleCount: 6 });
    const done = await residentRequest({ barangayId: brgy['Mabini']! });
    await staffStatus(admin, done, 'resolved');
    await app.call('POST', `/incidents/${first.id}/close`, { token: admin });
    const past = await summary(admin, `?incidentId=${first.id}`);
    await app.call('POST', '/incidents', {
      token: admin,
      body: { name: 'Second flood', type: 'flood' },
    });
    // It still belongs to the first emergency, and it is still on everyone's list.
    const [kept] = await app.db.select().from(helpRequests).where(eq(helpRequests.id, left));
    expect(kept!.incidentId).toBe(first.id);

    const now = await summary(admin);
    expect(row(now, 'Mabini')).toMatchObject({ resolved: 0 });
    expect(row(now, 'Mabini')!.peopleWaiting).toBeGreaterThanOrEqual(6);
    expect(now.helpRequests.oldestWaitingAt).not.toBeNull();
    // The figures of the emergency that ended stay as they were.
    const { generatedAt: _then, ...before } = past;
    const { generatedAt: _now, ...after } = await summary(admin, `?incidentId=${first.id}`);
    expect(after).toEqual(before);
  });

  it('counts requests with no barangay for a responder, whose list shows them too', async () => {
    const before = await summary(responder);
    const id = await residentRequest({ barangayId: brgy['Mabini']!, type: 'shelter' });
    await app.db.update(helpRequests).set({ barangayId: null }).where(eq(helpRequests.id, id));
    const list = await app.call('GET', '/help-requests', { token: responder });
    expect(list.body.items.some((r: { id: string }) => r.id === id)).toBe(true);

    const after = await summary(responder);
    expect(after.helpRequests.byStatus.new - before.helpRequests.byStatus.new).toBe(1);
    expect(after.barangays.find((b) => b.barangayId === null)).toMatchObject({ open: 1 });

    // A responder without barangays has an empty list, so also empty numbers.
    const users = await app.call('GET', '/users', { token: admin });
    const me = users.body.find((u: { email: string }) => u.email === RESPONDER.email);
    const assign = (barangayIds: number[]) =>
      app.call('PATCH', `/users/${me.id}`, { token: admin, body: { barangayIds } });
    await assign([]);
    expect((await summary(responder)).helpRequests.total).toBe(0);
    await assign(me.barangayIds);
  });

  it('takes the check-in that arrived last, whatever the phone’s clock says', async () => {
    const before = await summary(admin);
    const device = newDevice();
    const checkIn = (status: string, at: string) =>
      op('check_in.create', { id: randomUUID(), memberId: null, status, facilityId: null, at });
    const push = (ops: unknown[]) =>
      app.call('POST', '/sync/push', { device: device.token, body: { ops } });
    await push([
      op('resident.upsert', {
        id: device.id,
        displayName: 'Jose',
        barangayId: brgy['Poblacion'],
        phone: null,
        language: 'en',
        consentVersion: 'test',
        consentAt: new Date().toISOString(),
        smsAlerts: false,
        household: [],
      }),
      checkIn('safe', new Date().toISOString()),
    ]);
    // The phone was restarted without signal and thinks it is 2015.
    const later = await push([checkIn('evacuated', '2015-01-01T00:00:00.000Z')]);
    expect(later.body.results[0].status).toBe('applied');
    const after = await summary(admin);
    expect(after.checkIns.evacuated - before.checkIns.evacuated).toBe(1);
    expect(after.checkIns.safe - before.checkIns.safe).toBe(0);
  });

  it('needs a signed-in staff member and a real incident', async () => {
    expect((await app.call('GET', '/dashboard/summary')).status).toBe(401);
    expect(
      (await app.call('GET', '/dashboard/summary?incidentId=99999', { token: admin })).status,
    ).toBe(404);
    expect(
      (await app.call('GET', '/dashboard/summary?incidentId=abc', { token: admin })).status,
    ).toBe(400);
  });
});
