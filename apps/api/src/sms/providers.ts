import Client, { type HttpClient } from 'android-sms-gateway';
import { normalizePhMobile } from '@barangay/shared';
import type { Env } from '../env';

/**
 * One interface for every way of sending a text (DESIGN §2), so the queue doesn't care which is
 * configured: the gateway phone for replies, Semaphore for bulk alerts, the console in development.
 */
export interface SmsProvider {
  readonly name: string;
  /** Resolves with the provider's id for the message (used to match delivery reports). */
  send(message: {
    id: string;
    to: string;
    body: string;
  }): Promise<{ providerMsgId: string | null }>;
  /**
   * Bulk providers only: one text to many numbers in one call. Resolves with the provider's id
   * per number it accepted; a number missing from the map is retried.
   */
  sendToMany?(to: string[], body: string): Promise<Map<string, string | null>>;
  /** Most numbers one `sendToMany` call takes. */
  readonly maxRecipients?: number;
}

/**
 * `permanent`: retrying can't help (bad number, rejected credentials) — the row is marked failed
 * at once instead of being retried for half an hour.
 */
export class SmsSendError extends Error {
  readonly permanent: boolean;
  constructor(message: string, permanent: boolean) {
    super(message);
    this.permanent = permanent;
  }
}

const TIMEOUT_MS = 15_000;

/** 4xx means the request itself was refused (except 408 timeout and 429 too many requests). */
function isPermanent(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

async function readFailure(response: Response): Promise<SmsSendError> {
  const text = (await response.text().catch(() => '')).slice(0, 300);
  return new SmsSendError(`HTTP ${response.status}: ${text}`, isPermanent(response.status));
}

/** The connection was never made, so nothing can have been handed over. */
const NOT_HANDED_OVER = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/**
 * For a sender without our own message ids: it may have taken every text and only the answer got
 * lost. Trying again would send, and bill, the same alert to everyone twice.
 */
function maybeSent(why: string): SmsSendError {
  return new SmsSendError(`${why}: this text may have been sent`, true);
}

/** Development: prints the text instead of sending it. The number is partly hidden in logs. */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'console';
  constructor(private readonly log: (line: string) => void = console.log) {}
  async send(message: { id: string; to: string; body: string }) {
    const masked = message.to.replace(/^(\+?\d{4})\d+(\d{3})$/, '$1•••$2');
    this.log(`[sms → ${masked}] ${message.body}`);
    return { providerMsgId: null };
  }
}

/** The LGU's Android phone running SMS Gateway for Android (cloud or local mode). */
export class AndroidGatewaySmsProvider implements SmsProvider {
  readonly name = 'android-gateway';
  private readonly client: Client;

  constructor(options: { url: string; login: string; password: string }) {
    // The library's own HTTP client has no timeout; a phone that dropped off the network must
    // not hold the queue forever.
    const post = async <T>(url: string, body: unknown, headers?: Record<string, string>) => {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw await readFailure(response);
      return (await response.json()) as T;
    };
    const unsupported = async (): Promise<never> => {
      throw new Error('not used');
    };
    const http: HttpClient = {
      get: unsupported,
      post,
      put: unsupported,
      patch: unsupported,
      delete: unsupported,
    };
    this.client = new Client(options.login, options.password, http, options.url);
  }

  async send(message: { id: string; to: string; body: string }) {
    try {
      const state = await this.client.send({
        // Our row id doubles as the gateway's message id, so a retried call isn't sent twice.
        id: message.id,
        textMessage: { text: message.body },
        phoneNumbers: [message.to],
        // Replies to emergencies skip the phone's send delays and limits.
        priority: 100,
        // A reply that couldn't be sent within an hour is stale.
        ttl: 3600,
      });
      return { providerMsgId: state?.id ?? message.id };
    } catch (error) {
      // 409: the gateway already has a message with this id — the first try (which timed out on
      // our side) got through. That is a success, not a failure to record for good.
      if (error instanceof SmsSendError && error.message.startsWith('HTTP 409')) {
        return { providerMsgId: message.id };
      }
      throw error;
    }
  }
}

/**
 * Semaphore (semaphore.co), a Philippine bulk SMS provider. Form-encoded POST; the response is a
 * list with one entry per recipient. Check the parameters against their current docs before the
 * pilot (docs/PROGRESS.md, "Before a real pilot").
 */
export class SemaphoreSmsProvider implements SmsProvider {
  readonly name = 'semaphore';
  constructor(
    private readonly options: { apiKey: string; senderName?: string },
    private readonly url = 'https://api.semaphore.co/api/v4/messages',
    private readonly timeoutMs = TIMEOUT_MS,
  ) {}

  /** Semaphore takes up to 1,000 numbers per call; 500 keeps each request small and quick. */
  readonly maxRecipients = 500;

  async send(message: { id: string; to: string; body: string }) {
    const sent = await this.sendToMany([message.to], message.body);
    const id = sent.get(message.to);
    if (id === undefined) throw new SmsSendError('Semaphore did not accept the number', false);
    return { providerMsgId: id };
  }

  async sendToMany(to: string[], body: string) {
    const form = new URLSearchParams({
      apikey: this.options.apiKey,
      number: to.map((n) => n.replace(/^\+/, '')).join(','),
      message: body,
    });
    if (this.options.senderName) form.set('sendername', this.options.senderName);
    const response = await fetch(this.url, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    }).catch((error: unknown) => {
      const { name, cause } = error as Error & { cause?: { code?: string } };
      if (NOT_HANDED_OVER.has(cause?.code ?? '')) throw error;
      throw maybeSent(name === 'TimeoutError' ? 'No answer in time' : 'The connection was lost');
    });
    // A proxy in front of it gave up waiting: what happened behind it is unknown.
    if (response.status === 502 || response.status === 504) {
      throw maybeSent(`HTTP ${response.status}`);
    }
    if (!response.ok) throw await readFailure(response);
    const answer = await response.text().catch(() => '');
    let data: unknown;
    try {
      data = JSON.parse(answer);
    } catch {
      throw maybeSent(`Unexpected response "${answer.slice(0, 200)}"`);
    }
    if (!Array.isArray(data)) {
      throw new SmsSendError(`Unexpected response: ${JSON.stringify(data).slice(0, 300)}`, false);
    }
    // One entry per number, each naming the number it went to ("639171234567" or "0917…").
    const sent = new Map<string, string | null>();
    for (const entry of data as Record<string, unknown>[]) {
      const recipient = typeof entry.recipient === 'string' ? entry.recipient : '';
      const status = String(entry.status ?? '').toLowerCase();
      if (!recipient || status === 'failed' || status === 'refunded') continue;
      sent.set(
        normalizePhMobile(recipient) ?? recipient,
        entry.message_id == null ? null : String(entry.message_id),
      );
    }
    return sent;
  }
}

type ProviderName = Env['SMS_PROVIDER'];

function build(env: Env, name: ProviderName): SmsProvider {
  switch (name) {
    case 'console':
      return new ConsoleSmsProvider();
    case 'android-gateway':
      return new AndroidGatewaySmsProvider({
        url: env.SMS_GATEWAY_URL,
        login: env.SMS_GATEWAY_LOGIN!,
        password: env.SMS_GATEWAY_PASSWORD!,
      });
    case 'semaphore':
      return new SemaphoreSmsProvider({
        apiKey: env.SEMAPHORE_API_KEY!,
        senderName: env.SEMAPHORE_SENDER_NAME,
      });
  }
}

/** The providers this deployment sends through: replies (SMS_PROVIDER) and bulk (SMS_BULK_PROVIDER). */
export function createSmsProviders(env: Env): SmsProvider[] {
  const names = new Set<ProviderName>([env.SMS_PROVIDER, env.SMS_BULK_PROVIDER]);
  return [...names].map((name) => build(env, name));
}
