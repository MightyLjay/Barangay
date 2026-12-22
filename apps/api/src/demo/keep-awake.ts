import { API_PREFIX } from '@barangay/shared';

/**
 * The public demo runs on a free host that puts the API to sleep after about 15 minutes without a
 * visit; the next visitor then waits up to a minute. With DEMO_KEEP_AWAKE=true the API visits
 * itself in the daytime: a tiny request to /health at its own public address every 10 minutes. /health never reads the
 * database, so the free database still gets to sleep.
 *
 * Not at night: every free service on the account shares 750 hours a month. 7 AM to 11 PM uses at
 * most about 500 of them; the whole day would use nearly all.
 */
export const AWAKE_FROM_HOUR = 7;
export const AWAKE_UNTIL_HOUR = 23;
const MANILA_OFFSET_HOURS = 8; // no daylight saving
const EVERY_MS = 10 * 60_000;

/** Between 7:00 AM and 11:00 PM in Manila, when someone may open the demo. */
export function isDemoDaytime(now: Date): boolean {
  const hour = (now.getUTCHours() + MANILA_OFFSET_HOURS) % 24;
  return hour >= AWAKE_FROM_HOUR && hour < AWAKE_UNTIL_HOUR;
}

/** Starts the visits to `publicUrl`; returns a function that stops them. */
export function startKeepAwake(
  publicUrl: string,
  {
    visit = fetch as (url: string, init: RequestInit) => Promise<unknown>,
    now = () => new Date(),
  } = {},
): () => void {
  const url = `${publicUrl.replace(/\/+$/, '')}${API_PREFIX}/health`;
  const timer = setInterval(() => {
    if (!isDemoDaytime(now())) return;
    visit(url, { signal: AbortSignal.timeout(30_000) }).catch((error: unknown) => {
      // Only a missed visit: the next one is 10 minutes away.
      console.warn('Keep-awake visit failed:', (error as Error).message);
    });
  }, EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
