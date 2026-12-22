import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { createHelpRequest, type HelpForm } from '../src/lib/help';
import { flushOutbox, retrySoon } from '../src/lib/outbox';
import { eraseMyData } from '../src/lib/resident';
import { phoneServer } from './server';

/**
 * "Remove my information" retires the phone's identity on the server. When the phone doesn't hear
 * that (weak signal), it still uses the old one, and everything it sends is refused until it takes
 * a new one.
 */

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
const get = async (id: string) => (await db.helpRequests.get(id))!;
const identity = async () => (await db.device.get('me'))!.id;

/** Everything that is waiting goes now, and what that leads to as well. */
async function sendAll() {
  await retrySoon(0);
  await flushOutbox();
}

/** The server erased this phone, and the answer got lost on the way. */
async function eraseUnheard(server: ReturnType<typeof phoneServer>) {
  server.connect(async (path, handle) => {
    const answer = handle();
    if (path === '/residents/me') throw new TypeError('Failed to fetch');
    return answer;
  });
  await expect(eraseMyData()).rejects.toThrow();
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the app open in two tabs', () => {
  it('a late refusal of the old identity changes nothing about a request that got through', async () => {
    const server = phoneServer();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    await eraseUnheard(server);

    // Both tabs send the request; the second one hears back only after the first is all done.
    vi.resetModules();
    const { flushOutbox: flushInSecondTab } = await import('../src/lib/outbox');
    await import('../src/lib/help');
    let answerSecond = () => {};
    let pushes = 0;
    server.connect(async (_path, handle) => {
      const answer = handle();
      if (++pushes === 2) await new Promise<void>((resolve) => (answerSecond = resolve));
      return answer;
    });
    const id = await createHelpRequest(FORM);
    const second = flushInSecondTab();
    await vi.waitFor(async () => expect(await get(id)).toMatchObject({ delivery: 'sent' }));
    const taken = await identity();
    answerSecond();
    await second;
    expect(await get(id)).toMatchObject({ delivery: 'sent' });
    expect(await identity()).toBe(taken);
    expect(server.requests.get(id)).toMatchObject({ phone: taken, status: 'new' });
  });

  it('two requests waiting under the old identity both go out, under one new identity', async () => {
    const server = phoneServer();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    await eraseUnheard(server);
    server.connect(async () => {
      throw new TypeError('Failed to fetch');
    });
    const ids = [await createHelpRequest(FORM), await createHelpRequest(FORM)];
    await flushOutbox();
    server.connect();
    await sendAll();
    for (const id of ids) {
      expect(await get(id)).toMatchObject({ delivery: 'sent' });
      expect(server.requests.get(id)!.phone).toBe(await identity());
    }
    expect(server.phones.size).toBe(2); // the erased one and the new one
  });
});
