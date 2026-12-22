import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { createHelpRequest, type HelpForm } from '../src/lib/help';
import { flushOutbox, retrySoon } from '../src/lib/outbox';
import { refreshReference, runSync } from '../src/lib/sync';
import { accept, noSignal, stubServer, type SentOp } from './server';

const FORM: HelpForm = {
  type: 'rescue',
  peopleCount: 5,
  barangayId: 2,
  landmark: null,
  lat: null,
  lng: null,
  accuracyM: null,
  notes: null,
  reporterName: null,
  reporterPhone: null,
};
const photo = () => ({ bytes: new Uint8Array([0xff, 0xd8, 1]).buffer, width: 1, height: 1 });

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the centers, hotlines and alerts', () => {
  it('are asked for again after the phone corrects a clock that ran ahead', async () => {
    const calls = stubServer(noSignal);
    const saved = (fetchedAt: number) =>
      db.meta.put({ key: 'reference', org: {} as never, incident: null, fetchedAt });
    await saved(Date.now() - 10_000);
    expect(await refreshReference()).toBe('fresh');
    await saved(Date.now() + 30 * 24 * 3_600_000);
    await refreshReference();
    expect(calls.map((call) => call.path)).toEqual(['/bootstrap']);
  });
});

describe('a sync pass', () => {
  it('sends at once when the signal comes back while an older pass is still running', async () => {
    // An earlier request is with the responders, so every pass also asks for its news.
    stubServer((_path, body) => ({ body: accept((body as { ops: SentOp[] }).ops) }));
    await createHelpRequest(FORM);
    await flushOutbox();
    stubServer(noSignal);
    const waiting = await createHelpRequest(FORM, photo());
    await flushOutbox();
    await db.outbox.toCollection().modify({ attempts: 6, nextAttemptAt: Date.now() });

    let signal = false;
    let askedForNews = false;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url.includes('/sync/pull')) {
        askedForNews = true;
        return new Promise(() => {}); // no answer for a long time
      }
      if (!signal) throw new TypeError('Failed to fetch');
      if (url.includes('/photo')) return new Response(null, { status: 204 });
      const { ops } = JSON.parse(init.body as string) as { ops: SentOp[] };
      return new Response(JSON.stringify(accept(ops)));
    });
    void runSync();
    await vi.waitFor(() => expect(askedForNews).toBe(true));
    expect(await db.helpRequests.get(waiting)).toMatchObject({ delivery: 'queued' });

    signal = true;
    await retrySoon(0);
    void runSync();
    await vi.waitFor(async () => {
      expect(await db.helpRequests.get(waiting)).toMatchObject({ delivery: 'sent' });
      expect(await db.photos.get(waiting)).toMatchObject({ state: 'sent' });
    });
  });
});
