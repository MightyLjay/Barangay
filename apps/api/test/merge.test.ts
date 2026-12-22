import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { helpRequests, helpRequestEvents, users } from '../src/db/schema';
import { applyStaffEvent } from '../src/help/actions';
import { mergeHelpRequests } from '../src/help/merge';
import type { StaffPrincipal } from '../src/auth/middleware';
import { ADMIN, startTestApp, type TestApp } from './helpers';

let t: TestApp;
let admin: string;
beforeAll(async () => {
  t = await startTestApp();
  admin = await t.login(ADMIN);
});
afterAll(() => t.close());

/** A family asks for help from its own phone. */
async function request() {
  const deviceId = randomUUID();
  const device = `${deviceId}.${randomBytes(32).toString('base64url')}`;
  const id = randomUUID();
  const res = await t.call('POST', '/sync/push', {
    device,
    body: {
      ops: [
        {
          opId: randomUUID(),
          type: 'help_request.create',
          data: {
            id,
            type: 'rescue',
            peopleCount: 3,
            barangayId: 1,
            landmark: 'Blue gate',
            lat: null,
            lng: null,
            accuracyM: null,
            notes: null,
            reporterName: null,
            reporterPhone: null,
            at: new Date().toISOString(),
          },
        },
      ],
    },
  });
  expect(res.body.results[0].status).toBe('applied');
  return { id, device, ref: res.body.results[0].ref as number };
}
const merge = (id: string, intoId: string) =>
  t.call('POST', `/help-requests/${id}/merge`, { token: admin, body: { intoId } });
const setStatus = (id: string, toStatus: string, note: string | null = null) =>
  t.call('POST', `/help-requests/${id}/events`, {
    token: admin,
    body: { eventId: randomUUID(), kind: 'status', toStatus, note, at: new Date().toISOString() },
  });
async function row(id: string) {
  const [found] = await t.db.select().from(helpRequests).where(eq(helpRequests.id, id));
  return found!;
}

describe('merging', () => {
  it('refuses to fold an open emergency into one that is closed', async () => {
    for (const closed of ['resolved', 'cancelled']) {
      const over = await request();
      await setStatus(over.id, closed, 'False alarm');
      const live = await request();
      const res = await merge(live.id, over.id);
      expect([closed, res.status, res.body.error]).toEqual([closed, 409, 'target_closed']);
      expect(await row(live.id)).toMatchObject({ status: 'new', duplicateOf: null });
      // Two closed ones may still be tidied up.
      await setStatus(live.id, 'resolved');
      expect((await merge(live.id, over.id)).status).toBe(200);
    }
  });

  it('brings reports merged earlier up to the new main request’s status', async () => {
    const main = await request();
    await setStatus(main.id, 'en_route');
    const middle = await request();
    const first = await request();
    await merge(first.id, middle.id);
    await merge(middle.id, main.id);
    expect(await row(first.id)).toMatchObject({ status: 'en_route', duplicateOf: main.id });
  });

  it('never hides both when two people merge the same pair in opposite directions', async () => {
    const [user] = await t.db.select().from(users).where(eq(users.email, ADMIN.email));
    const staff = { ...user!, barangayIds: [], sessionId: 'x' } as unknown as StaffPrincipal;
    const a = await request();
    const b = await request();
    const results = await Promise.all([
      mergeHelpRequests(t.db, staff, a.id, b.id),
      mergeHelpRequests(t.db, staff, b.id, a.id),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const hidden = [await row(a.id), await row(b.id)].filter((r) => r.duplicateOf !== null);
    expect(hidden).toHaveLength(1);
  });

  it('shows on the main request what a responder did on a report merged meanwhile', async () => {
    const main = await request();
    const report = await request();
    await merge(report.id, main.id);
    // The responder had no signal and still saw the report as its own request.
    await setStatus(report.id, 'en_route');
    const events = await t.db
      .select()
      .from(helpRequestEvents)
      .where(and(eq(helpRequestEvents.helpRequestId, main.id), eq(helpRequestEvents.kind, 'note')));
    expect(events).toMatchObject([{ note: `#${report.ref}: on the way` }]);
  });

  it('also when the merge lands while that change is being saved', async () => {
    const main = await request();
    const report = await request();
    const [user] = await t.db.select().from(users).where(eq(users.email, ADMIN.email));
    const staff = { ...user!, barangayIds: [] } as unknown as StaffPrincipal;
    // The change has read the report; before it writes, someone else merges it.
    let merged = false;
    const db = new Proxy(t.db, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (key !== 'transaction') return typeof value === 'function' ? value.bind(target) : value;
        return async (...args: Parameters<typeof target.transaction>) => {
          if (!merged) await merge(report.id, main.id);
          merged = true;
          return target.transaction(...args);
        };
      },
    });
    await applyStaffEvent({ ...t.ctx, db }, staff, {
      eventId: randomUUID(),
      helpRequestId: report.id,
      kind: 'status',
      toStatus: 'en_route',
      note: null,
      at: new Date().toISOString(),
    });
    const events = await t.db
      .select()
      .from(helpRequestEvents)
      .where(and(eq(helpRequestEvents.helpRequestId, main.id), eq(helpRequestEvents.kind, 'note')));
    expect(events).toMatchObject([{ note: `#${report.ref}: on the way` }]);
  });
});
