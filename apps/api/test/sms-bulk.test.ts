import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { smsMessages } from '../src/db/schema';
import { SemaphoreSmsProvider, type SmsProvider } from '../src/sms/providers';
import { drainSmsQueue, hasUnsentSms, queueSms } from '../src/sms/queue';
import { startTestApp, type TestApp } from './helpers';

/** An alert goes to hundreds of numbers in one paid call: it must never go out twice. */
describe('bulk texts', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.db.delete(smsMessages);
  });

  const PHONES = ['+639170000801', '+639170000802', '+639170000803'];
  async function queueAlert(provider = 'semaphore') {
    for (const phone of PHONES)
      await queueSms(t.db, { orgId: t.orgId, phone, body: 'Alert', provider });
  }
  const rows = () => t.db.select().from(smsMessages);

  /** A stand-in for Semaphore on this computer. */
  async function withServer(
    handler: RequestListener,
    run: (provider: SmsProvider) => Promise<void>,
    timeoutMs?: number,
  ) {
    const server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      await run(
        new SemaphoreSmsProvider({ apiKey: 'test' }, `http://127.0.0.1:${port}/`, timeoutMs),
      );
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }

  it('recognizes a number however the provider writes it back', async () => {
    await queueAlert();
    await withServer(
      (_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify(
            ['09170000801', '639170000802', '+639170000803'].map((recipient, i) => ({
              recipient,
              message_id: 100 + i,
              status: 'Queued',
            })),
          ),
        );
      },
      async (provider) => {
        await drainSmsQueue(t.db, [provider]);
      },
    );
    expect((await rows()).map((r) => r.status)).toEqual(['sent', 'sent', 'sent']);
  });

  it('does not send again when the provider took the texts but answered too late', async () => {
    await queueAlert();
    let calls = 0;
    await withServer(
      () => {
        calls++; // never answers
      },
      async (provider) => {
        await drainSmsQueue(t.db, [provider]);
        await t.db.update(smsMessages).set({ nextAttemptAt: new Date(0) });
        await drainSmsQueue(t.db, [provider]);
      },
      2000, // long enough for the call to arrive on a busy computer
    );
    expect(calls).toBe(1);
    for (const row of await rows()) {
      expect(row).toMatchObject({ status: 'failed', attempts: 1 });
      expect(row.error).toContain('may have been sent');
    }
  });

  it('counts texts as sent even when they all got the same message id', async () => {
    await queueAlert();
    const provider: SmsProvider = {
      name: 'semaphore',
      maxRecipients: 500,
      send: () => Promise.reject(new Error('not used')),
      sendToMany: (to) => Promise.resolve(new Map(to.map((phone) => [phone, 'one-id']))),
    };
    await drainSmsQueue(t.db, [provider]);
    expect((await rows()).map((r) => r.status)).toEqual(['sent', 'sent', 'sent']);
  });

  it('gives up on a text whose result could never be saved', async () => {
    await queueAlert('console');
    await t.db
      .update(smsMessages)
      .set({ status: 'sending', attempts: 5, nextAttemptAt: new Date(0) });
    let sends = 0;
    const provider: SmsProvider = {
      name: 'console',
      send: () => {
        sends++;
        return Promise.resolve({ providerMsgId: null });
      },
    };
    await drainSmsQueue(t.db, [provider]);
    expect(sends).toBe(0);
    expect((await rows()).map((r) => r.status)).toEqual(['failed', 'failed', 'failed']);
  });

  it('lets the database rest when the only texts left are for a provider switched off', async () => {
    await queueAlert('semaphore');
    expect(await hasUnsentSms(t.db, ['semaphore'])).toBe(true);
    expect(await hasUnsentSms(t.db, ['console'])).toBe(false);
    await t.db.delete(smsMessages).where(eq(smsMessages.orgId, t.orgId));
  });
});
