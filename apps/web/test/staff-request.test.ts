import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaffEventInput, StaffHelpRequest } from '@barangay/shared';
import { reportReachable } from '../src/lib/connectivity';
import { db } from '../src/lib/db';
import { PossibleDuplicate } from '../src/staff/request/PossibleDuplicate';
import { StaffNewRequest } from '../src/staff/StaffNewRequest';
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
    // "Mark on the way" is now where "Acknowledge" was.
    await until(() =>
      expect(document.querySelector('section button')!.textContent).toBe('Mark on the way'),
    );
    button('Mark on the way').click();
    await wait(200);
    expect(await statuses()).toEqual(['acknowledged']);

    // A second later it is a new, deliberate press.
    await until(() =>
      expect(button('Mark on the way').getAttribute('aria-disabled')).not.toBe('true'),
    );
    button('Mark on the way').click();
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

  it('says so when the phone is full and nothing could be saved', async () => {
    await opened();
    const alert = () => document.querySelector('[role="alert"]')?.textContent ?? '';
    const full = vi
      .spyOn(db.outbox, 'put')
      .mockRejectedValue(new DOMException('Full', 'QuotaExceededError'));
    button('Mark on the way').click();
    await until(() => expect(alert()).toContain('Not saved or sent'));
    full.mockRestore();
    await until(() =>
      expect(button('Mark on the way').getAttribute('aria-disabled')).not.toBe('true'),
    );
    button('Mark on the way').click();
    await until(async () => expect(await statuses()).toEqual(['en_route']));
    await until(() => expect(alert()).toBe(''));

    const fullAgain = vi
      .spyOn(db.outbox, 'put')
      .mockRejectedValue(new DOMException('Full', 'QuotaExceededError'));
    fill(field('Add a note'), 'Ladder needed');
    await until(() => expect(button('Save note').disabled).toBe(false));
    button('Save note').click();
    await until(() => expect(alert()).toContain('Not saved or sent'));
    expect(pageText()).not.toContain('Note saved.');
    // What was typed is still there for another try.
    expect(field(/^Add a note/).value).toBe('Ladder needed');
    fullAgain.mockRestore();
    button('Save note').click();
    await until(() => expect(pageText()).toContain('Note saved.'));
    expect(alert()).toBe('');
  });

  it('keeps a phoned-in request on the form when the phone is full', async () => {
    const { router } = openScreens(
      { '/staff/new': createElement(StaffNewRequest), '/staff': createElement('p') },
      '/staff/new',
    );
    await until(() => expect(field('Barangay').querySelectorAll('option').length).toBe(3));
    field(/^Rescue/).click();
    fill(field('Barangay'), '1');
    await until(() => expect(field('Barangay').value).toBe('1'));
    fill(field(/Landmark/), 'Blue gate');
    const full = vi
      .spyOn(db.outbox, 'put')
      .mockRejectedValue(new DOMException('Full', 'QuotaExceededError'));
    button('Save request').click();
    await until(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toContain('Not saved or sent'),
    );
    expect(router.state.location.pathname).toBe('/staff/new');
    expect(field(/Landmark/).value).toBe('Blue gate');
    full.mockRestore();
    button('Save request').click();
    await until(() => expect(router.state.location.pathname).toBe('/staff'));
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

  it.each([
    ['target_closed', '#1002 is already closed and this request is still open'],
    ['target_is_duplicate', '#1002 was itself merged into another request.'],
    ['unauthorized', 'Your session has ended.'],
  ])('says why two requests cannot be merged: %s', async (code, text) => {
    const status = code === 'unauthorized' ? 401 : 409;
    stubServer((path) => (path.endsWith('/merge') ? { status, body: { error: code } } : busy()));
    const other = { id: crypto.randomUUID(), ref: 1002 };
    openScreens({ '/': createElement(PossibleDuplicate, { requestId: 'this-one', other }) }, '/');
    await until(() => button('Merge into #1002'));
    button('Merge into #1002').click();
    await until(() => expect(pageText()).toContain(text));
  });

  it('says when someone left, and asks about doubles only while there is something to do', async () => {
    const help = request({
      status: 'en_route',
      possibleDuplicateOf: crypto.randomUUID(),
      possibleDuplicateRef: 1002,
    });
    await db.staffRequests.put(help);
    await db.staffTimelines.put({
      id: help.id,
      events: [
        {
          id: crypto.randomUUID(),
          kind: 'status',
          fromStatus: 'acknowledged',
          toStatus: 'en_route',
          note: null,
          actor: 'staff',
          actorName: 'Ana Reyes',
          at: '2026-12-31T01:47:00.000Z',
        },
        // Someone else pressed it too, without signal: that came too late to count.
        {
          id: crypto.randomUUID(),
          kind: 'status_superseded',
          fromStatus: 'en_route',
          toStatus: 'en_route',
          note: null,
          actor: 'staff',
          actorName: 'Ben Cruz',
          at: '2026-12-31T01:55:00.000Z',
        },
      ],
      duplicates: [],
      fetchedAt: Date.now(),
    });
    openScreens(screens, `/staff/requests/${help.id}`);
    await until(() => button('Merge into #1002'));
    const step = [...document.querySelectorAll('ol li')].find((li) =>
      li.textContent!.startsWith('On the way'),
    );
    expect(step!.textContent!.replace(/\s+/g, ' ')).toContain('9:47 AM');

    await db.staffRequests.update(help.id, { status: 'resolved' });
    await until(() => expect(pageText()).not.toContain('#1002'));
  });

  it('writes a mobile number the way people do, and dials it in full', async () => {
    stubServer((path) =>
      path.endsWith('/texts') ? { body: { items: [], phone: '+639175550123' } } : busy(),
    );
    const help = request({ reporterPhone: '+639175550123' });
    await db.staffRequests.put(help);
    openScreens(screens, `/staff/requests/${help.id}`);
    await until(() => expect(pageText()).toContain('Goes to 0917 555 0123 as a plain text'));
    expect(button('Call 0917 555 0123').getAttribute('href')).toBe('tel:+639175550123');
    expect(pageText()).not.toContain('+63');
  });

  it('says to sign in again, not to look for a signal, when the session ended', async () => {
    stubServer(busy);
    await db.staffSession.update('me', { expired: true });
    await opened({ possibleDuplicateOf: crypto.randomUUID(), possibleDuplicateRef: 1002 });
    await until(() => expect(pageText()).toContain('Your session has ended. Sign in again'));
    expect(button('Merge into #1002').disabled).toBe(true);
    expect(pageText()).not.toContain('Needs internet.');
  });

  it('loads the photo again when asked, after it failed', async () => {
    let failing = true;
    const calls = stubServer((path) =>
      path.endsWith('/photo') ? { status: failing ? 500 : 200, body: 'jpeg' } : busy(),
    );
    await opened({ hasPhoto: true });
    await until(() => expect(pageText()).toContain('The photo could not be loaded.'));
    failing = false;
    button('Try again').click();
    await until(() => expect(document.querySelector('#request-photo ~ div img')).not.toBeNull());
    expect(calls.filter((call) => call.path.endsWith('/photo'))).toHaveLength(2);
  });

  it('counts a reply the way the phone network does', async () => {
    const id = crypto.randomUUID();
    stubServer((path) =>
      path.endsWith('/texts') ? { body: { id, items: [], phone: '+639175550123' } } : busy(),
    );
    await opened();
    await until(() => field('Text the person back'));
    fill(
      field('Text the person back'),
      'Papunta na ang bangka — 10 minuto. Umakyat muna sa bubong kung kaya.',
    );
    await until(() => expect(pageText()).toContain('68 characters · 1 text'));
    fill(
      field('Text the person back'),
      'Papunta na ang bangka — 10 minuto. Umakyat muna sa bubong kung kaya po.',
    );
    await until(() => expect(pageText()).toContain('71 characters · 2 text'));
  });

  it('shows the conversation again when the answer to a text is lost', async () => {
    let asked = 0;
    stubServer((path, body) => {
      if (body) return noSignal();
      if (!path.endsWith('/texts')) return busy();
      asked += 1;
      return { body: { items: [], phone: '+639175550123' } };
    });
    await opened();
    await until(() => field('Text the person back'));
    fill(field('Text the person back'), 'On the way');
    await until(() => expect(button('Send text').disabled).toBe(false));
    const before = asked;
    button('Send text').click();
    await until(() => expect(pageText()).toContain('The server did not answer.'));
    await until(() => expect(asked).toBeGreaterThan(before));
    expect(field('Text the person back').value).toBe('On the way');
  });
});
