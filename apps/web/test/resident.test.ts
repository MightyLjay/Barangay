import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { cancelHelpRequest, createHelpRequest, type HelpForm } from '../src/lib/help';
import { flushOutbox } from '../src/lib/outbox';
import {
  eraseMyData,
  profileDelivery,
  saveProfile,
  UnsentHelpError,
  type ProfileForm,
} from '../src/lib/resident';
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
const taken = (path: string, body: unknown) =>
  path === '/sync/push' ? { body: accept((body as { ops: SentOp[] }).ops) } : { body: {} };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('saving the profile', () => {
  const PROFILE: ProfileForm = {
    displayName: 'Maria',
    barangayId: 2,
    phone: null,
    smsAlerts: false,
    household: [],
    language: 'en',
  };

  it('knows whether the newest save is waiting, refused or with the barangay', async () => {
    stubServer(noSignal);
    await saveProfile(PROFILE);
    await flushOutbox();
    expect(await profileDelivery()).toBe('queued');

    stubServer((_path, body) => ({
      body: {
        results: (body as { ops: SentOp[] }).ops.map(({ opId }) => ({
          opId,
          status: 'rejected',
          reason: 'unknown_barangay',
        })),
        serverTime: new Date().toISOString(),
      },
    }));
    await saveProfile(PROFILE);
    await flushOutbox();
    expect(await profileDelivery()).toBe('rejected');

    // Corrected and saved again: the old refusal no longer counts.
    stubServer(taken);
    await saveProfile({ ...PROFILE, barangayId: 1 });
    await flushOutbox();
    expect(await profileDelivery()).toBe('sent');
  });
});

describe('"Remove my information"', () => {
  /** Asked for help with no signal: the first try failed, the next one is not due yet. */
  async function waitingRequest() {
    stubServer(noSignal);
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    return id;
  }

  it('sends a waiting request for help first, whatever its wait', async () => {
    const helpRequestId = await waitingRequest();
    await db.photos.put({ helpRequestId, state: 'sent' } as never);
    const calls = stubServer(taken);
    await eraseMyData();
    expect(calls.map((call) => call.path)).toEqual(['/sync/push', '/residents/me']);
    expect(await db.helpRequests.count()).toBe(0);
    expect(await db.photos.count()).toBe(0);
    expect(await db.device.count()).toBe(0);
  });

  it('removes nothing when a Wi-Fi login page answered instead of the server', async () => {
    stubServer(taken);
    await createHelpRequest(FORM);
    await flushOutbox();
    vi.stubGlobal('fetch', async () => new Response('<html>Sign in</html>', { status: 401 }));
    await expect(eraseMyData()).rejects.toThrow();
    expect(await db.helpRequests.count()).toBe(1);
    expect(await db.device.count()).toBe(1);
  });

  it('stops when that request cannot be sent, and removes nothing', async () => {
    const id = await waitingRequest();
    const calls = stubServer((path, body) =>
      path === '/sync/push'
        ? { status: 500, body: { error: 'internal_error' } }
        : taken(path, body),
    );
    await expect(eraseMyData()).rejects.toBeInstanceOf(UnsentHelpError);
    expect(calls.map((call) => call.path)).toEqual(['/sync/push']);
    expect(await db.helpRequests.get(id)).toMatchObject({ delivery: 'queued' });
    expect(await db.outbox.count()).toBe(1);
  });

  it('goes ahead when they cancelled that request: nobody needs it any more', async () => {
    const id = await waitingRequest();
    await cancelHelpRequest(id);
    stubServer((path, body) => (path === '/sync/push' ? { status: 500 } : taken(path, body)));
    await eraseMyData();
    expect(await db.helpRequests.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });
});
