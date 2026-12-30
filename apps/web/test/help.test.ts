import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResidentHelpRequest } from '@barangay/shared';
import { db } from '../src/lib/db';
import {
  askForUpdates,
  cancelHelpRequest,
  createHelpRequest,
  pullUpdates,
  requestsForHome,
  type HelpForm,
} from '../src/lib/help';
import { flushOutbox, retrySoon } from '../src/lib/outbox';
import { accept, noSignal, opsOf, phoneServer, stubServer, type SentOp } from './server';

const FORM: HelpForm = {
  type: 'rescue',
  peopleCount: 5,
  barangayId: 2,
  landmark: 'beside the chapel',
  lat: null,
  lng: null,
  accuracyM: null,
  notes: null,
  reporterName: null,
  reporterPhone: null,
};
const taken = (_path: string, body: unknown) => ({ body: accept((body as { ops: SentOp[] }).ops) });
/** The server says no to everything, and why. */
const refuse = (reason: string) => (_path: string, body: unknown) => ({
  body: {
    results: (body as { ops: SentOp[] }).ops.map(({ opId }) => ({
      opId,
      status: 'rejected',
      reason,
    })),
    serverTime: new Date().toISOString(),
  },
});
const onHome = async (now?: number) =>
  requestsForHome(await db.helpRequests.toArray(), now).map((r) => r.id);
const get = async (id: string) => (await db.helpRequests.get(id))!;
const news = (change: Partial<ResidentHelpRequest> & { id: string }) => ({
  body: {
    helpRequests: [
      {
        refCode: 1042,
        type: 'rescue',
        status: 'acknowledged',
        acknowledgedAt: '2026-12-22T08:05:00.000Z',
        resolvedAt: null,
        updatedAt: '2026-12-22T08:05:00.000Z',
        ...change,
      },
    ],
    cursor: 'c1',
    serverTime: '2026-12-22T08:06:00.000Z',
  },
});

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('asking for help', () => {
  it('with no signal: saved on the phone, honestly shown as not sent, and sent later', async () => {
    stubServer(noSignal);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ delivery: 'queued', refCode: null, status: 'new' });

    const calls = stubServer(taken);
    await retrySoon(0);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ delivery: 'sent', refCode: 1042 });
    // The request keeps the id the phone gave it, whatever happened on the way.
    expect(opsOf(calls[0]!)[0]!.data).toMatchObject({ id, ...FORM });
  });

  it('needs no account: the phone makes its own identity and proves it with a secret', async () => {
    const calls = stubServer(taken);
    await createHelpRequest(FORM);
    await flushOutbox();
    const device = (await db.device.get('me'))!;
    expect(calls[0]!.headers['x-device-token']).toBe(`${device.id}.${device.secret}`);
    expect(device.secret.length).toBeGreaterThanOrEqual(43); // 32 random bytes
  });

  it('says so when the server refuses it', async () => {
    stubServer((_path, body) => {
      const answer = accept((body as { ops: SentOp[] }).ops);
      answer.results = answer.results.map(({ opId }) => ({
        opId,
        status: 'rejected',
        reason: 'invalid',
      }));
      return { body: answer };
    });
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ delivery: 'rejected', reason: 'invalid' });
  });
});

describe('after "Remove my information" lost its answer', () => {
  // The server erased the phone's identity, but the phone never heard that and still uses it.
  const token = async () => {
    const { id, secret } = (await db.device.get('me'))!;
    return `${id}.${secret}`;
  };

  it('a request for help still gets through, as from a new phone', async () => {
    stubServer(noSignal);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    const erased = await token();
    const profile = { key: 'me', id: erased.split('.')[0]!, displayName: 'Maria', household: [] };
    await db.profile.put(profile as never);

    const calls: ReturnType<typeof stubServer> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      const body = JSON.parse(init.body as string) as { ops: SentOp[] };
      calls.push({ path: url, body, headers });
      const answer =
        headers['x-device-token'] === erased
          ? refuse('device_mismatch')('', body)
          : taken('', body);
      return new Response(JSON.stringify(answer.body));
    });
    await retrySoon(0);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ delivery: 'sent', refCode: 1042 });
    expect(calls).toHaveLength(2);
    expect(opsOf(calls[1]!)[0]!.data).toEqual(opsOf(calls[0]!)[0]!.data); // the same request
    // One identity on the phone again: saving the profile later works too.
    expect((await db.profile.get('me'))!.id).toBe((await db.device.get('me'))!.id);
  });

  it('gives up after one new identity, and says the request was refused', async () => {
    const calls = stubServer(refuse('device_mismatch'));
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ delivery: 'rejected', reason: 'device_mismatch' });
    expect(calls).toHaveLength(2);
  });
});

describe('a refused request', () => {
  const HOUR = 3_600_000;

  it('stays on the home screen for a day: nobody else will tell them it never arrived', async () => {
    stubServer(refuse('invalid'));
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    expect(await onHome()).toEqual([id]);
    expect(await onHome(Date.now() + 23 * HOUR)).toEqual([id]);
    expect(await onHome(Date.now() + 25 * HOUR)).toEqual([]);
  });

  it('leaves the home screen once a request made after the refusal got through', async () => {
    stubServer(refuse('invalid'));
    const refused = await createHelpRequest(FORM);
    await flushOutbox();
    await db.helpRequests.update(refused, {
      createdAt: Date.now() - HOUR,
      refusedAt: Date.now() - HOUR,
    });
    stubServer(noSignal);
    const second = await createHelpRequest(FORM);
    await flushOutbox();
    expect(await onHome()).toEqual([second, refused]); // the second may still be refused too
    stubServer(taken);
    await retrySoon(0);
    await flushOutbox();
    expect(await onHome()).toEqual([second]);
  });
});

describe('two requests made with no signal, the first one refused', () => {
  it('keeps the refused one on the home screen: they cannot have seen it yet', async () => {
    stubServer(noSignal);
    const refused = await createHelpRequest(FORM);
    await db.helpRequests.update(refused, { createdAt: Date.now() - 60_000 });
    const second = await createHelpRequest({ ...FORM, type: 'medical' });
    await flushOutbox();
    stubServer((_path, body) => {
      const answer = accept((body as { ops: SentOp[] }).ops);
      const { opId } = answer.results[0]!;
      answer.results[0] = { opId, status: 'rejected', reason: 'invalid' };
      return { body: answer };
    });
    await retrySoon(0);
    await flushOutbox();
    expect(await get(refused)).toMatchObject({ delivery: 'rejected' });
    expect(await get(second)).toMatchObject({ delivery: 'sent' });
    expect(await onHome()).toEqual([second, refused]);
  });
});

describe('hearing back', () => {
  /** A request the server already has. */
  async function sentRequest() {
    stubServer(taken);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    return id;
  }

  it('shows that a responder has seen it', async () => {
    const id = await sentRequest();
    stubServer(() => news({ id }));
    await pullUpdates();
    expect(await get(id)).toMatchObject({ status: 'acknowledged' });
    expect((await db.device.get('me'))!.pullCursor).toBe('c1');
  });

  it('asks again when someone presses the button while an older answer is still on its way', async () => {
    const id = await sentRequest();
    let arrive = () => {};
    const late = new Promise<void>((resolve) => (arrive = resolve));
    const calls = stubServer(async () => {
      if (calls.length > 1) return news({ id });
      await late;
      return news({ id, status: 'new', updatedAt: '2026-12-22T08:00:00.000Z' });
    });
    const older = pullUpdates();
    const pressed = askForUpdates();
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    arrive();
    await Promise.all([older, pressed]);
    expect(calls).toHaveLength(2);
    expect((await get(id)).status).toBe('acknowledged');
  });

  it('never goes backwards when an older answer arrives late', async () => {
    const id = await sentRequest();
    stubServer(() => news({ id, status: 'en_route', updatedAt: '2026-12-22T08:10:00.000Z' }));
    await pullUpdates();
    stubServer(() => news({ id, status: 'acknowledged', updatedAt: '2026-12-22T08:05:00.000Z' }));
    await pullUpdates();
    expect((await get(id)).status).toBe('en_route');
  });

  it('ignores requests made on another phone, and costs nothing when none is open', async () => {
    const id = await sentRequest();
    stubServer(() => news({ id: crypto.randomUUID() }));
    await pullUpdates();
    expect(await db.helpRequests.count()).toBe(1);
    await db.helpRequests.update(id, { status: 'resolved' });
    const calls = stubServer(() => news({ id }));
    await pullUpdates();
    expect(calls).toHaveLength(0);
  });
});

describe('when the server no longer knows this phone', () => {
  const forgotten = () => ({ status: 401, body: { error: 'unknown_device' } });

  async function sentRequest() {
    stubServer(taken);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    return id;
  }

  it('stops following its requests, and says so on Home for a day', async () => {
    const id = await sentRequest();
    const calls = stubServer(forgotten);
    await pullUpdates();
    expect((await get(id)).lostAt).toBeGreaterThan(0);
    expect(await onHome()).toEqual([id]);
    expect(await onHome(Date.now() + 25 * 3_600_000)).toEqual([]);
    await pullUpdates();
    expect(calls).toHaveLength(1); // nothing left to ask about
  });

  it('also while a newer request waits to go: that registers the phone again, not the old one', async () => {
    const id = await sentRequest();
    stubServer(noSignal);
    const newer = await createHelpRequest(FORM);
    await flushOutbox();
    stubServer(forgotten);
    await pullUpdates();
    expect((await get(id)).lostAt).toBeGreaterThan(0);
    expect((await get(newer)).lostAt).toBeUndefined();
  });

  it('but not a request the phone is still sending, known only from an earlier update', async () => {
    // It arrived and its answer got lost; the status update after that still found it there.
    stubServer(noSignal);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    await db.helpRequests.update(id, { delivery: 'sent', refCode: 1042 });
    stubServer(forgotten);
    await pullUpdates();
    expect((await get(id)).lostAt).toBeUndefined(); // sent again, it will be there again
  });

  describe('and something new registered it again before it could ask', () => {
    /** A request from yesterday; the server has been rebuilt since and got a new one from here. */
    async function rebuilt() {
      phoneServer().connect();
      const older = await createHelpRequest(FORM);
      await flushOutbox();
      await pullUpdates();
      const server = phoneServer();
      server.connect();
      const newer = await createHelpRequest(FORM);
      await flushOutbox();
      expect(server.requests.has(older)).toBe(false);
      return { older, newer };
    }

    it('the first check after opening the app finds out', async () => {
      const { older, newer } = await rebuilt();
      vi.resetModules();
      const opened = await import('../src/lib/help');
      await opened.pullUpdates();
      expect((await get(older)).lostAt).toBeGreaterThan(0);
      expect((await get(newer)).lostAt).toBeUndefined();
    });

    it('and so does cancelling it, at once', async () => {
      const { older } = await rebuilt();
      await cancelHelpRequest(older);
      await flushOutbox();
      await vi.waitFor(async () => expect((await get(older)).lostAt).toBeGreaterThan(0));
    });

    it('so does an app that stayed open, within the hour', async () => {
      const { older, newer } = await rebuilt();
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61 * 60_000);
      await pullUpdates();
      expect((await get(older)).lostAt).toBeGreaterThan(0);
      expect((await get(newer)).lostAt).toBeUndefined();
    });
  });

  it('concludes nothing from a full page of requests: there may be more', async () => {
    const id = await sentRequest();
    const answer = news({ id: crypto.randomUUID() });
    const [one] = answer.body.helpRequests;
    answer.body.helpRequests = Array.from({ length: 50 }, () => ({
      ...one!,
      id: crypto.randomUUID(),
    }));
    stubServer(() => answer);
    await pullUpdates();
    expect((await get(id)).lostAt).toBeUndefined();
  });

  it('also stops following older requests when the phone takes a new identity', async () => {
    const older = await sentRequest();
    let refused = false;
    stubServer((path, body) => {
      if (refused) return taken(path, body);
      refused = true;
      return refuse('device_mismatch')(path, body);
    });
    const newer = await createHelpRequest(FORM);
    await flushOutbox();
    expect((await get(older)).lostAt).toBeGreaterThan(0);
    expect(await get(newer)).toMatchObject({ delivery: 'sent' });
    expect((await get(newer)).lostAt).toBeUndefined();
  });
});

describe('cancelling', () => {
  it('waits for the server before saying it is cancelled', async () => {
    stubServer(taken);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    stubServer(noSignal);
    await cancelHelpRequest(id);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ status: 'new', cancelRequested: true });
    stubServer(taken);
    await retrySoon(0);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ status: 'cancelled', cancelRequested: false });
  });

  it('keeps the request when responders are already on the way', async () => {
    stubServer(taken);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    stubServer((path, body) => {
      if (path.startsWith('/sync/pull')) return news({ id, status: 'en_route' });
      const answer = accept((body as { ops: SentOp[] }).ops);
      answer.results = answer.results.map(({ opId }) => ({
        opId,
        status: 'rejected',
        reason: 'too_late',
      }));
      return { body: answer };
    });
    await cancelHelpRequest(id);
    await flushOutbox();
    expect(await get(id)).toMatchObject({ cancelRequested: false, cancelRefused: true });
    expect((await get(id)).status).not.toBe('cancelled');
  });
});
