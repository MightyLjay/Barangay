import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Facility } from '@barangay/shared';
import StaffCenterEdit from '../src/staff/centers/StaffCenterEdit';
import StaffCenters from '../src/staff/centers/StaffCenters';
import { button, field, fill, openScreens, pageText, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

const gym: Facility = {
  id: 5,
  barangayId: 1,
  kind: 'evacuation_center',
  name: 'Barangay Gym',
  landmark: null,
  lat: null,
  lng: null,
  capacity: 200,
  headcount: 30,
  status: 'open',
  scheduleText: null,
  availableItemsText: null,
  supplies: [],
  contactPhone: null,
  version: 3,
  archived: false,
  updatedAt: '2026-12-22T01:00:00.000Z',
};

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await signedIn();
});

describe('editing a center', () => {
  it('goes to the first field with a problem', async () => {
    stubServer((path) => (path === '/facilities' ? { body: [gym] } : noSignal()));
    openScreens({ '/staff/centers/:id': createElement(StaffCenterEdit) }, '/staff/centers/5');
    await until(() => field('Capacity'));
    fill(field('Capacity'), '-1');
    fill(field('People there now'), '-1');
    button('Save').click();
    await until(() => expect(document.activeElement).toBe(field('Capacity')));
  });
});

describe('counting people in and out', () => {
  it('shows the server’s number again when a count got no answer', async () => {
    let headcount = 30;
    stubServer((path) => {
      if (path === '/facilities') return { body: [{ ...gym, headcount }] };
      if (path === '/facilities/5/headcount') headcount = 42; // counted, but the answer is lost
      return noSignal();
    });
    openScreens({ '/': createElement(StaffCenters) }, '/');
    await until(() => expect(pageText()).toContain('30 of 200 people'));
    fill(field('How many'), '12');
    button('Arrived').click();
    await until(() => expect(pageText()).toContain('42 of 200 people'));
    expect(pageText()).toContain('The number may already have changed');
  });
});
