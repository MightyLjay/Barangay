/**
 * How far this phone's clock is from the server's. Old phones and shared computers are often hours or
 * days off. How long a request has waited, and how old an alert is, must not depend on that: the
 * server stamped those times, so they are counted by the server's clock (serverNow). What this phone
 * stamped itself ("saved 5 minutes ago") is counted by its own.
 */

/** Less than this is no wrong clock, and "28 min" stays the same. */
const CLOSE_ENOUGH_MS = 60_000;

let offset = 0;
const listeners = new Set<() => void>();

/** The time now by the server's clock, as far as we know it: until it answers, by the phone's. */
export function serverNow(): number {
  return Date.now() + offset;
}

export const clockOffset = () => offset;

export function subscribeClock(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * An answer from the server said what time it is there. It was written at some moment since we asked
 * (`askedAt`, by this phone's clock), which can be a minute ago when the server had to wake up.
 */
export function noteServerTime(serverTime: unknown, askedAt: number) {
  const there = typeof serverTime === 'string' ? Date.parse(serverTime) : NaN;
  if (Number.isNaN(there)) return;
  const here = Date.now();
  const right = there > askedAt - CLOSE_ENOUGH_MS && there < here + CLOSE_ENOUGH_MS;
  const next = right ? 0 : there - here;
  // A few seconds more or less are the network's, and nothing to draw every screen again for.
  if (next === offset || (next !== 0 && Math.abs(next - offset) < CLOSE_ENOUGH_MS / 2)) return;
  offset = next;
  for (const listener of listeners) listener();
}
