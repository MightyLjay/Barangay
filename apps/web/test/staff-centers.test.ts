import { createElement, useLayoutEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPLY_ITEMS, type Facility } from '@barangay/shared';
import StaffCenterEdit from '../src/staff/centers/StaffCenterEdit';
import StaffCenters from '../src/staff/centers/StaffCenters';
import { useStillHere } from '../src/staff/ui';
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

  it('that is gone is not taken for adding a new one', async () => {
    stubServer((path) => (path === '/facilities' ? { body: [gym] } : noSignal()));
    openScreens({ '/staff/centers/:id': createElement(StaffCenterEdit) }, '/staff/centers/99');
    await until(() => expect(pageText()).toContain('This center no longer exists.'));
    expect(pageText()).not.toContain('Add a center');
  });
});

it('a slow save does not pull someone back who already went on', async () => {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  stubServer((path) => (path === '/facilities' ? { body: [gym] } : { body: gym }));
  const reply = globalThis.fetch;
  let saved = false;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/facilities/5')) {
      await answered;
      saved = true;
    }
    return reply(url, init);
  });
  const { router } = openScreens(
    {
      '/staff/centers/:id': createElement(StaffCenterEdit),
      '/staff/centers': createElement('p', null, 'the centers'),
      '/staff': createElement('p', null, 'the requests'),
    },
    '/staff/centers/5',
  );
  await until(() => field('Capacity'));
  button('Save').click();
  await until(() => expect(button('Save').disabled).toBe(true));
  await router.navigate('/staff');
  await until(() => expect(pageText()).toContain('the requests'));
  answer();
  await until(() => expect(saved).toBe(true));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(router.state.location.pathname).toBe('/staff');
});

it('a screen counts as closed the moment the next one is there', async () => {
  let stillHere = () => false;
  const seen: boolean[] = [];
  function Leaving() {
    stillHere = useStillHere();
    return createElement('p', null, 'leaving');
  }
  function Next() {
    useLayoutEffect(() => void seen.push(stillHere()), []);
    return createElement('p', null, 'next');
  }
  const { router } = openScreens(
    { '/leaving': createElement(Leaving), '/next': createElement(Next) },
    '/leaving',
  );
  await until(() => expect(stillHere()).toBe(true));
  await router.navigate('/next');
  await until(() => expect(pageText()).toContain('next'));
  expect(seen).toEqual([false]);
});

describe('two people editing one center', () => {
  it('keeps both supplies when each changed a different one', async () => {
    const theirs: Facility = {
      ...gym,
      version: 4,
      headcount: 31,
      supplies: [{ item: SUPPLY_ITEMS[0], level: 'out' }],
    };
    const calls = stubServer((path, body) => {
      if (path === '/facilities') return { body: [gym] };
      if (path !== '/facilities/5') return noSignal();
      return (body as { version: number }).version === 3
        ? { status: 409, body: { error: 'version_conflict', current: theirs } }
        : { body: theirs };
    });
    openScreens({ '/staff/centers/:id': createElement(StaffCenterEdit) }, '/staff/centers/5');
    await until(() => field('Capacity'));
    const supply = (i: number) =>
      document.getElementById(`supply-${SUPPLY_ITEMS[i]}`) as HTMLSelectElement;
    fill(supply(1), 'low');
    button('Save').click();
    await until(() => expect(pageText()).toContain('Someone else changed this center'));
    expect(supply(0).value).toBe('out');
    expect(supply(1).value).toBe('low');
    expect(field('People there now').value).toBe('31');
    button('Save').click();
    await until(() => expect(calls.filter((c) => c.path === '/facilities/5')).toHaveLength(2));
    expect(calls.findLast((c) => c.path === '/facilities/5')!.body).toMatchObject({
      version: 4,
      supplies: [
        { item: SUPPLY_ITEMS[0], level: 'out' },
        { item: SUPPLY_ITEMS[1], level: 'low' },
      ],
    });
  });
});

describe('numbers of people', () => {
  it('that the browser cannot read are not saved as empty', async () => {
    const calls = stubServer((path) => (path === '/facilities' ? { body: [gym] } : noSignal()));
    openScreens({ '/staff/centers/:id': createElement(StaffCenterEdit) }, '/staff/centers/5');
    await until(() => field('People there now'));
    // What a browser reports for "120-" in a number box.
    fill(field('People there now'), '');
    Object.defineProperty(field('People there now'), 'validity', { value: { badInput: true } });
    button('Save').click();
    await until(() => expect(pageText()).toContain('Enter a whole number, 0 or more.'));
    expect(calls.some((c) => c.path === '/facilities/5')).toBe(false);
  });

  it('that are far too high say what the limit is', async () => {
    stubServer((path) => (path === '/facilities' ? { body: [gym] } : noSignal()));
    openScreens({ '/staff/centers/:id': createElement(StaffCenterEdit) }, '/staff/centers/5');
    await until(() => field('Capacity'));
    fill(field('Capacity'), '1000000');
    button('Save').click();
    await until(() => expect(pageText()).toContain('The most is 100,000.'));
  });

  it('counted at the door are taken as typed, or not at all', async () => {
    const calls = stubServer((path) =>
      path === '/facilities'
        ? { body: [gym] }
        : path === '/facilities/5/headcount'
          ? { body: gym }
          : noSignal(),
    );
    openScreens({ '/': createElement(StaffCenters) }, '/');
    await until(() => field('How many'));
    fill(field('How many'), '1.9');
    await until(() => expect(button('Arrived').disabled).toBe(true));
    fill(field('How many'), '1e3');
    await until(() => expect(button('Arrived').disabled).toBe(false));
    button('Arrived').click();
    await until(() =>
      expect(calls.find((c) => c.path === '/facilities/5/headcount')?.body).toEqual({
        delta: 1000,
      }),
    );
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
