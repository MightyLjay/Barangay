import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AndroidGatewaySmsProvider,
  ConsoleSmsProvider,
  SemaphoreSmsProvider,
  SmsSendError,
} from '../src/sms/providers';

/** The senders of real texts, against a stand-in server on this computer. Nothing is sent. */
type Received = { path: string; headers: IncomingMessage['headers']; body: string };
let received: Received[] = [];
let close = () => {};
afterEach(() => close());

async function standIn(
  status: number,
  answer: unknown,
  respond?: (res: ServerResponse) => void,
): Promise<string> {
  received = [];
  const server = createServer((req, res: ServerResponse) => {
    let body = '';
    req.on('data', (chunk) => (body += String(chunk)));
    req.on('end', () => {
      received.push({ path: req.url ?? '', headers: req.headers, body });
      if (respond) return respond(res);
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.end(typeof answer === 'string' ? answer : JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  close = () => {
    server.closeAllConnections();
    server.close();
    close = () => {};
  };
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const failure = async (sending: Promise<unknown>) => {
  const error = await sending.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(Error);
  return error as SmsSendError;
};

describe('the gateway phone', () => {
  const text = {
    id: '4f2c1f5e-0f43-4a3f-9d8f-111111111111',
    to: '+639171234567',
    body: 'Received #1001',
  };
  const provider = (url: string) =>
    new AndroidGatewaySmsProvider({ url, login: 'user', password: 'pass' });

  it('sends our own id with the text, so a repeated call is not a second text', async () => {
    const url = await standIn(202, { id: text.id, state: 'Pending', recipients: [] });
    expect(await provider(url).send(text)).toEqual({ providerMsgId: text.id });
    expect(received).toHaveLength(1);
    expect(JSON.parse(received[0]!.body)).toMatchObject({
      id: text.id,
      phoneNumbers: ['+639171234567'],
      textMessage: { text: 'Received #1001' },
      priority: 100,
    });
    expect(received[0]!.headers.authorization).toBe(
      `Basic ${Buffer.from('user:pass').toString('base64')}`,
    );
  });

  it('counts "already have this one" (409) as sent', async () => {
    const url = await standIn(409, { message: 'duplicate id' });
    expect(await provider(url).send(text)).toEqual({ providerMsgId: text.id });
  });

  it('gives up on a refusal, and tries again after a fault or "too many"', async () => {
    for (const [status, permanent] of [
      [400, true],
      [401, true],
      [408, false],
      [429, false],
      [500, false],
      [503, false],
    ] as const) {
      const url = await standIn(status, { message: 'no' });
      const error = await failure(provider(url).send(text));
      expect([status, error.permanent]).toEqual([status, permanent]);
      close();
    }
  });
});

describe('Semaphore', () => {
  const provider = (url: string, senderName?: string) =>
    new SemaphoreSmsProvider({ apiKey: 'test-key', senderName }, url);

  it('sends one call for many numbers, and leaves out the ones it refused', async () => {
    const url = await standIn(200, [
      { recipient: '639171234567', message_id: 11, status: 'Queued' },
      { recipient: '639181234567', message_id: 12, status: 'Failed' },
      { recipient: '639191234567', message_id: null, status: 'Pending' },
    ]);
    const sent = await provider(url, 'BARANGAY').sendToMany(
      ['+639171234567', '+639181234567', '+639191234567'],
      'Alert & more',
    );
    expect([...sent]).toEqual([
      ['+639171234567', '11'],
      ['+639191234567', null],
    ]);
    expect(received).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(received[0]!.body))).toEqual({
      apikey: 'test-key',
      number: '639171234567,639181234567,639191234567',
      message: 'Alert & more',
      sendername: 'BARANGAY',
    });
  });

  it('says so when it answers something else than a list, such as an error with status 200', async () => {
    for (const answer of [{ apikey: ['The apikey is invalid.'] }, '<html>Bad gateway</html>']) {
      const url = await standIn(200, answer);
      expect((await failure(provider(url).sendToMany(['+639171234567'], 'x'))).message).toMatch(
        /Unexpected response/,
      );
      close();
    }
  });

  it('never tries again when the texts may already be on their way', async () => {
    const started = (res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': '500' });
      res.write('[{"recipient":"6391');
    };
    for (const [what, respond] of [
      ['the answer stops half-way', started],
      ['the answer is cut off', (res) => (started(res), setTimeout(() => res.destroy(), 50))],
      ['the line drops before an answer', (res) => res.destroy()],
      ['a proxy gave up waiting', (res) => res.writeHead(504).end('Gateway timeout')],
      ['a proxy lost the server', (res) => res.writeHead(502).end('Bad gateway')],
    ] as [string, (res: ServerResponse) => void][]) {
      const url = await standIn(200, null, respond);
      const slow = new SemaphoreSmsProvider({ apiKey: 'test-key' }, url, 1000);
      const error = await failure(slow.sendToMany(['+639171234567'], 'x'));
      expect([what, error.permanent]).toEqual([what, true]);
      expect(error.message).toContain('may have been sent');
      close();
    }
  });

  it('tries again when the texts were never handed over', async () => {
    const url = await standIn(200, null);
    close(); // nobody listens there any more
    expect((await failure(provider(url).sendToMany(['+639171234567'], 'x'))).permanent).toBeFalsy();
    for (const status of [429, 503]) {
      const busy = await standIn(status, 'try later');
      expect((await failure(provider(busy).sendToMany(['+639171234567'], 'x'))).permanent).toBe(
        false,
      );
      close();
    }
  });

  it('never puts the key in an error, which the text log shows to staff', async () => {
    const url = await standIn(401, { message: 'Unauthorized' });
    const error = await failure(provider(url).send({ id: 'x', to: '+639171234567', body: 'x' }));
    expect(error.permanent).toBe(true);
    expect(String(error.message)).not.toContain('test-key');
  });
});

it('the development sender hides most of the number in the log', async () => {
  const lines: string[] = [];
  await new ConsoleSmsProvider((line) => lines.push(line)).send({
    id: 'x',
    to: '+639171234567',
    body: 'Hello',
  });
  expect(lines[0]).toContain('Hello');
  expect(lines[0]).not.toContain('9171234567');
});
