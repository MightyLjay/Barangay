import { randomBytes, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { count, eq } from 'drizzle-orm';
import { helpRequests, residents } from '../src/db/schema';
import { RESPONDER, startTestApp, type TestApp } from './helpers';

/**
 * How many help requests get through at once. Nothing here is ever refused: what goes over a limit
 * is left out of the answer, and the phone keeps it and sends it later (outbox.test.ts, web).
 */

let t: TestApp;
beforeEach(async () => {
  // The limits are off in test mode, where a dozen phones share one address.
  t = await startTestApp({ NODE_ENV: 'development' });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await t.close();
});

const newDevice = () => `${randomUUID()}.${randomBytes(32).toString('base64url')}`;
const helpOp = (id: string = randomUUID()) => ({
  opId: randomUUID(),
  type: 'help_request.create',
  data: {
    id,
    type: 'rescue',
    peopleCount: 1,
    barangayId: 1,
    landmark: null,
    lat: null,
    lng: null,
    accuracyM: null,
    notes: null,
    reporterName: null,
    reporterPhone: null,
    at: new Date().toISOString(),
  },
});
const push = (device: string, ops: unknown[]) =>
  t.call('POST', '/sync/push', { device, body: { ops } });
const saved = async () => (await t.db.select({ n: count() }).from(helpRequests))[0]!.n;

describe('one phone', () => {
  it('gets ten requests through in ten minutes; the rest are not answered, so they wait', async () => {
    const device = newDevice();
    const ops = Array.from({ length: 14 }, () => helpOp());
    const first = await push(device, ops);
    expect(first.status).toBe(200);
    expect(first.body.results.map((r: { opId: string }) => r.opId)).toEqual(
      ops.slice(0, 10).map((op) => op.opId),
    );
    expect(first.body.results.every((r: { status: string }) => r.status === 'applied')).toBe(true);

    const again = await push(device, ops.slice(10));
    expect(again.status).toBe(200);
    expect(again.body.results).toEqual([]);
    expect(await saved()).toBe(10);
  });

  it('gets the waiting ones through once the ten minutes are over', async () => {
    const device = newDevice();
    const ops = Array.from({ length: 12 }, () => helpOp());
    await push(device, ops);
    for (let i = 0; i < 5; i++) await push(device, ops.slice(10)); // trying again costs nothing
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + 10 * 60_000 + 1000);
    const later = await push(device, ops.slice(10));
    expect(later.body.results).toMatchObject([{ status: 'applied' }, { status: 'applied' }]);
    expect(await saved()).toBe(12);
  });

  it('still hears about a request that arrived before, when its answer was lost', async () => {
    const device = newDevice();
    const id = randomUUID();
    await push(device, [helpOp(id), ...Array.from({ length: 11 }, () => helpOp())]);
    const retry = await push(device, [helpOp(id)]);
    expect(retry.body.results).toMatchObject([{ status: 'duplicate' }]);
  });

  it('keeps its order: nothing after a waiting request goes ahead of it', async () => {
    const device = newDevice();
    await push(
      device,
      Array.from({ length: 10 }, () => helpOp()),
    );
    const waiting = helpOp();
    const cancel = {
      opId: randomUUID(),
      type: 'help_request.cancel',
      data: {
        eventId: randomUUID(),
        helpRequestId: waiting.data.id,
        at: new Date().toISOString(),
      },
    };
    const res = await push(device, [waiting, cancel]);
    // Handled first, the cancellation would be refused: its request is not on the server yet.
    expect(res.body.results).toEqual([]);
  });

  it('does not use up the share of the phone beside it', async () => {
    await push(
      newDevice(),
      Array.from({ length: 12 }, () => helpOp()),
    );
    const other = await push(newDevice(), [helpOp()]);
    expect(other.body.results).toMatchObject([{ status: 'applied' }]);
  });
});

describe('many phones the server has never seen, from one address', () => {
  it('get sixty requests through a minute, whatever ids they make up', async () => {
    for (let i = 0; i < 60; i++) await push(newDevice(), [helpOp()]);
    const over = await push(newDevice(), [helpOp()]);
    expect(over.status).toBe(200);
    expect(over.body.results).toEqual([]);
    expect(await saved()).toBe(60);
    // A phone that has to wait is not saved either, or a flood would still fill the table.
    expect((await t.db.select({ n: count() }).from(residents))[0]!.n).toBe(60);
  });

  it('do not hold up a phone the server has known for a while', async () => {
    const known = newDevice();
    await push(known, [helpOp()]);
    await t.db
      .update(residents)
      .set({ createdAt: new Date(Date.now() - 2 * 3_600_000) })
      .where(eq(residents.id, known.split('.')[0]!));
    for (let i = 0; i < 60; i++) await push(newDevice(), [helpOp()]);
    expect((await push(newDevice(), [helpOp()])).body.results).toEqual([]);
    expect((await push(known, [helpOp()])).body.results).toMatchObject([{ status: 'applied' }]);
  });

  it('share one limit on asking at all: a made-up id is not a new phone', async () => {
    const statuses: number[] = [];
    const notHelp = () => ({ opId: randomUUID(), type: 'something.new', data: {} });
    for (let i = 0; i < 301; i++) statuses.push((await push(newDevice(), [notHelp()])).status);
    expect(statuses.slice(0, 300).every((status) => status === 200)).toBe(true);
    expect(statuses[300]).toBe(429);
  });

  it('do not hold up a responder', async () => {
    const token = await t.login(RESPONDER);
    for (let i = 0; i < 61; i++) await push(newDevice(), [helpOp()]);
    const log = { ...helpOp(), type: 'help_request.log' };
    const res = await t.call('POST', '/sync/push', { token, body: { ops: [log] } });
    expect(res.body.results).toMatchObject([{ status: 'applied' }]);
  });

  it('are not limited together for a load test, where one computer plays every phone', async () => {
    const app = await startTestApp({ NODE_ENV: 'development', LIMIT_PER_ADDRESS: 'false' });
    try {
      for (let i = 0; i < 70; i++) {
        const res = await app.call('POST', '/sync/push', {
          device: newDevice(),
          body: { ops: [helpOp()] },
        });
        expect(res.body.results).toMatchObject([{ status: 'applied' }]);
      }
    } finally {
      await app.close();
    }
  });
});
