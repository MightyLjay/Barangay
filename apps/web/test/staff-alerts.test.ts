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

  /** Writes an alert, sends it, and gets no answer. `ids`: what each try so far was sent with. */
  async function lost() {
    const server = { answers: false };
    const calls = stubServer((path, body) => {
      if (path === '/broadcasts/preview') return { body: preview };
      if (path !== '/broadcasts') return noSignal();
      if (!body) return { body: { items: [] } };
      return server.answers ? { body: sent } : noSignal();
    });
    openScreens({ '/': createElement(StaffAlerts) }, '/');
    await until(() => field('Message in English'));
    fill(field('Message in English'), 'Go now');
    await checkAndSend();
    await until(() => expect(pageText()).toContain('You can press Send again'));
    const ids = () =>
      calls
        .filter((call) => call.path === '/broadcasts' && call.body)
        .map((call) => (call.body as { sendId: string }).sendId);
    return { server, ids };
  }
  async function checkAndSend() {
    await until(() => expect(button('Check before sending').disabled).toBe(false));
    button('Check before sending').click();
    await until(() => button('Send alert'));
    button('Send alert').click();
  }
  async function edit() {
    await until(() => expect(button('Change the message').disabled).toBe(false));
    button('Change the message').click();
    await until(() => button('Check before sending'));
  }

  it('unchanged after "Change the message" is still the same alert', async () => {
    const { server, ids } = await lost();
    await edit();
    // The promise was about pressing Send again; now it is about what to do first.
    expect(pageText()).not.toContain('it goes out only once');
    expect(pageText()).toContain('your earlier alert may already be out');
    // Changed, then changed back.
    fill(field('Message in English'), 'Go now!');
    fill(field('Message in English'), 'Go now ');
    server.answers = true;
    await checkAndSend();
    await until(() => expect(pageText()).toContain('Alert sent.'));
    expect(ids()).toHaveLength(2);
    expect(ids()[1]).toBe(ids()[0]);
    expect(pageText()).not.toContain('may already be out');

    // The same words later on are a new alert, meant to go out again.
    fill(field('Message in English'), 'Go now');
    await checkAndSend();
    await until(() => expect(ids()).toHaveLength(3));
    expect(ids()[2]).not.toBe(ids()[0]);
  });

  it('changed after a lost answer is another alert, and the screen says so', async () => {
    const { ids } = await lost();
    await edit();
    fill(field('Message in English'), 'Go now, bring ID');
    await until(() => expect(button('Check before sending').disabled).toBe(false));
    button('Check before sending').click();
    await until(() => button('Send alert'));
    expect(pageText()).toContain('your earlier alert may already be out');
    expect(pageText()).not.toContain('it goes out only once');
    button('Send alert').click();
    await until(() => expect(ids()).toHaveLength(2));
    expect(ids()[1]).not.toBe(ids()[0]);
    await until(() => expect(pageText()).toContain('You can press Send again'));
  });
});
