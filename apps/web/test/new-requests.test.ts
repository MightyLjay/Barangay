import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardSummary, StaffHelpRequest } from '@barangay/shared';
import i18n from '../src/i18n';
import { db } from '../src/lib/db';
import { reportReachable } from '../src/lib/connectivity';
import { logRequest, sendStaffEvent } from '../src/lib/staff';
import { setSound, soundState } from '../src/lib/sound';
import StaffApp from '../src/staff/StaffApp';
import {
  ADMIN_USER,
  all,
  button,
  openScreens,
  pageText,
  request,
  settled,
  signedIn,
  until,
} from './screen';
import { accept, noSignal, stubServer, type SentOp } from './server';

/**
 * How responders hear about a request that arrives while they have the app open. The whole staff
 * area is opened here, because the alert has to work on every staff screen.
 */

const screens = { '/staff/*': createElement(StaffApp) };

/** What the server has. `signal` off: nothing gets through. */
let server: StaffHelpRequest[];
let signal: boolean;
/** The account question fails while the list still answers, as on an overloaded server. */
let halfDown: boolean;
let calls: ReturnType<typeof stubServer>;
const listCalls = () => calls.filter((call) => call.path.startsWith('/help-requests')).length;

/** Counts the notes played; the browser lets the page play only after `allowed` is true. */
let notes: number;
let allowed: boolean;
class FakeAudio extends EventTarget {
  state = 'suspended';
  currentTime = 10;
  destination = {};
  resume = async () => {
    if (allowed) this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
  };
  close = async () => {};
  createGain = () => ({
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect: (to: unknown) => to,
  });
  createOscillator = () => ({
    type: '',
    frequency: { value: 0 },
    connect: (to: unknown) => to,
    start: () => void notes++,
    stop() {},
  });
}

/** What the dashboard is told: only the requests nobody has taken matter here. */
const summary = (): DashboardSummary => ({
  incident: null,
  from: '2026-12-18T00:00:00.000Z',
  helpRequests: {
    total: server.length,
    byStatus: { new: server.length, acknowledged: 0, en_route: 0, resolved: 0, cancelled: 0 },
    byType: [],
    peopleWaiting: 0,
    oldestWaitingAt: null,
    medianAckMinutes: null,
    possibleDuplicates: 0,
    unverified: 0,
  },
  checkIns: { safe: 0, evacuated: 0 },
  evacuationCenters: { open: 0, full: 0, closed: 0, capacity: 0, headcount: 0 },
  barangays: [],
  generatedAt: new Date().toISOString(),
});

const see = (state: 'visible' | 'hidden') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
};
/** The next refresh of the list, as the timer does it. */
const halfMinute = () => vi.advanceTimersByTime(30_000);
const banner = () => document.querySelector('[role="alert"]')?.textContent ?? '';

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('AudioContext', FakeAudio);
  notes = 0;
  allowed = true;
  localStorage.clear();
  setSound(false);
  server = [];
  signal = true;
  halfDown = false;
  reportReachable(true);
  calls = stubServer((path, body) => {
    if (!signal) noSignal();
    const now = new Date().toISOString();
    if (path === '/auth/me') return halfDown ? { status: 503 } : { body: ADMIN_USER };
    if (path.startsWith('/dashboard/summary')) return { body: summary() };
    if (path === '/sync/push') return { body: accept((body as { ops: SentOp[] }).ops) };
    if (path.startsWith('/help-requests')) {
      return { body: { items: server, cursor: 'next', textsWaiting: 0, serverTime: now } };
    }
    return { status: 404, body: { error: 'not_found' } };
  });
  await signedIn();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  document.title = '';
});

/** Opens a staff screen and waits for its first look at the server. */
async function open(at = '/staff') {
  const opened = openScreens(screens, at);
  await until(async () =>
    expect((await db.staffSession.get('me'))?.listFetchedAt).toBeGreaterThan(0),
  );
  await settled();
  return opened;
}

describe('the browser tab', () => {
  it('counts the requests nobody has taken, on every staff screen', async () => {
    const taken = request();
    server = [taken, request(), request({ status: 'en_route' })];
    await open('/staff/new');
    await until(() => expect(document.title).toBe('(2) Log a request · Project Barangay'));
    signal = false;
    await sendStaffEvent(taken.id, { toStatus: 'acknowledged' }); // counts before it is sent
    await until(() => expect(document.title).toBe('(1) Log a request · Project Barangay'));
    await sendStaffEvent(server[1]!.id, { toStatus: 'acknowledged' });
    await until(() => expect(document.title).toBe('Log a request · Project Barangay'));
  });

  it('names the open screen, so the list behind Back tells them apart', async () => {
    const one = request({ type: 'medical', refCode: 1042 });
    server = [one];
    const { router } = await open();
    for (const [path, name] of [
      ['/staff', 'Help requests'],
      ['/staff/dashboard', 'Dashboard'],
      [`/staff/requests/${one.id}`, 'Medical #1042'],
      ['/staff/centers', 'Centers and relief points'],
    ] as const) {
      await router.navigate(path);
      await until(() => expect(document.title).toBe(`(1) ${name} · Project Barangay`));
    }
    // It becomes the name of the saved PDF.
    await router.navigate('/staff/report');
    await until(() => expect(document.title).toBe('Situation report · Project Barangay'));
  });
});

describe('a request that arrives while the app is open', () => {
  it('is announced with its need and place, on any screen, and opens with one press', async () => {
    server = [request({ type: 'shelter' })];
    const { router } = await open('/staff/new');
    expect(banner()).toBe(''); // what was waiting already is on the list, not news

    const rescue = request({ type: 'rescue', barangayId: 2, refCode: 7001 });
    server = [...server, rescue];
    halfMinute();
    await until(() => expect(banner()).toBe('New request: Rescue · Mabini'));
    button('Open #7001').click();
    await until(() => expect(router.state.location.pathname).toBe(`/staff/requests/${rescue.id}`));
    await until(() => expect(banner()).toBe(''));
  });

  it('is counted with the others, the most urgent named first', async () => {
    await open();
    server = [
      request({ type: 'food_water', refCode: 7002 }),
      request({ type: 'medical', barangayId: 1, refCode: 7003 }),
      request({ type: 'shelter', refCode: 7004 }),
      request({ type: 'rescue', refCode: 7005, status: 'acknowledged' }), // someone has it
    ];
    halfMinute();
    await until(() => expect(banner()).toBe('3 new requests. Most urgent: Medical · Poblacion'));
    expect(button('Open #7003')).toBeTruthy();
    await i18n.changeLanguage('tl'); // whose grammar counts 3 as "one"
    await until(() =>
      expect(banner()).toBe('3 bagong request. Pinaka-agaran: Medikal · Poblacion'),
    );
    button('Itago').click();
    await until(() => expect(banner()).toBe(''));
    halfMinute();
    await settled();
    expect(banner()).toBe(''); // said once
  });

  it('is in the dashboard’s numbers at once, not at its next refresh', async () => {
    await open('/staff/dashboard');
    await until(() => expect(pageText()).toContain('Waiting for a responder0'));
    await settled(); // its own first look at the list: coming back would join that one
    vi.advanceTimersByTime(1000);
    server = [request(), request()];
    see('visible'); // the list is asked again; the dashboard's own timer has not come round
    await until(() => expect(banner()).toContain('2 new requests'));
    await until(() => expect(pageText()).toContain('Waiting for a responder2'));
  });

  it('stops being news when a colleague takes it', async () => {
    await open();
    const rescue = request();
    server = [rescue];
    halfMinute();
    await until(() => expect(banner()).toContain('New request'));
    const later = new Date(Date.now() + 1000).toISOString();
    server = [{ ...rescue, status: 'acknowledged', updatedAt: later }];
    halfMinute();
    await until(() => expect(banner()).toBe(''));
  });

  it('is not announced to the person who logged it', async () => {
    await open();
    const { landmark, notes: note, reporterName, reporterPhone } = request();
    const id = await logRequest({
      type: 'medical',
      peopleCount: 1,
      barangayId: 1,
      landmark,
      lat: null,
      lng: null,
      accuracyM: null,
      notes: note,
      reporterName,
      reporterPhone,
    });
    server = [request({ id, source: 'staff', type: 'medical' })];
    halfMinute();
    await until(() => expect(document.title).toContain('(1)'));
    expect(banner()).toBe('');
  });
});

describe('behind another tab', () => {
  it('keeps asking, also after the signal dropped and came back', async () => {
    await open();
    see('hidden');
    signal = false;
    halfMinute();
    await settled();
    signal = true;
    server = [request()];
    halfMinute();
    await until(() => expect(document.title).toContain('(1)'));
    await until(() => expect(banner()).toContain('New request'));
  });

  it('asks at once when the person comes back', async () => {
    await open();
    see('hidden');
    server = [request()];
    see('visible');
    await until(() => expect(document.title).toContain('(1)'));
  });

  it('does not ask again and again when only part of the server answers', async () => {
    halfDown = true;
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      // The list comes a moment after the failure, so the app sees "no signal", then "signal".
      if (url.includes('/help-requests')) await new Promise((resolve) => setTimeout(resolve, 20));
      return answer(url, init);
    });
    await open();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(listCalls()).toBeLessThanOrEqual(3);
  });

  it('asks at once when the signal comes back', async () => {
    await open();
    signal = false;
    halfMinute();
    await settled();
    signal = true;
    server = [request()];
    vi.advanceTimersByTime(10_000); // before the next half minute
    reportReachable(true);
    await until(() => expect(banner()).toContain('New request'));
  });

  it('in the public demo stops after 15 minutes, so a forgotten tab lets the server sleep', async () => {
    await db.meta.put({
      key: 'reference',
      org: { id: 1, name: 'San Isidro', psgcCode: null, smsNumber: null },
      incident: null,
      alerts: [],
      demo: true,
      fetchedAt: Date.now(),
    } as never);
    await open();
    see('hidden');
    for (let minute = 1; minute <= 14; minute++) {
      const before = listCalls();
      vi.advanceTimersByTime(60_000);
      await until(() => expect(listCalls()).toBeGreaterThan(before));
      await settled(5); // let that answer be saved
    }
    vi.advanceTimersByTime(2 * 60_000);
    await settled();
    const last = listCalls();
    vi.advanceTimersByTime(5 * 60_000);
    await settled();
    expect(listCalls()).toBe(last);
    see('visible');
    await until(() => expect(listCalls()).toBeGreaterThan(last));
  }, 15_000); // 22 minutes, one at a time: longer than the usual limit on a busy computer
});

describe('the sound', () => {
  const arrive = async () => {
    server = [...server, request()];
    halfMinute();
    await until(() => expect(banner()).not.toBe(''));
  };

  it('is off until someone turns it on, and that press lets them hear it', async () => {
    await open();
    await arrive();
    expect(notes).toBe(0);
    all('button', 'Turn on sound')[0]!.click();
    await until(() => expect(notes).toBeGreaterThan(0));
    expect(soundState()).toBe('on');
    await until(() => expect(button('Sound').getAttribute('aria-checked')).toBe('true'));
  });

  it('plays once for requests that arrive together', async () => {
    await open();
    setSound(true);
    await until(() => expect(notes).toBeGreaterThan(0));
    const once = notes;
    notes = 0;
    vi.advanceTimersByTime(10_000);
    server = [request(), request(), request()];
    halfMinute();
    await until(() => expect(banner()).toContain('3 new requests'));
    expect(notes).toBe(once);
  });

  it('says so when the browser keeps it quiet until the page is touched', async () => {
    allowed = false; // as after a reload
    await open();
    setSound(true);
    await until(() => expect(pageText()).toContain('Tap anywhere on this page once'));
    expect(soundState()).toBe('blocked');
    allowed = true;
    window.dispatchEvent(new Event('pointerdown'));
    await until(() => expect(soundState()).toBe('on'));
    await until(() => expect(pageText()).not.toContain('Tap anywhere on this page once'));
  });

  it('is remembered on this phone', () => {
    setSound(true);
    expect(localStorage.getItem('request-sound')).toBe('on');
    setSound(false);
    expect(localStorage.getItem('request-sound')).toBeNull();
  });
});
