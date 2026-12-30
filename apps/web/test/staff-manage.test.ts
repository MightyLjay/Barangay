import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Incident } from '@barangay/shared';
import i18n from '../src/i18n';
import { db } from '../src/lib/db';
import ManageBarangays from '../src/staff/manage/ManageBarangays';
import ManageHotlines from '../src/staff/manage/ManageHotlines';
import ManageIncident from '../src/staff/manage/ManageIncident';
import ManageOrganization from '../src/staff/manage/ManageOrganization';
import ManageUsers from '../src/staff/manage/ManageUsers';
import {
  RESPONDER_USER,
  button,
  field,
  fill,
  openScreens,
  pageText,
  signedIn,
  until,
} from './screen';
import { noSignal, stubServer } from './server';

const typhoon: Incident = {
  id: 7,
  name: 'Typhoon Pepito',
  type: 'typhoon',
  status: 'active',
  windSignal: 2,
  startedAt: '2026-12-22T01:00:00.000Z',
  closedAt: null,
};

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await signedIn();
});

const rows = <T extends object>(make: (id: number) => T) => [1, 2, 3].map(make);
const lists = {
  '/hotlines': rows((id) => ({
    id,
    barangayId: null,
    label: `Hotline ${id}`,
    number: '0288911406',
    sortOrder: 0,
    archived: false,
  })),
  '/barangays': rows((id) => ({
    id,
    name: `Hotline ${id}`,
    psgcCode: null,
    centerLat: null,
    centerLng: null,
    archived: false,
  })),
  '/users': rows((id) => ({
    ...RESPONDER_USER,
    id: `00000000-0000-4000-8000-00000000001${id}`,
    name: `Hotline ${id}`,
  })),
};

describe.each([
  ['hotlines', ManageHotlines, 'Name'],
  ['barangays', ManageBarangays, 'Barangay name'],
  ['accounts', ManageUsers, 'Full name'],
])('the list of %s', (_name, Screen, firstField) => {
  beforeEach(() => {
    stubServer((path) =>
      path in lists ? { body: lists[path as keyof typeof lists] } : noSignal(),
    );
  });

  it('goes to the form at the top when Edit is pressed far down', async () => {
    openScreens({ '/': createElement(Screen) }, '/');
    await until(() => button('Edit Hotline 3'));
    button('Edit Hotline 3').click();
    await until(() => expect(document.activeElement).toBe(field(firstField)));
    expect(field(firstField).value).toBe('Hotline 3');
    // Another one while the form is open.
    button('Edit Hotline 1').click();
    await until(() => expect(field(firstField).value).toBe('Hotline 1'));
    expect(document.activeElement).toBe(field(firstField));
  });

  it('goes to the first field with a problem', async () => {
    openScreens({ '/': createElement(Screen) }, '/');
    await until(() => button('Edit Hotline 2'));
    button('Edit Hotline 2').click();
    await until(() => field(firstField));
    fill(field(firstField), '');
    button('Save').focus();
    button('Save').click();
    await until(() => expect(document.activeElement).toBe(field(firstField)));
    expect(field(firstField).getAttribute('aria-invalid')).toBe('true');
  });
});

it('a hotline number without digits is not saved', async () => {
  const calls = stubServer((path) => (path === '/hotlines' ? { body: [] } : noSignal()));
  openScreens({ '/': createElement(ManageHotlines) }, '/');
  await until(() => button('Add hotline'));
  button('Add hotline').click();
  await until(() => field('Number'));
  fill(field('Name'), 'MDRRMO');
  fill(field('Number'), '---');
  button('Save').click();
  await until(() => expect(document.activeElement).toBe(field('Number')));
  expect(calls.filter((call) => call.body)).toEqual([]);
});

it('what is wrong with a field is said until it changes, and again if it is still wrong', async () => {
  stubServer((path) => (path === '/hotlines' ? { body: [] } : noSignal()));
  openScreens({ '/': createElement(ManageHotlines) }, '/');
  await until(() => button('Add hotline'));
  button('Add hotline').click();
  await until(() => field('Number'));
  const marked = () => [field('Name'), field('Number')].map((f) => f.getAttribute('aria-invalid'));
  const says = (text: string) => pageText().split(text).length - 1;
  button('Save').click();
  await until(() => expect(marked()).toEqual(['true', 'true']));
  const [name, number] = [i18n.t('manage.required'), i18n.t('manage.hotlineNumberInvalid')];
  expect([says(name), says(number)]).toEqual([1, 1]);

  fill(field('Number'), '---');
  await until(() => expect(marked()).toEqual(['true', 'false']));
  expect([says(name), says(number)]).toEqual([1, 0]);

  button('Save').click();
  await until(() => expect(marked()).toEqual(['true', 'true']));
  expect([says(name), says(number)]).toEqual([1, 1]);
});

describe('two admins editing at once', () => {
  /** Answers a save with what the server would have after it. */
  const saves = (path: string, list: object[]) =>
    stubServer((asked, body) =>
      asked === path
        ? { body: list }
        : asked.startsWith(`${path}/`)
          ? { body: { ...list[0], ...(body as object) } }
          : noSignal(),
    );
  const sent = (calls: { path: string; body: unknown }[], path: string) =>
    calls.filter((call) => call.path.startsWith(`${path}/`)).map((call) => call.body);

  it('a new name for the emergency leaves the wind signal alone', async () => {
    const calls = saves('/incidents', [typhoon]);
    openScreens({ '/': createElement(ManageIncident) }, '/');
    await until(() => field('Name'));
    fill(field('Name'), 'Typhoon Pepito (Man-yi)');
    button('Save').click();
    await until(() => expect(pageText()).toContain('Saved.'));
    expect(sent(calls, '/incidents')).toEqual([{ name: 'Typhoon Pepito (Man-yi)' }]);

    // The next change counts from what was saved, not from when the page was opened.
    fill(field('PAGASA wind signal'), '3');
    button('Save').click();
    await until(() => expect(sent(calls, '/incidents')).toHaveLength(2));
    expect(sent(calls, '/incidents')[1]).toEqual({ windSignal: 3 });
  });

  it('the emergency is shown as another admin left it, not as it was when the form opened', async () => {
    let server = typhoon;
    const calls = stubServer((path, body) => {
      if (path === '/incidents') return { body: [server] };
      if (path !== `/incidents/${typhoon.id}`) return noSignal();
      server = { ...server, ...(body as object) };
      return { body: server };
    });
    openScreens({ '/': createElement(ManageIncident) }, '/');
    const signal = () => field('PAGASA wind signal').value;
    await until(() => expect(signal()).toBe('2'));

    server = { ...server, windSignal: 4 };
    button('Save').click();
    await until(() => expect(signal()).toBe('4'));
    expect(pageText()).toContain('Someone else changed this emergency.');
    expect(sent(calls, '/incidents')).toEqual([]);

    // Seen, so the next save says nothing about it, and leaves the 4 alone.
    fill(field('Name'), 'Typhoon Pepito (Man-yi)');
    button('Save').click();
    await until(() => expect(sent(calls, '/incidents')).toHaveLength(1));
    expect(sent(calls, '/incidents')).toEqual([{ name: 'Typhoon Pepito (Man-yi)' }]);
    await until(() => expect(pageText()).not.toContain('Someone else changed this emergency.'));

    // Changed together with this person's own change: theirs shows as soon as it is known.
    server = { ...server, windSignal: 5 };
    fill(field('Name'), 'Typhoon Pepito');
    button('Save').click();
    await until(() => expect(signal()).toBe('5'));
    expect(field('Name').value).toBe('Typhoon Pepito');
    expect(pageText()).toContain('Someone else changed this emergency.');
  });

  it('a change to the organization fills in around what someone is typing', async () => {
    const org = { slug: 'demo', name: 'Demo', smsNumber: '+639170000000', privacyContact: 'Hall' };
    const copy = { key: 'reference' as const, incident: null, fetchedAt: 1 };
    await db.meta.put({ ...copy, org });
    let server = org;
    const calls = stubServer((path, body) => {
      if (path !== '/organization') return noSignal();
      server = { ...server, ...(body as object) };
      return { body: server };
    });
    openScreens({ '/': createElement(ManageOrganization) }, '/');
    await until(() => expect(field(/^Name/).value).toBe('Demo'));
    fill(field(/^Data Protection/), 'Room 2');
    server = { ...org, smsNumber: '+639170000009' };
    await db.meta.put({ ...copy, org: server });
    await until(() => expect(field(/SMS number/).value).toBe('0917 000 0009'));
    expect(field(/^Data Protection/).value).toBe('Room 2');

    button('Save').click();
    await until(() => expect(pageText()).toContain('Saved.'));
    expect(calls.filter((call) => call.body).map((call) => call.body)).toEqual([
      { privacyContact: 'Room 2' },
    ]);
    // Shown from the server's answer, also when the next download is late.
    await until(() => expect(field(/^Data Protection/).value).toBe('Room 2'));
    expect((await db.meta.get('reference'))!.org.privacyContact).toBe('Room 2');
  });

  it('saving the organization unchanged looks up how it is now', async () => {
    const org = { slug: 'demo', name: 'Demo', smsNumber: null, privacyContact: null };
    await db.meta.put({ key: 'reference', org, incident: null, fetchedAt: Date.now() });
    const calls = stubServer(noSignal);
    openScreens({ '/': createElement(ManageOrganization) }, '/');
    await until(() => expect(field(/^Name/).value).toBe('Demo'));
    button('Save').click();
    await until(() => expect(calls.map((call) => call.path)).toContain('/bootstrap'));
  });

  it.each([
    ['/hotlines', ManageHotlines, 'Name', { label: 'New name' }],
    ['/barangays', ManageBarangays, 'Barangay name', { name: 'New name' }],
    ['/users', ManageUsers, 'Full name', { name: 'New name' }],
  ] as const)('only the changed field of %s is saved', async (path, Screen, name, change) => {
    const calls = saves(path, lists[path]);
    openScreens({ '/': createElement(Screen) }, '/');
    await until(() => button('Edit Hotline 1'));
    button('Edit Hotline 1').click();
    await until(() => field(name));
    fill(field(name), 'New name');
    button('Save').click();
    await until(() => expect(pageText()).toContain('Saved.'));
    expect(sent(calls, path)).toEqual([change]);
  });

  it('only the changed field of the organization is saved', async () => {
    await db.meta.put({
      key: 'reference',
      org: { slug: 'demo', name: 'Demo', smsNumber: '+639170000000', privacyContact: 'Hall' },
      incident: null,
      fetchedAt: 1,
    } as never);
    const calls = stubServer((path) => (path === '/organization' ? { body: {} } : noSignal()));
    openScreens({ '/': createElement(ManageOrganization) }, '/');
    await until(() => expect(field(/^Name/).value).toBe('Demo'));
    fill(field(/^Data Protection/), 'Room 2');
    button('Save').click();
    await until(() => expect(calls.some((call) => call.path === '/organization')).toBe(true));
    expect(calls.find((call) => call.path === '/organization')!.body).toEqual({
      privacyContact: 'Room 2',
    });
  });
});

describe('the current emergency', () => {
  it('shows the one someone else declared a moment ago', async () => {
    let declared = false;
    stubServer((path, body) => {
      if (path !== '/incidents') return noSignal();
      if (!body) return { body: declared ? [typhoon] : [] };
      declared = true;
      return { status: 409, body: { error: 'incident_active' } };
    });
    openScreens({ '/': createElement(ManageIncident) }, '/');
    await until(() => button('Declare emergency'));
    fill(field('Name'), 'Bagyong Pepito');
    button('Declare emergency').click();
    await until(() => button('Close this emergency'));
    expect(field('Name').value).toBe('Typhoon Pepito');
    expect(pageText()).toContain('Someone else just declared an emergency.');
  });

  it('is not closed by a double tap', async () => {
    const calls = stubServer((path) =>
      path === '/incidents'
        ? { body: [typhoon] }
        : path === '/incidents/7/close'
          ? { body: { ...typhoon, status: 'closed', closedAt: '2026-12-22T09:00:00.000Z' } }
          : noSignal(),
    );
    const closed = () => calls.filter((call) => call.path.endsWith('/close')).length;
    openScreens({ '/': createElement(ManageIncident) }, '/');
    await until(() => button('Close this emergency'));
    button('Close this emergency').click();
    await until(() => button('Yes, close it'));
    button('Yes, close it').click();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(closed()).toBe(0);
    await until(() =>
      expect(button('Yes, close it').getAttribute('aria-disabled')).not.toBe('true'),
    );
    button('Yes, close it').click();
    await until(() => expect(pageText()).toContain('Emergency closed.'));
    expect(closed()).toBe(1);
  });
});
