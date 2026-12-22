import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaffEventInput } from '@barangay/shared';
import { db } from '../src/lib/db';
import { StaffRequestDetail } from '../src/staff/StaffRequestDetail';
import { button, openScreens, request, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

const screens = { '/staff/requests/:id': createElement(StaffRequestDetail) };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const statuses = async () =>
  (await db.outbox.toArray()).map((op) => (op.data as StaffEventInput).toStatus);

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  stubServer(noSignal);
  await signedIn();
});

describe('a request’s page', () => {
  it('takes a double tap on a status as one step', async () => {
    const help = request();
    await db.staffRequests.put(help);
    openScreens(screens, `/staff/requests/${help.id}`);
    await until(() => button('Acknowledge'));
    button('Acknowledge').click();
    // "On the way" is now where "Acknowledge" was.
    await until(() =>
      expect(document.querySelector('section button')!.textContent).toBe('On the way'),
    );
    button('On the way').click();
    await wait(200);
    expect(await statuses()).toEqual(['acknowledged']);

    // A second later it is a new, deliberate press.
    await until(() => expect(button('On the way').getAttribute('aria-disabled')).not.toBe('true'));
    button('On the way').click();
    await until(async () => expect(await statuses()).toEqual(['acknowledged', 'en_route']));
  });
});
