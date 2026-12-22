import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import StaffAlerts from '../src/staff/alerts/StaffAlerts';
import StaffCenters from '../src/staff/centers/StaffCenters';
import StaffDashboard from '../src/staff/dashboard/StaffDashboard';
import StaffReport from '../src/staff/report/StaffReport';
import StaffTexts from '../src/staff/texts/StaffTexts';
import { all, button, openScreens, pageText, signedIn, until } from './screen';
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
    await until(() => expect(pageText()).toContain('Needs internet.'));
    signal = true;
    reportReachable(true);
    await until(() => expect(pageText()).toContain('None listed here yet.'));
    expect(pageText()).not.toContain('Needs internet.');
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

describe('the dashboard', () => {
  it('does not say there is no emergency before it knows', async () => {
    stubServer(noSignal);
    openScreens({ '/': createElement(StaffDashboard) }, '/');
    await until(() => expect(pageText()).toContain('Needs internet.'));
    expect(document.querySelector('h2')!.textContent).toBe('Dashboard');
    expect(pageText()).not.toContain('No emergency declared');
  });
});
