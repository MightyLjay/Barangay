import { pingServer } from './api';

/**
 * One shared answer to "can we reach our server right now?" for the whole app.
 *
 * navigator.onLine is only a hint: false means definitely offline, but true can be a lie
 * (Wi-Fi with no internet). So when it says true we confirm with a tiny /health request.
 * Checks happen on open, when the network comes back, when the app returns to the foreground,
 * and on a slow timer — never while hidden, to save battery and load. Any real API call also
 * reports what it saw, so the banner reacts as soon as a request fails or succeeds.
 */

const RECHECK_MS = 2 * 60 * 1000;
/**
 * After a failed check with the phone online: every 10 s for the first minute (a sleeping free host
 * takes about 30 s to wake), then less and less often, up to 2 min.
 */
const RETRY_FIRST_MS = 10_000;
const QUICK_RETRIES = 5;

/**
 * The public demo's "No signal" switch: the app behaves exactly as with no network (every API
 * call fails before it leaves the phone), so a visitor can watch the outbox keep a request and
 * send it when they switch the signal back. Kept for the tab only (sessionStorage).
 */
const NO_SIGNAL_KEY = 'demo-no-signal';
let noSignal = readNoSignal();

function readNoSignal(): boolean {
  try {
    return sessionStorage.getItem(NO_SIGNAL_KEY) === '1';
  } catch {
    return false;
  }
}

/** The phone has a network at all: the browser's hint, unless the demo switched the signal off. */
export function deviceOnline(): boolean {
  return !noSignal && (typeof navigator === 'undefined' || navigator.onLine);
}

let online = deviceOnline();
const listeners = new Set<() => void>();
let started = false;
let retries = 0;
let retryTimer: number | undefined;

function notify() {
  for (const listener of listeners) listener();
}

function setOnline(value: boolean) {
  if (value === online) return;
  online = value;
  notify();
}

export function isOnline(): boolean {
  return online;
}

export function subscribeConnectivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True while the demo's "No signal" switch is on. */
export function isNoSignal(): boolean {
  return noSignal;
}

/** The demo's switch. Off: the app goes offline at once. On again: it checks and resends. */
export function setNoSignal(value: boolean) {
  if (value === noSignal) return;
  noSignal = value;
  try {
    if (value) sessionStorage.setItem(NO_SIGNAL_KEY, '1');
    else sessionStorage.removeItem(NO_SIGNAL_KEY);
  } catch {
    // Storage blocked: the switch still works until the page is reloaded.
  }
  if (value) {
    window.clearTimeout(retryTimer);
    retryTimer = undefined;
    online = false;
    notify();
  } else {
    notify();
    void checkConnectivity();
  }
}

/** Called by API helpers: a response arrived (true) or the network failed (false). */
export function reportReachable(reachable: boolean) {
  setOnline(reachable && deviceOnline());
  // A failed request with the phone online starts the quick re-checks too (unless they are
  // already running), so the app doesn't sit "offline" until the 2-minute timer.
  if (reachable) scheduleRetry(true);
  else if (deviceOnline() && retryTimer === undefined) scheduleRetry(false);
}

export async function checkConnectivity(): Promise<boolean> {
  if (!deviceOnline()) {
    setOnline(false);
    return false;
  }
  const reachable = await pingServer();
  setOnline(reachable && deviceOnline()); // the signal may be gone (or switched off) by now
  scheduleRetry(reachable);
  return reachable;
}

/**
 * Signal but no server (a weak connection, or a server still starting up): check again every 10 s
 * at first instead of waiting for the 2-minute timer, so the app recovers by itself quickly.
 */
function scheduleRetry(reachable: boolean) {
  window.clearTimeout(retryTimer);
  retryTimer = undefined;
  if (reachable) {
    retries = 0;
    return;
  }
  const delay = Math.min(RETRY_FIRST_MS * 2 ** Math.max(0, retries - QUICK_RETRIES), RECHECK_MS);
  retries += 1;
  retryTimer = window.setTimeout(() => {
    retryTimer = undefined;
    if (document.visibilityState === 'visible') void checkConnectivity();
  }, delay);
}

export function startConnectivityMonitor() {
  if (started) return;
  started = true;
  const checkIfVisible = () => {
    if (document.visibilityState === 'visible') void checkConnectivity();
  };
  // notify() as well: "no network" and "no answer from the server" are both offline, but the
  // screens word them differently (useDeviceOnline).
  window.addEventListener('online', () => {
    notify();
    void checkConnectivity();
  });
  window.addEventListener('offline', () => {
    setOnline(false);
    notify();
  });
  document.addEventListener('visibilitychange', checkIfVisible);
  window.setInterval(checkIfVisible, RECHECK_MS);
  void checkConnectivity();
}
