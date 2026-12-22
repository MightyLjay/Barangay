import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaffEventInput } from '@barangay/shared';
import { db } from '../src/lib/db';
import { StaffRequestDetail } from '../src/staff/StaffRequestDetail';
import { button, field, fill, openScreens, pageText, request, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

const screens = { '/staff/requests/:id': createElement(StaffRequestDetail) };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const statuses = async () =>
  (await db.outbox.orderBy('createdAt').toArray()).map(
    (op) => (op.data as StaffEventInput).toStatus,
  );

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

  it('does not carry a half-written reason or note over to the next request', async () => {
    const flooded = request({ status: 'acknowledged' });
    const merged = request({ status: 'acknowledged' });
    await db.staffRequests.bulkPut([flooded, merged]);
    const { router } = openScreens(screens, `/staff/requests/${flooded.id}`);
    await until(() => button('Close without help'));
    button('Close without help').click();
    await until(() => field(/Why is it closed/));
    fill(field(/Why is it closed/), 'False alarm');
    fill(field('Add a note'), 'Ladder needed at this house');

    await router.navigate(`/staff/requests/${merged.id}`);
    await until(() => expect(pageText()).toContain(`#${merged.refCode}`));
    await until(() => button('Close without help'));
    expect(field('Add a note').value).toBe('');
  });
});
