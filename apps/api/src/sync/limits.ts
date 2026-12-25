import type { Request } from 'express';
import { ipKeyGenerator, MemoryStore, type Options } from 'express-rate-limit';
import type { Env } from '../env';
import type { ResidentPrincipal } from '../auth/middleware';

/**
 * How many help requests from the app are saved at once, so a script can't bury the real ones.
 *
 * A limit never refuses a call for help. A request over it is left unanswered, and the phone keeps
 * it ("Saved on this phone — not sent yet") and sends it again by itself.
 *
 * - **One phone:** a family with several needs, or someone asking for the neighbours, fits easily.
 * - **New phones at one address:** a phone makes up its own id, so a script can be a new phone
 *   every time. Those share a limit per internet address. It is wide, because a mobile carrier puts
 *   many subscribers behind one address, and phones known for an hour are not part of it.
 *
 * Counted in memory: with two API instances each has its own count, and a restart starts over.
 */
const PER_PHONE = { requests: 10, windowMs: 10 * 60_000 };
const NEW_PHONES_PER_ADDRESS = { requests: 60, windowMs: 60_000 };
const NEW_FOR_MS = 60 * 60_000;

/** Groups IPv6 addresses by /56, so nobody dodges a limit by rotating through their own. */
export function addressKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? 'unknown');
}

/**
 * Whose limit a request counts against: the phone or staff member the server has checked, or else
 * the address. Never an id that only the caller vouches for.
 */
export function callerKey(req: Request): string {
  return req.resident?.id ?? req.staff?.id ?? addressKey(req);
}

class Counter {
  private readonly store = new MemoryStore();

  constructor(private readonly max: { requests: number; windowMs: number }) {
    this.store.init({ windowMs: max.windowMs } as Options);
  }

  async isFull(key: string) {
    return ((await this.store.get(key))?.totalHits ?? 0) >= this.max.requests;
  }

  async add(key: string) {
    await this.store.increment(key);
  }
}

export class HelpRequestLimits {
  private readonly phones = new Counter(PER_PHONE);
  private readonly addresses = new Counter(NEW_PHONES_PER_ADDRESS);

  constructor(private readonly env: Env) {}

  /**
   * Whether one new request has to wait on the phone. Only a request that gets through is counted,
   * so trying again while it waits uses up nobody's share.
   */
  async mustWait(req: Request, phone: { id: string; known: ResidentPrincipal | null }) {
    if (this.env.NODE_ENV === 'test') return false;
    const since = phone.known?.firstSeenAt.getTime() ?? Date.now();
    const isNew = this.env.LIMIT_PER_ADDRESS && Date.now() - since < NEW_FOR_MS;
    const address = addressKey(req);
    if (await this.phones.isFull(phone.id)) return true;
    if (isNew && (await this.addresses.isFull(address))) return true;
    await this.phones.add(phone.id);
    if (isNew) await this.addresses.add(address);
    return false;
  }
}
