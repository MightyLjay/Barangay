import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaffEventInput, StaffHelpRequest } from '@barangay/shared';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import { StaffRequestDetail } from '../src/staff/StaffRequestDetail';
import { StaffRequests } from '../src/staff/StaffRequests';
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
  reportReachable(true);
  await signedIn();
});

/** A server that is reachable, but has nothing to say about the rest. */
const busy = () => ({ status: 500 });

/** Opens a request someone is already looking at. */
async function opened(changes: Partial<StaffHelpRequest> = {}) {
  const help = request({ status: 'acknowledged', ...changes });
  await db.staffRequests.put(help);
  openScreens(screens, `/staff/requests/${help.id}`);
  await until(() => button('Close without help'));
  return help;
}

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

  it('says that a reason is missing, and forgets it when closing is cancelled', async () => {
    const help = await opened();
    button('Close without help').click();
    await until(() => button('Close request'));
    button('Close request').click();
    await until(() => expect(pageText()).toContain('Write why it is closed.'));
    expect(await statuses()).toEqual([]);

    fill(field(/Why is it closed/), 'False alarm');
    button('Cancel').click();
    await until(() => button('Close without help'));
    button('Close without help').click();
    await until(() => expect(field(/Why is it closed/).value).toBe(''));
    expect(pageText()).not.toContain('Write why it is closed.');

    fill(field(/Why is it closed/), 'Found by the family');
    await until(() => expect(field(/Why is it closed/).value).toBe('Found by the family'));
    button('Close request').click();
    await until(async () => expect(await statuses()).toEqual(['cancelled']));
    expect((await db.outbox.toArray())[0]!.data).toMatchObject({
      helpRequestId: help.id,
      note: 'Found by the family',
    });
  });

  it('saves a note once on a double click', async () => {
    await opened();
    fill(field('Add a note'), 'Ladder needed');
    await until(() => expect(button('Save note').disabled).toBe(false));
    const save = button('Save note');
    save.click();
    save.click();
    await until(() => expect(pageText()).toContain('Note saved.'));
    await wait(100);
    expect(await db.outbox.count()).toBe(1);
  });

  it('explains a refused update in words, until it is read', async () => {
    const help = request({ status: 'acknowledged' });
    await db.staffRequests.put(help);
    await db.outbox.put({
      opId: 'refused-1',
      type: 'help_request.event',
      data: {
        id: crypto.randomUUID(),
        helpRequestId: help.id,
        kind: 'note',
        toStatus: null,
        note: 'Two more on the roof',
        at: new Date().toISOString(),
      },
      createdAt: 1,
      state: 'rejected',
      attempts: 0,
      nextAttemptAt: 0,
      reason: 'out_of_scope',
    });
    const { router } = openScreens(
      { ...screens, '/staff': createElement(StaffRequests) },
      `/staff/requests/${help.id}`,
    );
    const why = 'Your account does not cover that barangay.';
    await until(() => expect(pageText()).toContain(why));
    expect(pageText()).toContain('Two more on the roof');
    expect(pageText()).not.toContain('out_of_scope');

    await router.navigate('/staff');
    await until(() =>
      expect(pageText()).toContain(`#${help.refCode}: An update was not accepted.`),
    );
    button('OK, got it').click();
    await until(() => expect(pageText()).not.toContain(why));
    expect(await db.outbox.count()).toBe(0);
  });
});
