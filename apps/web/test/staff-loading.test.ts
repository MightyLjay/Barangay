import type { DashboardSummary } from '@barangay/shared';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import StaffAlerts from '../src/staff/alerts/StaffAlerts';
import StaffCenters from '../src/staff/centers/StaffCenters';
import StaffDashboard from '../src/staff/dashboard/StaffDashboard';
import StaffReport from '../src/staff/report/StaffReport';
import ManageAudit from '../src/staff/manage/ManageAudit';
import ManageBarangays from '../src/staff/manage/ManageBarangays';
import ManageHotlines from '../src/staff/manage/ManageHotlines';
import ManageIncident from '../src/staff/manage/ManageIncident';
import ManageOrganization from '../src/staff/manage/ManageOrganization';
import ManageTexts from '../src/staff/manage/ManageTexts';
import ManageUsers from '../src/staff/manage/ManageUsers';
import { StaffRequestDetail } from '../src/staff/StaffRequestDetail';
import StaffTexts from '../src/staff/texts/StaffTexts';
import { all, button, openScreens, pageText, request, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  reportReachable(true);
  await signedIn();
});

const centers = { '/': createElement(StaffCenters) };

describe('a staff screen that could not load', () => {
  it('loads by itself when the signal is back', async () => {
    let signal = false;
    stubServer((path) => (signal && path === '/facilities' ? { body: [] } : noSignal()));
    openScreens(centers, '/');
    await until(() => expect(pageText()).toContain('The server is not answering yet.'));
    signal = true;
    reportReachable(true);
    await until(() => expect(pageText()).toContain('None listed here yet.'));
    expect(pageText()).not.toContain('The server is not answering yet.');
  });

  it('says "internet" only when it is the phone that has none', async () => {
    const phone = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    stubServer(noSignal);
    openScreens(centers, '/');
    await until(() => expect(pageText()).toContain('Needs internet.'));
    expect(pageText()).not.toContain('The server is not answering');
    phone.mockRestore();
  });

  it('can be tried again after a server error', async () => {
    let broken = true;
    stubServer((path) =>
      path === '/facilities' ? (broken ? { status: 500 } : { body: [] }) : noSignal(),
    );
    openScreens(centers, '/');
    await until(() => button('Try again'));
    expect(pageText()).toContain('Could not load this.');
    broken = false;
    button('Try again').click();
    await until(() => expect(pageText()).toContain('None listed here yet.'));
    expect(all('button', 'Try again')).toEqual([]);
  });

  it.each([
    ['dashboard', StaffDashboard],
    ['report', StaffReport],
    ['centers', StaffCenters],
    ['alerts', StaffAlerts],
    ['texts', StaffTexts],
  ])('leads to the sign-in page when the session ended: %s', async (_name, Screen) => {
    stubServer(() => ({ status: 401, body: { error: 'unauthorized' } }));
    openScreens({ '/': createElement(Screen) }, '/');
    await until(() => expect(button('Sign in again').getAttribute('href')).toBe('/staff/login'));
    expect((await db.staffSession.get('me'))!.expired).toBe(true);
  });
});

// The free server sleeps, and takes up to a minute to wake: an empty screen would say "there are none".
describe('while the server has not answered yet', () => {
  it.each([
    ['centers', StaffCenters],
    ['texts to read', StaffTexts],
    ['sent alerts', StaffAlerts],
    ['dashboard', StaffDashboard],
    ['report', StaffReport],
    ['hotlines', ManageHotlines],
    ['accounts', ManageUsers],
    ['barangays', ManageBarangays],
    ['emergencies', ManageIncident],
    ['activity log', ManageAudit],
    ['all texts', ManageTexts],
    ['organization', ManageOrganization],
  ])('says it is loading: %s', async (_name, Screen) => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    openScreens({ '/': createElement(Screen) }, '/');
    await until(() => expect(all('[role=status]', 'Loading…')).toHaveLength(1));
  });

  it('a request says so about its texts and its history, and when that fails', async () => {
    const help = request();
    await db.staffRequests.put(help);
    const answers: ((reply: Response) => void)[] = [];
    vi.stubGlobal('fetch', (url: string) =>
      url.includes(help.id)
        ? new Promise<Response>((resolve) => void answers.push(resolve))
        : Promise.resolve(new Response('{}')),
    );
    openScreens({ '/:id': createElement(StaffRequestDetail) }, `/${help.id}`);
    await until(() => expect(all('[role=status]', 'Loading…')).toHaveLength(2));
    expect(pageText()).not.toContain('History is shown when you are online.');

    await until(() => expect(answers).toHaveLength(2));
    for (const reply of answers) reply(new Response('{}', { status: 500 }));
    await until(() => expect(all('p', 'Could not load this.')).toHaveLength(2));
    expect(pageText()).not.toContain('Loading…');
  });

  it('a request that is not on this phone yet is loading, not missing', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    openScreens({ '/:id': createElement(StaffRequestDetail) }, `/${request().id}`);
    await until(() => expect(all('[role=status]', 'Loading…')).toHaveLength(1));
    expect(pageText()).not.toContain('not on this phone');
  });

  it('a request says it is loading again after "Try again"', async () => {
    let asked = 0;
    stubServer((path) => {
      if (!path.startsWith('/help-requests/')) return {};
      asked += 1;
      return asked === 1 ? { status: 500 } : new Promise(() => {});
    });
    openScreens({ '/:id': createElement(StaffRequestDetail) }, `/${request().id}`);
    await until(() => button('Try again').click());
    await until(() => expect(all('[role=status]', 'Loading…')).toHaveLength(1));
    expect(pageText()).not.toContain('Could not load this.');
  });
});

describe('the dashboard', () => {
  it('does not say there is no emergency before it knows', async () => {
    stubServer(noSignal);
    openScreens({ '/': createElement(StaffDashboard) }, '/');
    await until(() => expect(pageText()).toContain('The server is not answering yet.'));
    expect(document.querySelector('h2')!.textContent).toBe('Dashboard');
    expect(pageText()).not.toContain('No emergency declared');
  });

  it('says once that there is no emergency, and then what the numbers cover', async () => {
    const summary: Omit<DashboardSummary, 'report'> = {
      incident: null,
      from: '2026-12-24T00:00:00.000Z',
      helpRequests: {
        total: 0,
        byStatus: { new: 0, acknowledged: 0, en_route: 0, resolved: 0, cancelled: 0 },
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
      generatedAt: '2026-12-31T00:00:00.000Z',
    };
    stubServer((path) => (path === '/dashboard/summary' ? { body: summary } : { body: [] }));
    openScreens({ '/': createElement(StaffDashboard) }, '/');
    await until(() =>
      expect(pageText()).toContain('The last 7 days, and every request still open ·'),
    );
    expect(pageText().match(/No emergency declared/g)).toHaveLength(1);
  });
});
