import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { cancelHelpRequest, createHelpRequest, pullUpdates, type HelpForm } from '../src/lib/help';
import { flushOutbox, retrySoon } from '../src/lib/outbox';
import {
  eraseMyData,
  markSafe,
  profileDelivery,
  saveProfile,
  type ProfileForm,
} from '../src/lib/resident';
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
const CHILD = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ana',
  ageGroup: 'child' as const,
};
const PROFILE: ProfileForm = {
  displayName: 'Maria',
  barangayId: 2,
  phone: null,
  smsAlerts: false,
  household: [CHILD],
  language: 'en',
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

const noSignal = async () => {
  throw new TypeError('Failed to fetch');
};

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
    server.connect(noSignal);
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

describe('asked for help and cancelled it with no signal, under the old identity', () => {
  it('responders get the request with its cancellation, not a request that is still open', async () => {
    const server = phoneServer();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    await eraseUnheard(server);

    server.connect(noSignal);
    const cancelled = await createHelpRequest(FORM);
    await cancelHelpRequest(cancelled);
    const needed = await createHelpRequest(FORM);
    await flushOutbox();
    server.connect();
    await sendAll();
    expect(server.requests.get(cancelled)).toMatchObject({ status: 'cancelled' });
    expect(await get(cancelled)).toMatchObject({
      delivery: 'sent',
      status: 'cancelled',
      cancelRequested: false,
      cancelRefused: false,
    });
    expect(server.requests.get(needed)).toMatchObject({ status: 'new' });
    expect(await get(needed)).toMatchObject({ delivery: 'sent', status: 'new' });
  });

  it('meanwhile the phone keeps saying that it is cancelling', async () => {
    const server = phoneServer();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    await eraseUnheard(server);

    server.connect(noSignal);
    const id = await createHelpRequest(FORM);
    await cancelHelpRequest(id);
    await flushOutbox();
    let pushes = 0;
    server.connect(async (_path, handle) => (++pushes === 1 ? handle() : noSignal()));
    await sendAll();
    expect(await get(id)).toMatchObject({ delivery: 'queued', cancelRequested: true });
    expect((await get(id)).cancelRefused).toBeFalsy();
    expect(
      (await db.outbox.where('state').equals('pending').sortBy('createdAt')).map((op) => op.type),
    ).toEqual(['help_request.create', 'help_request.cancel']);
  });
});

describe('a registered household, after the phone took a new identity', () => {
  /** "I'm Safe" for everyone, as the screen sends it. */
  async function allSafe() {
    const { displayName, household } = (await db.profile.get('me'))!;
    await markSafe({
      status: 'safe',
      facilityId: null,
      people: [
        { memberId: null, personName: displayName },
        ...household.map(({ id, name }) => ({ memberId: id, personName: name })),
      ],
    });
  }
  const deliveries = async () => (await db.checkIns.toArray()).map((checkIn) => checkIn.delivery);

  async function erasedHousehold() {
    const server = phoneServer();
    server.connect();
    await saveProfile(PROFILE);
    await flushOutbox();
    await eraseUnheard(server);
    return server;
  }

  it('can still be marked safe, the children too', async () => {
    const server = await erasedHousehold();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    await allSafe();
    await flushOutbox();
    expect(await deliveries()).toEqual(['sent', 'sent']);
    expect(server.safe).toEqual(['me', 'Ana']);
    expect(server.phones.get(await identity())).toMatchObject({ registered: true });
  });

  it.each(['before', 'after'])(
    'reports that were waiting go out as well, made %s the request',
    async (order) => {
      const server = await erasedHousehold();
      server.connect(noSignal);
      if (order === 'before') await allSafe();
      const id = await createHelpRequest(FORM);
      if (order === 'after') await allSafe();
      await flushOutbox();
      server.connect();
      await sendAll();
      expect(await get(id)).toMatchObject({ delivery: 'sent' });
      expect(await deliveries()).toEqual(['sent', 'sent']);
      expect(server.safe.toSorted()).toEqual(['Ana', 'me']);
    },
  );

  it.each(['before', 'after'])(
    'a profile that was waiting goes out as well, saved %s the request',
    async (order) => {
      const server = await erasedHousehold();
      server.connect(noSignal);
      const save = () => saveProfile({ ...PROFILE, displayName: 'Maria Cruz' });
      if (order === 'before') await save();
      await createHelpRequest(FORM);
      if (order === 'after') await save();
      await flushOutbox();
      server.connect();
      await sendAll();
      expect(await db.outbox.where('state').equals('pending').count()).toBe(0);
      expect(server.phones.get(await identity())).toMatchObject({ registered: true });
      expect(await profileDelivery()).toBe('sent');
      await allSafe();
      await flushOutbox();
      expect(await deliveries()).toEqual(['sent', 'sent']);
    },
  );
});

describe('asking for help while "Remove my information" is under way', () => {
  /** Registered, with an older request; removal has started and `during` runs before its answer. */
  async function removeWhile(
    server: ReturnType<typeof phoneServer>,
    during: { beforeErased?: () => Promise<void>; afterErased?: () => Promise<void> },
  ) {
    server.connect(async (path, handle) => {
      if (path !== '/residents/me') return handle();
      await during.beforeErased?.();
      const answer = handle();
      await during.afterErased?.();
      return answer;
    });
    await eraseMyData();
  }
  async function registered() {
    const server = phoneServer();
    server.connect();
    await saveProfile(PROFILE);
    const older = await createHelpRequest(FORM);
    await flushOutbox();
    return { server, older };
  }
  /** Everything about the person is gone; the new request is all that is left. */
  async function expectOnly(id: string, older: string) {
    expect(await db.profile.count()).toBe(0);
    expect(await get(older)).toBeUndefined();
    expect(await db.helpRequests.toCollection().primaryKeys()).toEqual([id]);
  }

  it('the request is kept, and goes out as from a new phone', async () => {
    const { server, older } = await registered();
    const erased = await identity();
    let id = '';
    await removeWhile(server, {
      afterErased: async () => {
        server.connect(noSignal);
        const photo = { bytes: new Uint8Array([0xff, 0xd8, 1]).buffer, width: 1, height: 1 };
        id = await createHelpRequest(FORM, photo);
        await flushOutbox();
      },
    });
    await expectOnly(id, older);
    expect(await get(id)).toMatchObject({ delivery: 'queued' });
    expect(await db.photos.get(id)).toMatchObject({ state: 'pending' });
    expect(await identity()).not.toBe(erased);

    server.connect();
    await sendAll();
    expect(await get(id)).toMatchObject({ delivery: 'sent' });
    expect((await get(id)).lostAt).toBeUndefined();
    expect(server.requests.get(id)).toMatchObject({ phone: await identity(), status: 'new' });
  });

  it('so is one that is cancelled again, with its cancellation', async () => {
    const { server, older } = await registered();
    let id = '';
    await removeWhile(server, {
      afterErased: async () => {
        server.connect(noSignal);
        id = await createHelpRequest(FORM);
        await cancelHelpRequest(id);
        await flushOutbox();
      },
    });
    await expectOnly(id, older);
    server.connect();
    await sendAll();
    expect(server.requests.get(id)).toMatchObject({ status: 'cancelled' });
    expect(await get(id)).toMatchObject({ status: 'cancelled' });
  });

  it('one that already got through under a new identity is still followed', async () => {
    const { server, older } = await registered();
    let id = '';
    await removeWhile(server, {
      afterErased: async () => {
        id = await createHelpRequest(FORM);
        await vi.waitFor(async () => expect(await get(id)).toMatchObject({ delivery: 'sent' }));
      },
    });
    await expectOnly(id, older);
    expect((await get(id)).lostAt).toBeUndefined();
    expect(server.requests.get(id)!.phone).toBe(await identity());
  });

  it('one the server took just before it erased the phone stays in sight, as not followed', async () => {
    const { server, older } = await registered();
    let id = '';
    await removeWhile(server, {
      beforeErased: async () => {
        id = await createHelpRequest(FORM);
        await vi.waitFor(async () => expect(await get(id)).toMatchObject({ delivery: 'sent' }));
      },
    });
    await expectOnly(id, older);
    await pullUpdates();
    expect((await get(id)).lostAt).toBeGreaterThan(0);
  });

  it('unless they had cancelled it by then: that is how it ended', async () => {
    const { server, older } = await registered();
    let id = '';
    await removeWhile(server, {
      beforeErased: async () => {
        id = await createHelpRequest(FORM);
        await cancelHelpRequest(id);
        await vi.waitFor(async () => expect(await get(id)).toMatchObject({ status: 'cancelled' }));
      },
    });
    await expectOnly(id, older);
    await pullUpdates();
    expect((await get(id)).lostAt).toBeUndefined();
  });

  it('the same when only the answer to it was lost: it is not called refused', async () => {
    const { server, older } = await registered();
    let id = '';
    await removeWhile(server, {
      beforeErased: async () => {
        server.connect(async (_path, handle) => {
          handle();
          throw new TypeError('Failed to fetch');
        });
        id = await createHelpRequest(FORM);
        await flushOutbox();
      },
    });
    await expectOnly(id, older);
    server.connect();
    await sendAll();
    expect(await get(id)).toMatchObject({ delivery: 'sent' });
    expect((await get(id)).lostAt).toBeGreaterThan(0);
  });

  it('keeps the identity when the server never knew this phone: nothing was erased', async () => {
    const { server, older } = await registered();
    server.phones.clear(); // the demo's nightly reset
    const before = await identity();
    let id = '';
    await removeWhile(server, {
      afterErased: async () => {
        id = await createHelpRequest(FORM);
        await vi.waitFor(async () => expect(await get(id)).toMatchObject({ delivery: 'sent' }));
      },
    });
    await expectOnly(id, older);
    expect(await identity()).toBe(before);
    expect((await get(id)).lostAt).toBeUndefined();
  });
});
