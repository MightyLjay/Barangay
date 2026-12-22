import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Broadcast, BroadcastPreview } from '@barangay/shared';
import StaffAlerts from '../src/staff/alerts/StaffAlerts';
import { all, button, field, fill, openScreens, pageText, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

const preview: BroadcastPreview = {
  recipients: 40,
  byLanguage: { en: 40, tl: 0 },
  sms: { en: { text: 'LGU: Go now', length: 11, segments: 1, changed: false }, tl: null },
  totalSegments: 40,
  costPerSegment: null,
  estimatedCost: null,
};
const sent: Broadcast = {
  id: 12,
  bodyEn: 'Go now',
  bodyTl: null,
  targetBarangayIds: [],
  createdAt: '2026-12-22T01:00:00.000Z',
  incidentId: null,
  sendSms: true,
  recipientCount: 40,
  segmentCount: 40,
  createdByName: 'Ana Admin',
  withdrawnAt: null,
  delivery: { queued: 0, sent: 40, failed: 0 },
};

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await signedIn();
});

describe('sending an alert', () => {
  it('that got no answer shows whether it went out, and sends it only once', async () => {
    let arrived = false;
    let answers = false;
    const calls = stubServer((path, body) => {
      if (path === '/broadcasts/preview') return { body: preview };
      if (path !== '/broadcasts') return noSignal();
      if (!body) return { body: { items: arrived ? [sent] : [] } };
      arrived = true; // the server has it, but the answer never reaches the phone
      return answers ? { body: sent } : noSignal();
    });
    openScreens({ '/': createElement(StaffAlerts) }, '/');
    await until(() => expect(pageText()).toContain('No alerts sent yet.'));
    fill(field('Message in English'), 'Go now');
    button('Check before sending').click();
    await until(() => button('Send alert'));
    button('Send alert').click();
    await until(() => expect(pageText()).toContain('may already be out'));
    await until(() => expect(all('li', /Go now/)).toHaveLength(1));

    answers = true;
    button('Send alert').click();
    await until(() => expect(pageText()).toContain('Alert sent.'));
    expect(all('li', /Go now/)).toHaveLength(1);
    const tries = calls.filter((call) => call.path === '/broadcasts' && call.body);
    const ids = tries.map((call) => (call.body as { sendId: string }).sendId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).toBe(ids[0]);
  });
});
