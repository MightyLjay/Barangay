import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_SYNC_BATCH } from '@barangay/shared';
import { db } from '../src/lib/db';
import { backoffDelay, enqueue, flushOutbox, retrySoon } from '../src/lib/outbox';
import { accept, noSignal, opsOf, stubServer, type SentOp } from './server';

/** Reports instead of real requests: the outbox doesn't care what an op holds. */
const add = (n: number) => enqueue('check_in.create', { n });
const numbers = (ops: SentOp[]) => ops.map((op) => op.data.n);
const waiting = () => db.outbox.orderBy('createdAt').toArray();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the outbox', () => {
  it('sends what is waiting in the order it was done, then forgets it', async () => {
    const calls = stubServer((_path, body) => ({ body: accept((body as { ops: SentOp[] }).ops) }));
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 10));
    for (const n of [1, 2, 3]) await add(n);
    await flushOutbox();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.path).toBe('/sync/push');
    expect(numbers(opsOf(calls[0]!))).toEqual([1, 2, 3]);
    expect(await waiting()).toEqual([]);
  });

  it('keeps that order when the phone corrects its clock in between', async () => {
    const calls = stubServer((_path, body) => ({ body: accept((body as { ops: SentOp[] }).ops) }));
    const clock = vi.spyOn(Date, 'now');
    const noon = Date.parse('2026-12-22T04:00:00.000Z');
    for (const [n, time] of [noon, noon, noon - 60_000, noon - 59_000].entries()) {
      clock.mockReturnValue(time);
      await add(n + 1);
    }
    clock.mockReturnValue(noon);
    await flushOutbox();
    expect(numbers(opsOf(calls[0]!))).toEqual([1, 2, 3, 4]);
  });

  it('keeps everything when there is no signal, and sends the same ids later', async () => {
    let signal = false;
    const calls = stubServer((_path, body) =>
      signal ? { body: accept((body as { ops: SentOp[] }).ops) } : noSignal(),
    );
    await add(1);
    await flushOutbox();
    const [kept] = await waiting();
    expect(kept).toMatchObject({ state: 'pending', attempts: 1 });
    expect(kept!.nextAttemptAt).toBeGreaterThan(Date.now());

    // Not due yet: nothing goes out until the wait is over, or the signal comes back.
    signal = true;
    await flushOutbox();
    expect(calls).toHaveLength(1);
    await retrySoon(0);
    await flushOutbox();
    expect(calls).toHaveLength(2);
    // The same id both times, so a server that did get the first one counts it once.
    expect(opsOf(calls[1]!)[0]!.opId).toBe(opsOf(calls[0]!)[0]!.opId);
    expect(await waiting()).toEqual([]);
  });

  it('treats a server that is starting up (502) or too busy (429) as "try later"', async () => {
    for (const status of [502, 503, 429, 500]) {
      stubServer(() => ({ status, body: { error: 'x' } }));
      await db.outbox.clear();
      await add(1);
      await flushOutbox();
      expect(await waiting()).toMatchObject([{ state: 'pending', attempts: 1 }]);
    }
  });

  it('sends one batch at a time, and everybody asking at once shares it', async () => {
    const calls = stubServer((_path, body) => ({ body: accept((body as { ops: SentOp[] }).ops) }));
    for (let n = 0; n < MAX_SYNC_BATCH + 3; n++) await add(n);
    await Promise.all([flushOutbox(), flushOutbox(), flushOutbox()]);
    expect(calls.map((call) => opsOf(call).length)).toEqual([MAX_SYNC_BATCH, 3]);
  });

  it('sends what is saved during its last look at once, not a second later', async () => {
    const calls = stubServer((_path, body) => ({ body: accept((body as { ops: SentOp[] }).ops) }));
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    await add(1);
    // It looks once more when the first is sent: who is sending, then what is waiting. A request
    // saved between the two:
    const session = db.staffSession.get.bind(db.staffSession);
    let looks = 0;
    vi.spyOn(db.staffSession, 'get').mockImplementation((async (key: 'me') => {
      if (++looks === 2) {
        clock += 5;
        await add(2);
      }
      return session(key);
    }) as never);
    await flushOutbox();
    expect(calls.flatMap((call) => numbers(opsOf(call)))).toEqual([1, 2]);
    expect(await waiting()).toEqual([]);
  });

  it('halves a batch the server calls too big, and gives up only on one that never fits', async () => {
    const calls = stubServer((_path, body) => {
      const { ops } = body as { ops: SentOp[] };
      const tooBig = ops.length > 2 || ops.some((op) => op.data.n === 3);
      return tooBig ? { status: 413 } : { body: accept(ops) };
    });
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 10));
    for (const n of [1, 2, 3, 4]) await add(n);
    await flushOutbox();
    const left = await waiting();
    expect(left).toMatchObject([{ data: { n: 3 }, state: 'rejected', reason: 'too_large' }]);
    const delivered = calls.flatMap((call) => numbers(opsOf(call)));
    expect(delivered).toContain(4); // the one behind it still went out
  });

  it('keeps what the server asks to wait, in its order, and sends the same ids later', async () => {
    let room = 1; // the server takes this many and leaves the rest unanswered
    const calls = stubServer((_path, body) => ({
      body: accept((body as { ops: SentOp[] }).ops.slice(0, room)),
    }));
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 10));
    for (const n of [1, 2, 3]) await add(n);
    await flushOutbox();
    expect(calls).toHaveLength(1); // no hurry: it does not ask again at once
    const kept = await waiting();
    expect(kept.map((op) => [op.data, op.state, op.attempts])).toEqual([
      [{ n: 2 }, 'pending', 1],
      [{ n: 3 }, 'pending', 1],
    ]);

    room = 25;
    clock += 60_000;
    await flushOutbox();
    expect(opsOf(calls[1]!).map((op) => op.opId)).toEqual(kept.map((op) => op.opId));
    expect(await waiting()).toEqual([]);
  });

  it('marks what the server refuses, so the screen can say so, and moves on', async () => {
    stubServer((_path, body) => {
      const { ops } = body as { ops: SentOp[] };
      const { results } = accept(ops);
      results[0] = { opId: ops[0]!.opId, status: 'rejected', reason: 'invalid' };
      return { body: { results, serverTime: new Date().toISOString() } };
    });
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 10));
    await add(1);
    await add(2);
    await flushOutbox();
    expect(await waiting()).toMatchObject([
      { data: { n: 1 }, state: 'rejected', reason: 'invalid' },
    ]);
  });

  it('holds a responder’s updates until someone signs in, and keeps them if the session ended', async () => {
    let session: 'good' | 'ended' = 'ended';
    const calls = stubServer((_path, body) => {
      const { ops } = body as { ops: SentOp[] };
      if (session === 'good') return { body: accept(ops) };
      return {
        body: {
          results: ops.map((op) => ({ opId: op.opId, status: 'rejected', reason: 'unauthorized' })),
          serverTime: new Date().toISOString(),
        },
      };
    });
    const signIn = (token: string) =>
      db.staffSession.put({
        key: 'me',
        token,
        expiresAt: '2030-01-01T00:00:00.000Z',
        user: {} as never,
        expired: false,
      });

    await enqueue('help_request.event', { n: 1 });
    await flushOutbox();
    expect(calls).toHaveLength(0); // nobody signed in

    await signIn('old');
    await flushOutbox();
    expect(calls[0]!.headers.authorization).toBe('Bearer old');
    expect((await db.staffSession.get('me'))!.expired).toBe(true);
    expect(await waiting()).toMatchObject([{ state: 'pending' }]);

    session = 'good';
    await signIn('new');
    await flushOutbox();
    expect(await waiting()).toEqual([]);
  });
});

describe('waiting between tries', () => {
  it('doubles from 10 seconds to a 5 minute limit, spread out by up to half either way', () => {
    const spread = (attempts: number) => {
      const tries = Array.from({ length: 300 }, () => backoffDelay(attempts));
      return [Math.min(...tries), Math.max(...tries)] as const;
    };
    for (const [attempts, seconds] of [
      [1, 10],
      [2, 20],
      [3, 40],
      [8, 300],
      [50, 300],
    ] as const) {
      const [low, high] = spread(attempts);
      expect(low).toBeGreaterThanOrEqual(seconds * 500);
      expect(high).toBeLessThanOrEqual(seconds * 1500);
      // Really spread out: a barangay's phones must not all come back in the same second.
      expect(high - low).toBeGreaterThan(seconds * 500);
    }
  });

  it('goes again soon when the signal comes back while a try is still failing', async () => {
    let fail: (() => void) | undefined;
    vi.stubGlobal(
      'fetch',
      () => new Promise((_resolve, reject) => (fail = () => reject(new TypeError('timed out')))),
    );
    await add(1);
    const oldTry = flushOutbox();
    await vi.waitFor(() => expect(fail).toBeDefined());
    const soon = retrySoon(0);
    fail!();
    await Promise.all([oldTry, soon]);
    expect((await waiting())[0]!.nextAttemptAt).toBeLessThanOrEqual(Date.now());
  });

  it('is not stretched to hours when the phone corrects a clock that ran ahead', async () => {
    const clock = vi.spyOn(Date, 'now');
    const now = Date.parse('2026-12-22T04:00:00.000Z');
    clock.mockReturnValue(now + 6 * 3_600_000);
    stubServer(noSignal);
    await add(1);
    await flushOutbox();
    clock.mockReturnValue(now);
    stubServer((_path, body) => ({ body: accept((body as { ops: SentOp[] }).ops) }));
    await flushOutbox();
    expect(await waiting()).toEqual([]);
  });

  it('a new report sends the older ones too, instead of queueing behind their wait', async () => {
    stubServer(noSignal);
    await add(1);
    await flushOutbox();
    await add(2);
    const due = await waiting();
    expect(due).toHaveLength(2);
    expect(due.every((op) => op.nextAttemptAt <= Date.now())).toBe(true);
  });
});
