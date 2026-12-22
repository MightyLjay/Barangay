import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import { createHelpRequest, type HelpForm } from '../src/lib/help';
import { flushOutbox } from '../src/lib/outbox';
import { MyInfo } from '../src/pages/MyInfo';
import { button, openScreens, pageText, until } from './screen';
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
