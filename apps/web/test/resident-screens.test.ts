import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Facility } from '@barangay/shared';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import { createHelpRequest, pullUpdates, type HelpForm } from '../src/lib/help';
import { flushOutbox } from '../src/lib/outbox';
import { saveProfile } from '../src/lib/resident';
import { HelpStatus } from '../src/pages/HelpStatus';
import { MyInfo } from '../src/pages/MyInfo';
import { Safe } from '../src/pages/Safe';
import { Setup } from '../src/pages/Setup';
import { button, field, fill, openScreens, pageText, signedIn, until } from './screen';
import { phoneServer } from './server';

const FORM: HelpForm = {
  type: 'rescue',
  peopleCount: 5,
  barangayId: 1,
  landmark: null,
  lat: null,
  lng: null,
  accuracyM: null,
  notes: null,
  reporterName: null,
  reporterPhone: null,
};

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  reportReachable(true);
});

describe('My information', () => {
  const home = createElement('p', null, 'Home');

  it('says it is removed, also when a request for help was made meanwhile', async () => {
    const server = phoneServer();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    let id = '';
    server.connect(async (path, handle) => {
      const answer = handle();
      // Made in another tab while the server answers.
      if (path === '/residents/me') id = await createHelpRequest(FORM);
      return answer;
    });
    const { router } = openScreens({ '/me': createElement(MyInfo), '/': home }, '/me');
    await until(() => button('Remove my information').click());
    await until(() => button('Yes, remove everything').click());
    await until(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.state).toEqual({ removed: true });
    expect(await db.helpRequests.toCollection().primaryKeys()).toEqual([id]);
  });

  it('stays, and says so, when it could not be removed', async () => {
    const server = phoneServer();
    server.connect();
    await createHelpRequest(FORM);
    await flushOutbox();
    server.connect(async (path, handle) =>
      path === '/residents/me' ? { status: 500, body: { error: 'internal_error' } } : handle(),
    );
    const { router } = openScreens({ '/me': createElement(MyInfo), '/': home }, '/me');
    await until(() => button('Remove my information').click());
    await until(() => button('Yes, remove everything').click());
    await until(() => expect(pageText()).toContain('Could not remove your information.'));
    expect(router.state.location.pathname).toBe('/me');
    expect(await db.helpRequests.count()).toBe(1);
  });
});

describe('the screen of a request for help', () => {
  it('offers to ask for help when the request is not on this phone', async () => {
    const { router } = openScreens(
      { '/help/:id': createElement(HelpStatus), '/help': createElement('p', null, 'the form') },
      `/help/${crypto.randomUUID()}`,
    );
    await until(() => expect(pageText()).toContain('This request is not on this phone.'));
    button('Request help').click();
    await until(() => expect(router.state.location.pathname).toBe('/help'));
  });

  it('says so when a cancellation cannot be saved, and works once there is room', async () => {
    const server = phoneServer();
    server.connect();
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    openScreens({ '/help/:id': createElement(HelpStatus) }, `/help/${id}`);
    const cancel = async () => {
      await until(() => button('We no longer need help').click());
      await until(() => button('Yes, cancel the request').click());
    };
    const full = vi
      .spyOn(db.outbox, 'put')
      .mockRejectedValue(new DOMException('Full', 'QuotaExceededError'));
    await cancel();
    await until(() => {
      const alert = document.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('Not saved or sent');
    });
    expect(server.requests.get(id)).toMatchObject({ status: 'new' });
    expect(await db.helpRequests.get(id)).toMatchObject({ cancelRequested: false });
    // They keep the request after all: nothing is wrong any more.
    await until(() => button('We no longer need help').click());
    await until(() => button('No, keep it').click());
    await until(() => button('We no longer need help'));
    expect(document.querySelector('[role="alert"]')).toBeNull();

    full.mockRestore();
    await cancel();
    await until(() => expect(server.requests.get(id)).toMatchObject({ status: 'cancelled' }));
    await until(() => expect(document.querySelector('[role="alert"]')).toBeNull());
  });

  it('says since when responders are on the way, once the server tells it', async () => {
    const server = phoneServer();
    server.connect();
    const id = await createHelpRequest(FORM);
    await flushOutbox();
    const answer = async (times: { enRouteAt?: string }) => {
      server.connect(async (path, handle) => {
        const updatedAt = new Date(Date.now() + 60_000).toISOString();
        const seen = { acknowledgedAt: '2026-12-31T01:40:00.000Z', resolvedAt: null };
        const news = { id, refCode: 1042, type: 'rescue', status: 'en_route', updatedAt };
        const helpRequests = [{ ...news, ...seen, ...times }];
        const time = new Date().toISOString();
        return path.startsWith('/sync/pull')
          ? { body: { helpRequests, cursor: time, serverTime: time } }
          : handle();
      });
      await pullUpdates();
    };
    const step = (name: string) =>
      [...document.querySelectorAll('ol li')]
        .find((li) => li.textContent!.startsWith(name))!
        .textContent!.replace(/\s+/g, ' ');

    // A server from before it said so.
    await answer({});
    openScreens({ '/help/:id': createElement(HelpStatus) }, `/help/${id}`);
    await until(() => expect(step('Seen')).toContain('9:40 AM'));
    expect(step('On the way')).not.toMatch(/\d/);

    await answer({ enRouteAt: '2026-12-31T01:47:00.000Z' });
    await until(() => expect(step('On the way')).toContain('9:47 AM'));
  });
});

describe('saying who you are, after asking for help', () => {
  const toTheForm = async () => {
    openScreens({ '/setup': createElement(Setup) }, '/setup?next=/safe');
    await until(() => field('I have read this and I agree').click());
    await until(() => button('Continue').click());
    await until(() => field('Your name'));
    return ['Your name', 'Barangay', /^Mobile number/].map((name) => field(name).value);
  };

  it('has what was typed then, from the newest request, and it can be changed', async () => {
    phoneServer().connect();
    await signedIn();
    await createHelpRequest({ ...FORM, reporterName: 'Lola Ising' });
    await new Promise((resolve) => setTimeout(resolve, 5)); // a later moment
    const nena = { barangayId: 2, reporterName: 'Nena Cruz', reporterPhone: '+639171234567' };
    const id = await createHelpRequest({ ...FORM, ...nena });
    openScreens({ '/help/:id': createElement(HelpStatus) }, `/help/${id}`);
    await until(() => expect(pageText()).toContain('Nena Cruz · 0917 123 4567'));
    expect(await toTheForm()).toEqual(['Nena Cruz', '2', '0917 123 4567']);

    fill(field('Your name'), 'Maria');
    await until(() => expect(field('Your name').value).toBe('Maria'));
    button('Continue').click();
    await until(async () =>
      expect(await db.profile.get('me')).toMatchObject({ displayName: 'Maria', barangayId: 2 }),
    );
  });

  it('is empty for someone who has not asked for anything', async () => {
    await signedIn();
    expect(await toTheForm()).toEqual(['', '', '']);
  });
});

describe('I’m safe, at an evacuation center', () => {
  const gym: Facility = {
    id: 7,
    kind: 'evacuation_center',
    name: 'Mabini Gym',
    barangayId: 1,
    landmark: null,
    lat: null,
    lng: null,
    capacity: null,
    headcount: null,
    status: 'open',
    scheduleText: null,
    availableItemsText: null,
    supplies: [],
    contactPhone: null,
    version: 1,
    updatedAt: '2026-11-01T00:00:00.000Z',
    archived: false,
  };
  const sent = async () =>
    (await db.checkIns.toArray()).map((c) => [c.status, c.facilityId, c.personName]);

  async function atCenter(facilities: Facility[]) {
    phoneServer().connect();
    await db.facilities.bulkPut(facilities);
    await saveProfile({
      displayName: 'Maria',
      barangayId: 1,
      phone: null,
      smsAlerts: false,
      household: [],
      language: 'en',
    });
    openScreens({ '/safe': createElement(Safe) }, '/safe');
    await until(() => field('At an evacuation center').click());
  }

  it('takes you to the list when no center is chosen, until one is', async () => {
    await atCenter([gym]);
    const list = await vi.waitFor(() => field(/^Which evacuation center/));
    button('Send: we are safe').click();
    await until(() => expect(list.getAttribute('aria-invalid')).toBe('true'));
    expect(document.activeElement).toBe(list);
    const said = document.getElementById(list.getAttribute('aria-describedby')!)!;
    expect(said.textContent).toBe('Choose the evacuation center.');
    expect(await sent()).toEqual([]);

    fill(list, '7');
    await until(() => expect(pageText()).not.toContain('Choose the evacuation center.'));
    button('Send: we are safe').click();
    await until(async () => expect(await sent()).toEqual([['evacuated', 7, 'Maria']]));
    await until(() => expect(pageText()).toContain('At Mabini Gym'));
  });

  it('can be sent when this phone has no list of centers', async () => {
    await atCenter([]);
    button('Send: we are safe').click();
    await until(async () => expect(await sent()).toEqual([['evacuated', null, 'Maria']]));
    await until(() => expect(pageText()).toMatch(/MariaAt an evacuation center · /));
  });
});
