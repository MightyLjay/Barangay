import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HelpRequestInput, StaffHelpRequest } from '@barangay/shared';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import { flushOutbox } from '../src/lib/outbox';
import { refreshStaffList, sendStaffEvent } from '../src/lib/staff';
import StaffApp from '../src/staff/StaffApp';
import { StaffNewRequest } from '../src/staff/StaffNewRequest';
import { StaffRequestDetail } from '../src/staff/StaffRequestDetail';
import { StaffRequests } from '../src/staff/StaffRequests';
import {
  RESPONDER_USER,
  all,
  button,
  field,
  fill,
  openScreens,
  pageText,
  request,
  signedIn,
  until,
} from './screen';
import { accept, noSignal, opsOf, stubServer, type SentOp } from './server';

const screens = {
  '/staff': createElement(StaffRequests),
  '/staff/new': createElement(StaffNewRequest),
  '/staff/texts': createElement('p', null, 'the texts'),
};

const call: HelpRequestInput = {
  id: '11111111-1111-4111-8111-111111111111',
  type: 'medical',
  peopleCount: 4,
  barangayId: 2,
  landmark: 'Blue gate behind the chapel',
  lat: null,
  lng: null,
  accuracyM: null,
  notes: 'Needs insulin',
  reporterName: 'Lola Nena',
  reporterPhone: '+639175550123',
  at: '2026-12-22T01:00:00.000Z',
};

/** A phoned-in request the server said no to. */
const refused = (reason: string) =>
  db.outbox.put({
    opId: 'refused-1',
    type: 'help_request.log',
    data: call,
    createdAt: 1,
    state: 'rejected',
    attempts: 0,
    nextAttemptAt: 0,
    reason,
  });

const refuse = (reason: string) => (_path: string, body: unknown) => ({
  body: {
    results: (body as { ops: SentOp[] }).ops.map((op) => ({
      opId: op.opId,
      status: 'rejected',
      reason,
    })),
    serverTime: new Date().toISOString(),
  },
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  stubServer(noSignal);
  await signedIn();
});

describe('a phoned-in request the server refuses', () => {
  it('stays on the list with everything that was written down, and why', async () => {
    await refused('unknown_barangay');
    openScreens(screens, '/staff');
    // The barangay's name comes from another table, a moment after the rest of the card.
    await until(() => {
      for (const detail of [
        'Blue gate behind the chapel',
        'Medical',
        '4 people',
        'Mabini',
        'Lola Nena',
        '0917 555 0123',
      ]) {
        expect(pageText()).toContain(detail);
      }
    });
    expect(pageText()).toContain('Needs insulin');
    expect(pageText()).toContain('That barangay is no longer on the list.');
    expect(pageText()).not.toContain('unknown_barangay');
  });

  it('can be corrected and sent again, keeping the time of the call', async () => {
    await refused('unknown_barangay');
    const { router } = openScreens(screens, '/staff');
    await until(() => button('Edit and send again'));
    button('Edit and send again').click();
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    expect(field(/Landmark/).value).toBe('Blue gate behind the chapel');
    expect(field(/Anything responders/).value).toBe('Needs insulin');
    fill(field('Barangay'), '1');
    await until(() => expect(field('Barangay').value).toBe('1'));
    button('Save request').click();
    await until(() => expect(router.state.location.pathname).toBe('/staff'));

    const [op, ...others] = await db.outbox.toArray();
    expect(others).toEqual([]);
    expect(op).toMatchObject({ state: 'pending', data: { barangayId: 1, at: call.at } });
    expect((op!.data as HelpRequestInput).id).not.toBe(call.id);
  });

  it('is only thrown away after a second, separate press', async () => {
    await refused('invalid');
    openScreens(screens, '/staff');
    await until(() => button('Discard'));
    button('Discard').click();
    await until(() => button('Yes, delete it'));
    button('Yes, delete it').click(); // the second half of a double tap
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await db.outbox.count()).toBe(1);
    await until(() =>
      expect(button('Yes, delete it').getAttribute('aria-disabled')).not.toBe('true'),
    );
    button('Yes, delete it').click();
    await until(async () => expect(await db.outbox.count()).toBe(0));
  });

  it('is counted before signing out deletes it', async () => {
    await refused('invalid');
    openScreens(screens, '/staff');
    await until(() => expect(pageText()).toContain('Lola Nena'));
    button('Sign out').click();
    await until(() => expect(pageText()).toContain('1 update has not been sent yet'));
    expect(await db.outbox.count()).toBe(1);
  });

  it('is not announced as saved', async () => {
    stubServer(refuse('out_of_scope'));
    openScreens(screens, '/staff/new');
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    field(/^Rescue/).click();
    fill(field('Barangay'), '1');
    await until(() => expect(field('Barangay').value).toBe('1'));
    button('Save request').click();
    await until(() => button('Edit and send again'));
    expect(pageText()).not.toContain('Request saved.');
  });

  it('leaves the text it came from waiting', async () => {
    const calls = stubServer((path, body) =>
      path === '/sync/push' ? refuse('out_of_scope')(path, body) : { body: {} },
    );
    const { router } = openScreens(screens, {
      pathname: '/staff/new',
      state: { fromText: { id: 'text-1', phone: '+639175550123', body: 'baha na po dito' } },
    });
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    field(/^Rescue/).click();
    fill(field('Barangay'), '1');
    await until(() => expect(field('Barangay').value).toBe('1'));
    button('Save request').click();
    await until(() => expect(router.state.location.pathname).toBe('/staff'));
    expect(calls.map((c) => c.path)).not.toContain('/sms/text-1/handled');
  });
});

describe('the request list', () => {
  const rows = () => document.querySelectorAll('a[href^="/staff/requests/"]').length;

  it('puts danger to life first among the requests nobody has taken, and says so', async () => {
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
    await db.staffRequests.bulkPut([
      request({ refCode: 1, type: 'food_water', receivedAt: minutesAgo(90) }),
      request({ refCode: 2, type: 'shelter', receivedAt: minutesAgo(80) }),
      request({ refCode: 3, type: 'other', receivedAt: minutesAgo(70) }),
      request({ refCode: 4, type: 'medical', receivedAt: minutesAgo(60) }),
      request({ refCode: 5, type: 'rescue', receivedAt: minutesAgo(5) }),
      request({ refCode: 6, type: 'rescue', receivedAt: minutesAgo(20) }),
      // Someone is on these already, so they come after every new one.
      request({ refCode: 7, type: 'food_water', status: 'acknowledged' }),
      request({ refCode: 8, type: 'rescue', status: 'acknowledged' }),
    ]);
    openScreens(screens, '/staff');
    const order = () =>
      all('li a', /#/).map((row) => Number(/#(\d+)/.exec(row.textContent ?? '')![1]));
    await until(() => expect(order()).toEqual([6, 5, 4, 3, 2, 1, 8, 7]));
    expect(pageText()).toContain('New requests first, the most urgent need on top');
    button(/^Closed/).click();
    await until(() => expect(pageText()).toContain('No closed requests'));
    expect(pageText()).not.toContain('the most urgent need on top');
  });

  it('shows the first 100, the longest waiting on top, and more when asked', async () => {
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
    await db.staffRequests.bulkPut(
      Array.from({ length: 230 }, (_, i) =>
        request({ landmark: `House ${i}`, receivedAt: minutesAgo(i) }),
      ),
    );
    openScreens(screens, '/staff');
    await until(() => expect(rows()).toBe(100));
    expect(pageText()).toContain('Open (230)');
    expect(document.querySelector('a[href^="/staff/requests/"]')!.textContent).toContain(
      'House 229',
    );
    button('Show 100 more').click();
    await until(() => expect(rows()).toBe(200));
    button('Show 30 more').click();
    await until(() => expect(rows()).toBe(230));
    expect(all('button', /^Show/)).toEqual([]);
    // Another view of the list starts from its top again.
    fill(field(/^Need/), 'rescue');
    await until(() => expect(rows()).toBe(100));
  });

  it('always shows the open requests someone is on, below the ones waiting longer', async () => {
    await signedIn(RESPONDER_USER);
    const mine = request({
      status: 'en_route',
      assignedTo: RESPONDER_USER.id,
      landmark: 'My task',
    });
    const justTaken = request({ landmark: 'Taken without signal' });
    const others = Array.from({ length: 120 }, () =>
      request({ receivedAt: '2026-12-22T01:00:00Z' }),
    );
    await db.staffRequests.bulkPut([mine, justTaken, ...others]);
    await sendStaffEvent(justTaken.id, { toStatus: 'acknowledged' });
    openScreens(screens, '/staff');
    await until(() => expect(rows()).toBe(102));
    const links = [...document.querySelectorAll('a[href^="/staff/requests/"]')];
    expect(links[0]!.textContent).not.toMatch(/My task|Taken/);
    expect(links.slice(-2).map((link) => link.textContent)).toEqual([
      expect.stringContaining('Taken without signal'),
      expect.stringContaining('My task'),
    ]);
    button('Show 20 more').click();
    await until(() => expect(rows()).toBe(122));
    expect(all('button', /^Show/)).toEqual([]);
  });

  it('stays as long as it was opened after a look at one request, until someone signs in', async () => {
    const waiting = Array.from({ length: 150 }, () => request());
    await db.staffRequests.bulkPut(waiting);
    const { router } = openScreens(
      { ...screens, '/staff/requests/:id': createElement(StaffRequestDetail) },
      '/staff',
    );
    await until(() => expect(rows()).toBe(100));
    button('Show 50 more').click();
    await until(() => expect(rows()).toBe(150));
    await router.navigate(`/staff/requests/${waiting[0]!.id}`);
    await until(() => button('All requests'));
    button('All requests').click();
    await until(() => expect(rows()).toBe(150));

    await router.navigate('/staff/texts');
    await signedIn();
    await router.navigate('/staff');
    await until(() => expect(rows()).toBe(100));
  });

  it('says without signal how old the list on this phone is', async () => {
    stubServer(noSignal);
    await db.staffSession.update('me', { listFetchedAt: Date.now() - 45 * 60_000 });
    reportReachable(false);
    openScreens(screens, '/staff');
    await until(() => expect(pageText()).toContain('Showing the list saved on this phone.'));
    expect(pageText()).toContain('List updated 45 min');
  });

  it('names a barangay that was archived while its requests are open', async () => {
    reportReachable(true);
    const old = { id: 9, name: 'San Roque', psgcCode: null, centerLat: null, centerLng: null };
    stubServer((path) =>
      path === '/barangays' ? { body: [{ ...old, archived: true }] } : { status: 500 },
    );
    const help = request({ barangayId: 9 });
    await db.staffRequests.bulkPut([help, request({ barangayId: null })]);
    const { router } = openScreens(
      { ...screens, '/staff/requests/:id': createElement(StaffRequestDetail) },
      '/staff',
    );
    await until(() => expect(pageText()).toContain('3 people · San Roque'));
    expect(pageText()).toContain('3 people · Barangay unknown');
    await router.navigate(`/staff/requests/${help.id}`);
    await until(() => expect(pageText()).toContain('WhereSan Roque'));
  });

  it('does not call an archived barangay unknown without signal', async () => {
    await db.staffRequests.put(request({ barangayId: 9 }));
    openScreens(screens, '/staff');
    await until(() => expect(pageText()).toContain('3 people · Barangay no longer listed'));
  });
});

describe('a request that left the responder’s list', () => {
  const update = (helpRequestId: string) => ({
    opId: 'update-1',
    type: 'help_request.event',
    data: {
      eventId: crypto.randomUUID(),
      helpRequestId,
      kind: 'status',
      toStatus: 'en_route',
      note: null,
      at: new Date().toISOString(),
    },
    createdAt: 1,
    state: 'pending' as const,
    attempts: 0,
    nextAttemptAt: 0,
  });
  /** The server's next answer about the list; updates sent to it are refused. */
  function server(answer: { gone?: string[]; reset?: boolean; items?: StaffHelpRequest[] }) {
    reportReachable(true);
    stubServer((path, body) => {
      if (path.startsWith('/help-requests?')) {
        const now = new Date().toISOString();
        return { body: { items: [], cursor: 'later', serverTime: now, ...answer } };
      }
      if (path === '/auth/me') return { body: RESPONDER_USER };
      return path === '/sync/push' ? refuse('not_found')(path, body) : { status: 404 };
    });
  }
  const onPhone = async (id: string) => (await db.staffRequests.get(id)) !== undefined;

  beforeEach(async () => {
    await signedIn(RESPONDER_USER);
    await db.staffSession.update('me', { listCursor: 'before' });
  });

  it.each(['gone', 'reset'] as const)(
    'stays until its unsent update is answered and read (%s)',
    async (how) => {
      const help = request();
      const other = request();
      await db.staffRequests.bulkPut([help, other]);
      await db.outbox.put(update(help.id));
      server(how === 'gone' ? { gone: [help.id, other.id] } : { reset: true });
      await refreshStaffList();
      expect(await onPhone(help.id)).toBe(true);
      expect(await onPhone(other.id)).toBe(false);

      // Refused: the message can still say which request it was. The server says "gone" only once.
      server({});
      await flushOutbox();
      openScreens(screens, '/staff');
      await until(() =>
        expect(pageText()).toContain(`#${help.refCode}: An update was not accepted.`),
      );
      await refreshStaffList();
      expect(await onPhone(help.id)).toBe(true);

      button('OK, got it').click();
      await until(async () => expect(await db.outbox.count()).toBe(0));
      await refreshStaffList();
      await until(async () => expect(await onPhone(help.id)).toBe(false));
    },
  );

  it('stays for good when it came back in the meantime', async () => {
    const help = request();
    await db.staffRequests.put(help);
    await db.outbox.put({ ...update(help.id), nextAttemptAt: Date.now() + 60_000 });
    server({ gone: [help.id] });
    await refreshStaffList();
    server({ items: [help] });
    await refreshStaffList();
    await db.outbox.clear();
    server({});
    await refreshStaffList();
    expect(await onPhone(help.id)).toBe(true);
  });
});

describe('the form for a phoned-in request', () => {
  it('leaves someone alone who went on while a request from a text was saving', async () => {
    const fromText = { id: 'text-1', phone: '+639175550123', body: 'baha na po dito' };
    const calls = stubServer(() => ({ body: {} }));
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    const reply = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (!url.endsWith('/sync/push')) return reply(url, init);
      await answered;
      return new Response(JSON.stringify(accept(opsOf({ body: JSON.parse(init.body as string) }))));
    });
    const { router } = openScreens(
      { ...screens, '/staff/requests/:id': createElement('p', null, 'another request') },
      { pathname: '/staff/new', state: { fromText } },
    );
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    field(/^Rescue/).click();
    fill(field('Barangay'), '1');
    await until(() => expect(field('Barangay').value).toBe('1'));
    button('Save request').click();
    await until(async () => expect(await db.outbox.count()).toBe(1));

    await router.navigate('/staff/requests/other');
    await until(() => expect(pageText()).toContain('another request'));
    answer();
    await until(async () => expect(await db.outbox.count()).toBe(0));
    // The text it came from is still marked as dealt with.
    await until(() => expect(calls.map((call) => call.path)).toContain('/sms/text-1/handled'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(router.state.location.pathname).toBe('/staff/requests/other');
  });

  it('goes to the first thing that is missing', async () => {
    openScreens(screens, '/staff/new');
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    button('Save request').click();
    await until(() => expect(document.activeElement).toBe(field(/^Rescue/)));
    field(/^Rescue/).click();
    await until(() => expect(field(/^Rescue/).checked).toBe(true));
    button('Save request').click();
    await until(() => expect(document.activeElement).toBe(field('Barangay')));
  });
});

describe('a responder whose account the admin changed', () => {
  const emptyList = { items: [], cursor: 'c1', serverTime: '2026-12-22T01:00:00.000Z' };

  it('gets the new barangays and role without signing in again', async () => {
    await signedIn(RESPONDER_USER);
    let me = RESPONDER_USER;
    stubServer((path) =>
      path === '/auth/me'
        ? { body: me }
        : path.startsWith('/help-requests')
          ? { body: emptyList }
          : noSignal(),
    );
    openScreens(screens, '/staff');
    await until(() => expect(pageText()).toContain('Rico Responder · Poblacion'));
    await refreshStaffList(); // the one the screen started
    me = { ...RESPONDER_USER, barangayIds: [1, 2] };
    await refreshStaffList();
    await until(() => expect(pageText()).toContain('Rico Responder · Mabini, Poblacion'));
    expect((await db.staffSession.get('me'))!.user.barangayIds).toEqual([1, 2]);
  });

  it('still gets the list when only that question fails', async () => {
    await signedIn(RESPONDER_USER);
    stubServer((path) => {
      if (path === '/auth/me') return { status: 500, body: {} };
      return path.startsWith('/help-requests') ? { body: emptyList } : noSignal();
    });
    await refreshStaffList();
    const session = (await db.staffSession.get('me'))!;
    expect(session.listCursor).toBe('c1');
    expect(session.user).toEqual(RESPONDER_USER);
  });
});

describe('a phoned-in request that goes through', () => {
  it('says so once, not again after a reload', async () => {
    const calls = stubServer((path, body) =>
      path === '/sync/push' ? { body: accept((body as { ops: SentOp[] }).ops) } : noSignal(),
    );
    const { router } = openScreens(screens, '/staff/new');
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    field(/^Rescue/).click();
    fill(field('Barangay'), '1');
    await until(() => expect(field('Barangay').value).toBe('1'));
    button('Save request').click();
    await until(() => expect(pageText()).toContain('Request saved.'));
    await flushOutbox();
    expect(opsOf(calls.find((c) => c.path === '/sync/push')!)).toHaveLength(1);
    expect(all('button', 'Edit and send again')).toEqual([]);
    // What a reload would start from.
    await until(() => expect(router.state.location.state).toBeNull());
    expect(pageText()).toContain('Request saved.');
  });
});

describe('the filters of the request list', () => {
  it('stay while someone looks at a request, and are gone after any other screen', async () => {
    await db.staffRequests.bulkPut([
      request({ type: 'medical', refCode: 1042 }),
      request({ type: 'rescue', refCode: 1043 }),
    ]);
    stubServer(noSignal);
    const { router } = openScreens({ '/staff/*': createElement(StaffApp) }, '/staff');
    const need = () => document.querySelector('select')!;
    const rows = () => all('main a, li a', /#\d+/).map((row) => row.textContent!.match(/#\d+/)![0]);
    await until(() => expect(rows()).toHaveLength(2));
    fill(need(), 'medical');
    await until(() => expect(rows()).toEqual(['#1042']));

    all('li a', /#1042/)[0]!.click();
    await until(() => expect(router.state.location.pathname).toMatch(/^\/staff\/requests\//));
    await until(() => button('All requests').click());
    await until(() => expect(rows()).toEqual(['#1042']));
    expect(need().value).toBe('medical');

    // A filter forgotten since then must not hide a request.
    await router.navigate('/staff/new');
    await until(() => field('Landmark or address'));
    await router.navigate('/staff');
    await until(() => expect(rows()).toHaveLength(2));
    expect(need().value).toBe('');
  });
});
