import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DashboardSummary } from '@barangay/shared';
import { barangays, helpRequests, incidents } from '../src/db/schema';
import { ADMIN, startTestApp, type TestApp } from './helpers';

/**
 * The situation report's own figures. The storm here ended two weeks ago: its requests are no
 * longer on anyone's list, and the report has to be right all the same.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let app: TestApp;
let admin: string;
let poblacion: number;
const start = Math.floor((Date.now() - 14 * DAY) / HOUR) * HOUR; // on the hour
let refCode = 90_000;

async function incident(startedAt: number, closedAt: number | null): Promise<number> {
  const [row] = await app.db
    .insert(incidents)
    .values({
      orgId: app.orgId,
      name: 'Old storm',
      type: 'typhoon',
      status: closedAt === null ? 'active' : 'closed',
      startedAt: new Date(startedAt),
      closedAt: closedAt === null ? null : new Date(closedAt),
    })
    .returning({ id: incidents.id });
  return row!.id;
}

/** One request: when it came, was answered and ended, in minutes from the start of the storm. */
async function request(
  incidentId: number | null,
  base: number,
  type: 'rescue' | 'medical',
  people: number,
  status: 'new' | 'acknowledged' | 'resolved' | 'cancelled',
  [received, answered, ended]: [number, number?, number?],
) {
  const at = (minutes?: number) =>
    minutes === undefined ? null : new Date(base + minutes * MINUTE);
  await app.db.insert(helpRequests).values({
    id: randomUUID(),
    orgId: app.orgId,
    refCode: refCode++,
    incidentId,
    barangayId: poblacion,
    type,
    status,
    peopleCount: people,
    source: 'staff',
    clientCreatedAt: at(received)!,
    receivedAt: at(received)!,
    acknowledgedAt: at(answered),
    resolvedAt: at(ended),
    updatedAt: at(ended ?? answered ?? received)!,
  });
}

async function report(query = '') {
  const res = await app.call('GET', `/dashboard/summary${query}`, { token: admin });
  expect(res.status).toBe(200);
  return (res.body as DashboardSummary).report!;
}

beforeAll(async () => {
  app = await startTestApp();
  admin = await app.login(ADMIN);
  poblacion = (await app.db.select().from(barangays)).find((b) => b.name === 'Poblacion')!.id;
  const list = await app.call('GET', '/incidents', { token: admin });
  const active = list.body.find((i: { status: string }) => i.status === 'active');
  await app.call('POST', `/incidents/${active.id}/close`, { token: admin });
});
afterAll(() => app.close());

describe('the situation report’s figures', () => {
  it('are complete for an emergency that ended weeks ago', async () => {
    const id = await incident(start, start + 5 * HOUR);
    await request(id, start, 'rescue', 4, 'resolved', [5, 10, 70]);
    await request(id, start, 'rescue', 3, 'resolved', [20, 65, 130]);
    await request(id, start, 'medical', 2, 'cancelled', [61, undefined, 90]);
    await request(id, start, 'medical', 6, 'acknowledged', [130, 400]);
    await request(id, start, 'medical', 1, 'new', [250]);

    const r = await report(`?incidentId=${id}`);
    expect(r.peopleHelped).toBe(7);
    expect(r.needs.filter((n) => n.total > 0)).toEqual([
      { type: 'rescue', total: 2, open: 0, peopleOpen: 0, resolved: 2 },
      { type: 'medical', total: 3, open: 2, peopleOpen: 7, resolved: 0 },
    ]);
    expect(r.answered).toEqual({ under15: 1, under30: 0, under60: 1, under120: 0, over120: 1 });
    expect(r.periods.hours).toBe(1);
    expect(r.periods.items).toEqual(
      [
        [2, 2], // 0:05 and 0:20 came in
        [1, 1], // one more at 1:01; two ended at 1:10 and 1:30
        [1, 1], // 2:10 came in, and 0:20's ended at 2:10
        [0, 1],
        [1, 2], // 4:10 came in; both are still open
      ].map(([received, open], i) => ({
        from: new Date(start + i * HOUR).toISOString(),
        received,
        open,
      })),
    );
  });

  it('use longer periods for a longer emergency', async () => {
    const id = await incident(start, start + 10 * DAY);
    await request(id, start, 'rescue', 1, 'new', [9 * 24 * 60]);
    const { periods } = await report(`?incidentId=${id}`);
    expect(periods.hours).toBe(12);
    expect(periods.items.length).toBeLessThanOrEqual(21);
    expect(periods.items.reduce((sum, p) => sum + p.received, 0)).toBe(1);
    expect(periods.items.at(-1)).toMatchObject({ received: 0, open: 1 });
  });

  it('start the open line with what was already open', async () => {
    const id = await incident(Date.now() - 2 * HOUR, null);
    const { periods } = await report();
    // Two left open by the storm of two weeks ago, one by the longer one: open all along.
    expect(periods.items.map((p) => p.received)).toEqual(periods.items.map(() => 0));
    expect(periods.items[0]!.open).toBe(3);
    expect(periods.items.at(-1)!.open).toBe(3);
    await app.call('POST', `/incidents/${id}/close`, { token: admin });
  });

  it('cover the last 7 days when there is no emergency', async () => {
    await request(null, Date.now(), 'medical', 5, 'resolved', [-90, -85, -30]);
    const r = await report();
    expect(r.peopleHelped).toBe(5);
    // This one, and the one the longer storm left open 5 days ago.
    expect(r.periods.items.reduce((sum, p) => sum + p.received, 0)).toBe(2);
    expect(r.periods.items.at(-1)!.open).toBe(3);
  });
});
