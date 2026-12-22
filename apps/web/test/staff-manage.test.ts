import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Incident } from '@barangay/shared';
import ManageBarangays from '../src/staff/manage/ManageBarangays';
import ManageHotlines from '../src/staff/manage/ManageHotlines';
import ManageIncident from '../src/staff/manage/ManageIncident';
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

describe('the current emergency', () => {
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
