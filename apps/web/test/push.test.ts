import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoginResponse } from '@barangay/shared';
import i18n from '../src/i18n';
import { db } from '../src/lib/db';
import { checkPush, pushStatus } from '../src/lib/push';
import { signIn, signOut } from '../src/lib/staff';
import StaffApp from '../src/staff/StaffApp';
import {
  ADMIN_USER,
  all,
  button,
  fill,
  openScreens,
  pageText,
  RESPONDER_USER,
  signedIn,
  until,
} from './screen';
import { noSignal, stubServer } from './server';

/**
 * Notifications on this phone while the app is closed. The browser's part (the question, the
 * address it makes) is played here; the server's part is apps/api/test/push.test.ts, and the
 * service worker runs for real in e2e/push.spec.ts.
 */

const base64url = (data: Uint8Array) =>
  btoa(String.fromCharCode(...data))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const RAW_KEY = Uint8Array.from({ length: 65 }, (_, i) => 255 - i);
const KEY = base64url(RAW_KEY);

let permission: NotificationPermission;
let answer: NotificationPermission;
let subscription: ReturnType<typeof subscribed> | null;
let made: number;
let worker: EventTarget & { ready?: unknown; getRegistration?: unknown };
let signal: boolean;
/** What the server says when a phone is saved. */
let saving: number;
/** The list's answer takes until this is done. */
let listArrives: Promise<void>;
let calls: ReturnType<typeof stubServer>;

const subscribed = (key = RAW_KEY) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${++made}`,
  options: { applicationServerKey: key.buffer },
  toJSON() {
    return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } };
  },
  unsubscribe: async () => {
    subscription = null;
    return true;
  },
});

const saved = () =>
  calls.filter((c) => c.path === '/push/subscription' && c.body !== undefined).map((c) => c.body);

beforeEach(async () => {
  permission = 'default';
  answer = 'granted';
  subscription = null;
  made = 0;
  signal = true;
  saving = 204;
  listArrives = Promise.resolve();
  const pushManager = {
    getSubscription: async () => subscription,
    subscribe: async () => (subscription = subscribed()),
  };
  worker = Object.assign(new EventTarget(), {
    ready: Promise.resolve({ pushManager }),
    getRegistration: async () => ({ pushManager }),
  });
  vi.stubGlobal('PushManager', () => {});
  vi.stubGlobal('Notification', {
    get permission() {
      return permission;
    },
    requestPermission: async () => (permission = answer),
  });
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
  calls = stubServer(async (path) => {
    if (!signal) noSignal();
    if (path === '/push/key') return { body: { publicKey: KEY } };
    if (path === '/push/subscription') return { status: saving === 204 ? 200 : saving };
    if (path === '/auth/me') return { body: ADMIN_USER };
    if (path === '/auth/login') {
      const body: LoginResponse = {
        token: 'next',
        expiresAt: '2036-01-01T00:00:00.000Z',
        user: RESPONDER_USER,
      };
      return { body };
    }
    if (path.startsWith('/help-requests')) {
      await listArrives;
      const serverTime = new Date().toISOString();
      return { body: { items: [], cursor: 'next', textsWaiting: 0, serverTime } };
    }
    return { status: 404, body: { error: 'not_found' } };
  });
  await signedIn();
  await checkPush('en'); // forgets how the test before this one left it
  return () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  };
});

const open = () => openScreens({ '/staff/*': createElement(StaffApp) }, '/staff');
const isOn = () => button('Notifications').getAttribute('aria-checked');

/** A browser where no media query matches. */
const noMatch = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

describe('turning notifications on', () => {
  it('asks the browser, saves the phone in its language, and says to look for the first one', async () => {
    await i18n.changeLanguage('tl');
    open();
    await until(() => expect(isOn()).toBe('false'));
    button('Notifications').click();
    await until(() => expect(isOn()).toBe('true'));
    expect(saved().at(-1)).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      keys: { p256dh: 'p', auth: 'a' },
      language: 'tl',
    });
    expect(pageText()).toContain('Nakabukas na ang notifications.');
  });

  it('says how to allow them when the browser blocks them', async () => {
    answer = 'denied';
    open();
    await until(() => button('Notifications'));
    button('Notifications').click();
    await until(() => expect(pageText()).toContain('Your browser blocks notifications'));
    expect(isOn()).toBe('false');
    expect(saved()).toEqual([]);
  });

  it('never says "on" when the first notification could not be delivered', async () => {
    saving = 409;
    open();
    await until(() => button('Notifications'));
    button('Notifications').click();
    await until(() => expect(pageText()).toContain('Notifications could not be turned on.'));
    expect(isOn()).toBe('false');
    expect(subscription).toBeNull();
  });

  it('makes a new address when the server has another key than the one this browser used', async () => {
    permission = 'granted';
    subscription = subscribed(new Uint8Array(65));
    const old = subscription;
    signal = false; // so the check at the start leaves it
    open();
    await until(() => expect(isOn()).toBe('true'));
    button('Notifications').click();
    await until(() => expect(isOn()).toBe('false'));
    subscription = old;
    signal = true;
    button('Notifications').click();
    await until(() => expect(isOn()).toBe('true'));
    expect(subscription).not.toBe(old);
  });

  it('tells an iPhone user to put the app on the Home Screen first', async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('matchMedia', noMatch);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; …) Safari');
    await checkPush('en');
    open();
    await until(() => button('Notifications'));
    button('Notifications').click();
    await until(() => expect(pageText()).toContain('add this app to the Home Screen first'));
  });

  it('is not offered where the browser cannot do it', async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('matchMedia', noMatch);
    open();
    await until(() => {
      expect(pageText()).toContain('Help requests');
      expect(pushStatus().state).toBe('hidden');
      expect(all('button', 'Notifications')).toHaveLength(0);
    });
  });
});

describe('when the app opens again', () => {
  beforeEach(() => {
    permission = 'granted';
    subscription = subscribed();
  });

  it('tells the server about this phone once more', async () => {
    open();
    await until(() => expect(saved()).toHaveLength(1));
    await until(() => expect(isOn()).toBe('true'));
  });

  it('is off again if the server no longer takes this phone', async () => {
    saving = 409;
    await checkPush('en');
    expect(pushStatus().state).toBe('off');
    expect(subscription).toBeNull();
  });

  it('stays on without signal', async () => {
    signal = false;
    await checkPush('en');
    expect(pushStatus().state).toBe('on');
    expect(subscription).not.toBeNull();
  });
});

describe('it ends on this phone', () => {
  beforeEach(async () => {
    permission = 'granted';
    subscription = subscribed();
    await checkPush('en');
  });

  it('when the person switches it off', async () => {
    open();
    await until(() => expect(isOn()).toBe('true'));
    button('Notifications').click();
    await until(() => expect(isOn()).toBe('false'));
    expect(subscription).toBeNull();
    // The switch is back at once; the server hears it right after.
    await until(() =>
      expect(calls.some((c) => c.path === '/push/subscription' && c.body === undefined)).toBe(true),
    );
  });

  it('when they sign out, also without signal', async () => {
    signal = false;
    await signOut();
    expect(subscription).toBeNull();
    expect(await db.staffSession.count()).toBe(0);
  });

  it('when somebody else signs in on a shared phone', async () => {
    await signIn('rico@lgu.test', 'a password');
    expect(subscription).toBeNull();
    expect(pushStatus().state).toBe('off');
  });
});

describe('a message from the service worker', () => {
  const tell = (data: unknown, answerTo?: () => void) =>
    worker.dispatchEvent(
      Object.assign(new Event('message'), {
        data,
        ports: answerTo ? [{ postMessage: answerTo }] : [],
      }),
    );

  it('refreshes the list at once, and opens the request that was tapped', async () => {
    const { router } = open();
    const asked = () => calls.filter((c) => c.path.startsWith('/help-requests')).length;
    await until(() => expect(asked()).toBeGreaterThan(0));
    await until(async () => expect((await db.staffSession.get('me'))?.listFetchedAt).toBeTruthy());
    const before = asked();
    await until(() => {
      tell({ type: 'refresh-requests' });
      expect(asked()).toBeGreaterThan(before);
    });
    tell({ type: 'open', path: '/staff/requests/abc' });
    await until(() => expect(router.state.location.pathname).toBe('/staff/requests/abc'));
  });

  it('that opens the list shows every request, also those a filter had left out', async () => {
    const { router } = open();
    const need = () => document.querySelector('select')!;
    await until(() => fill(need(), 'medical'));
    await until(() => expect(need().value).toBe('medical'));
    await until(() => {
      tell({ type: 'open', path: '/staff' });
      expect(need().value).toBe('');
    });
    expect(router.state.location.pathname).toBe('/staff');
  });

  it('asks again when it arrives while an older answer is still on its way', async () => {
    let arrive = () => {};
    listArrives = new Promise<void>((resolve) => (arrive = resolve));
    open();
    const asked = () => calls.filter((c) => c.path.startsWith('/help-requests')).length;
    await until(() => expect(asked()).toBe(1));
    tell({ type: 'refresh-requests' });
    arrive();
    await until(() => expect(asked()).toBe(2));
  });

  it('is answered by a staff screen, so the notification opens in that tab', async () => {
    open();
    await until(() => button('Notifications'));
    const heard = vi.fn<() => void>();
    await until(() => {
      tell({ type: 'is-staff-screen' }, heard);
      expect(heard).toHaveBeenCalled();
    });
  });
});
