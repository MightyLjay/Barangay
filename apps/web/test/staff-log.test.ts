import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '@barangay/shared';
import staffEn from '../src/i18n/staff.en.json';
import { db } from '../src/lib/db';
import ManageAudit from '../src/staff/manage/ManageAudit';
import { ADMIN_USER, all, openScreens, pageText, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

const center = {
  id: 4,
  barangayId: 1,
  kind: 'evacuation_center' as const,
  name: 'Covered Court',
  landmark: null,
  lat: null,
  lng: null,
  capacity: 200,
  headcount: 0,
  status: 'open' as const,
  scheduleText: null,
  availableItemsText: null,
  supplies: [],
  contactPhone: null,
  version: 1,
  archived: false,
  updatedAt: '2026-12-30T01:00:00.000Z',
};

let id = 100;
const entry = (changes: Partial<AuditLogEntry>): AuditLogEntry => ({
  id: (id -= 1),
  actorUserId: ADMIN_USER.id,
  actorName: 'Ana Reyes',
  action: 'auth.login',
  entityType: 'user',
  entityId: ADMIN_USER.id,
  before: null,
  after: null,
  ip: null,
  createdAt: '2026-12-31T01:05:00.000Z',
  ...changes,
});

async function openLog(entries: AuditLogEntry[]) {
  stubServer((path) => (path.startsWith('/audit-logs') ? { body: entries } : noSignal()));
  openScreens({ '/': createElement(ManageAudit) }, '/');
  await until(() => expect(all('main li, ol > li', /./).length).toBeGreaterThan(0));
}

beforeEach(async () => {
  await signedIn();
  await db.barangays.bulkPut([
    { id: 1, name: 'Poblacion', psgcCode: null, centerLat: null, centerLng: null, archived: false },
    { id: 2, name: 'Mabini', psgcCode: null, centerLat: null, centerLng: null, archived: false },
  ]);
  await db.facilities.put(center);
});

describe('the activity log', () => {
  it('says what changed in words, before and after, and nothing that stayed the same', async () => {
    await openLog([
      entry({
        action: 'facility.update',
        entityType: 'facility',
        entityId: '4',
        before: center,
        after: { ...center, capacity: 1250, barangayId: 2, status: 'full', version: 2 },
      }),
    ]);
    const changed = all('ol > li ul li', /./).map((li) => li.textContent);
    expect(pageText()).toContain('Changed a center or relief point: Covered Court');
    expect(changed).toEqual([
      'Barangay: Poblacion  Mabini',
      'Capacity: 200  1,250',
      'Status: Open  Full',
    ]);
  });

  it('names the center of a headcount, which the record knows only by number', async () => {
    await openLog([
      entry({
        action: 'facility.headcount',
        entityType: 'facility',
        entityId: '4',
        before: { headcount: 10 },
        after: { headcount: 14, delta: 4 },
      }),
    ]);
    await until(() => expect(pageText()).toContain('Counted people: Covered Court'));
    expect(pageText()).toContain('People there now: 10 14');
  });

  it('says that a password was changed, and puts each day under its date', async () => {
    const account = { ...ADMIN_USER, name: 'Ben Cruz' };
    await openLog([
      entry({
        action: 'user.update',
        before: account,
        after: { ...account, isActive: false, passwordChanged: true },
      }),
      // 11:30 PM of the 30th in the Philippines, already the 31st nowhere near here.
      entry({ createdAt: '2026-12-30T15:30:00.000Z' }),
    ]);
    expect(pageText()).toContain('Changed an account: Ben Cruz');
    expect(pageText()).toContain('Can sign in: Yes No');
    expect(pageText()).toContain('Password: changed');
    expect(all('h3', /./).map((h) => h.textContent)).toEqual([
      'Thursday, December 31, 2026',
      'Wednesday, December 30, 2026',
    ]);
  });

  it('shows the name of an action it does not know, with its record', async () => {
    await openLog([entry({ action: 'drill.start', entityType: 'drill', after: { size: 3 } })]);
    expect(pageText()).toContain('drill.start');
    expect(pageText()).toContain('"size": 3');
  });

  it('names a barangay and a center that were archived since', async () => {
    const archived = { psgcCode: null, centerLat: null, centerLng: null, archived: true };
    const account = { ...ADMIN_USER, name: 'Ben Cruz' };
    const entries = [
      entry({
        action: 'user.update',
        before: { ...account, barangayIds: [9] },
        after: { ...account, barangayIds: [1] },
      }),
      entry({
        action: 'facility.headcount',
        entityType: 'facility',
        entityId: '8',
        before: { headcount: 1 },
        after: { headcount: 2, delta: 1 },
      }),
    ];
    stubServer((path) => {
      if (path.startsWith('/audit-logs')) return { body: entries };
      if (path === '/barangays') return { body: [{ id: 9, name: 'Old Town', ...archived }] };
      if (path === '/facilities') {
        return { body: [{ ...center, id: 8, name: 'Old Gym', archived: true }] };
      }
      return noSignal();
    });
    openScreens({ '/': createElement(ManageAudit) }, '/');
    await until(() => expect(pageText()).toContain('Counted people: Old Gym'));
    await until(() => expect(pageText()).toContain('Old Town'));
  });

  it('keeps the number of a resident who removed their information', async () => {
    await openLog([
      entry({
        action: 'resident.erase',
        entityType: 'resident',
        entityId: 'resident-77',
        actorUserId: null,
        actorName: null,
      }),
      entry({}),
    ]);
    expect(pageText()).toContain('"id": "resident-77"');
    expect(all('details', /./)).toHaveLength(1); // none for a plain sign-in
  });

  it('has words for everything the server records', () => {
    const server = join(__dirname, '../../api/src');
    const files = readdirSync(server, { recursive: true, encoding: 'utf8' });
    const recorded = files
      .filter((file) => file.endsWith('.ts'))
      .flatMap((file) => [
        ...readFileSync(join(server, file), 'utf8').matchAll(/action: '([\w.]+)'/g),
      ])
      .map((match) => match[1]!);
    const words = staffEn.manage.auditDid as Record<string, Record<string, string>>;
    const missing = recorded.filter((action) => {
      const [what, did] = action.split('.');
      return !words[what!]?.[did!];
    });
    expect(recorded.length).toBeGreaterThan(20);
    expect(missing).toEqual([]);
  });
});
