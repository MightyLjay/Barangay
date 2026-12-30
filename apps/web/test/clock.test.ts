import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AlertList } from '../src/components/HomeAlerts';
import { noteServerTime, serverNow } from '../src/lib/clock';
import { checkConnectivity } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import { StaffRequestDetail } from '../src/staff/StaffRequestDetail';
import { StaffRequests } from '../src/staff/StaffRequests';
import { RESPONDER_USER, openScreens, pageText, request, signedIn, until } from './screen';
import { stubServer } from './server';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (time: number) => new Date(time).toISOString();

/** A server whose clock is `behind` this phone's: the phone is that much ahead. */
const serverBehind = (behind: number) =>
  stubServer(() => ({ body: { ok: true, serverTime: iso(Date.now() - behind), version: '1' } }));

describe('the clock of this phone', () => {
  it('is left alone when it is right, also when the server took a minute to wake up', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-31T08:00:00Z') });
    const askedAt = Date.now();
    vi.setSystemTime(askedAt + 55_000);
    for (const written of [askedAt - 20_000, askedAt + 1_000, askedAt + 54_000]) {
      noteServerTime(iso(written), askedAt);
      expect(serverNow()).toBe(Date.now());
    }
    noteServerTime(undefined, askedAt);
    noteServerTime('not a time', askedAt);
    expect(serverNow()).toBe(Date.now());
  });

  it('is corrected when it is wrong, until someone sets it right', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-31T08:00:00Z') });
    noteServerTime('2026-12-29T08:00:00Z', Date.now());
    expect(iso(serverNow())).toBe('2026-12-29T08:00:00.000Z');
    vi.setSystemTime(Date.parse('2026-12-29T08:05:00Z'));
    noteServerTime('2026-12-29T08:05:00Z', Date.now());
    expect(iso(serverNow())).toBe('2026-12-29T08:05:00.000Z');
  });
});

describe('a phone whose clock is wrong', () => {
  it.each([
    ['two days ahead', 2 * DAY],
    ['a day behind', -DAY],
  ])('shows a responder how long people really wait: %s', async (_name, ahead) => {
    await signedIn(RESPONDER_USER);
    const waiting = request({ receivedAt: iso(Date.now() - ahead - 28 * MINUTE) });
    await db.staffRequests.put(waiting);
    serverBehind(ahead);
    openScreens({ '/staff': createElement(StaffRequests) }, '/staff');
    await until(() => expect(pageText()).toContain(`#${waiting.refCode}`));
    await checkConnectivity();
    await until(() => expect(pageText()).toContain('Waiting 28 min'));

    openScreens(
      { '/staff/requests/:id': createElement(StaffRequestDetail) },
      `/staff/requests/${waiting.id}`,
    );
    await until(() => expect(pageText()).toContain('Received 28 minutes ago'));
  });

  it('still shows the alert of an hour ago to a family', async () => {
    const ahead = 4 * DAY; // alerts are shown for three
    await db.meta.put({
      key: 'reference',
      org: { name: 'San Rafael' },
      incident: null,
      alerts: [
        {
          id: 1,
          severity: 'warning',
          bodyEn: 'Leave the river bank now',
          bodyTl: null,
          targetBarangayIds: [],
          createdAt: iso(Date.now() - ahead - 60 * MINUTE),
        },
      ],
      fetchedAt: Date.now(),
    } as never);
    serverBehind(ahead);
    openScreens({ '/': createElement(AlertList) }, '/');
    await checkConnectivity();
    await until(() => expect(pageText()).toContain('Leave the river bank now'));
    expect(pageText()).toContain('1 hour ago');
  });
});
