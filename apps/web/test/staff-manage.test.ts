import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Incident } from '@barangay/shared';
import ManageIncident from '../src/staff/manage/ManageIncident';
import { button, openScreens, pageText, signedIn, until } from './screen';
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
