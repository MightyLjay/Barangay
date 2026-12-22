import { BootstrapResponseSchema } from '@barangay/shared';
import { apiFetch } from './api';
import { db } from './db';
import { isOnline, subscribeConnectivity } from './connectivity';
import { flushOutbox, retrySoon } from './outbox';
import { pullUpdates } from './help';
import { sendPhotos } from './photos';
// Registers what happens when the server answers for profile and check-in ops.
import './resident';

/**
 * Keeps the data on the phone fresh. Runs when the app opens, whenever the connection comes
 * back, and every few minutes while the app is on screen. Every step is safe to repeat and
 * safe to interrupt — signal can drop at any moment.
 */

const REFERENCE_MAX_AGE_MS = 60_000; // matches the server's Cache-Control max-age
const PERIODIC_MS = 5 * 60 * 1000;

export type RefreshResult = 'updated' | 'fresh' | 'failed';

/** Downloads evacuation centers, relief points, hotlines, barangays and the active incident. */
export async function refreshReference({ force = false } = {}): Promise<RefreshResult> {
  const meta = await db.meta.get('reference');
  const age = Date.now() - (meta?.fetchedAt ?? 0); // below 0: the clock was ahead back then
  if (!force && meta && !meta.copy && age >= 0 && age < REFERENCE_MAX_AGE_MS) return 'fresh';
  try {
    // Always ask the server (`no-cache` = revalidate): the browser could otherwise answer from
    // its own copy for up to 10 minutes (stale-while-revalidate), and that old copy would be saved
    // as "updated just now". An unchanged list still costs only a tiny 304, thanks to the ETag.
    const raw = await apiFetch<unknown>('/bootstrap', { cache: 'no-cache' });
    const data = BootstrapResponseSchema.parse(raw);
    // One transaction: the phone never shows half-old, half-new data.
    await db.transaction('rw', [db.meta, db.barangays, db.facilities, db.hotlines], async () => {
      await Promise.all([db.barangays.clear(), db.facilities.clear(), db.hotlines.clear()]);
      await Promise.all([
        db.barangays.bulkPut(data.barangays),
        db.facilities.bulkPut(data.facilities),
        db.hotlines.bulkPut(data.hotlines),
        db.meta.put({
          key: 'reference',
          org: data.org,
          incident: data.incident,
          alerts: data.alerts,
          demo: data.demo,
          fetchedAt: Date.now(),
        }),
      ]);
    });
    return 'updated';
  } catch (error) {
    console.warn('Reference data refresh failed', error);
    return 'failed';
  }
}

let running: Promise<void> | null = null;

/** Send first: a waiting help request matters more than a fresher evacuation-center list. */
async function sendWaiting(): Promise<void> {
  await flushOutbox();
  // Photos after the requests they belong to.
  await sendPhotos();
}

/**
 * One sync pass. Concurrent calls share the pass already in progress, but it may be past its
 * sending and waiting for an answer (the signal just came back): what is due goes out now.
 */
export async function runSync(): Promise<void> {
  if (running) {
    await sendWaiting();
    return running;
  }
  running = (async () => {
    try {
      await sendWaiting();
      // Then hear back: is anyone coming? (Only asks while a request is still open.)
      await pullUpdates();
      await refreshReference();
    } finally {
      running = null;
    }
  })();
  return running;
}

let started = false;
const DEMO_COPY_AFTER_MS = 800; // an awake server has answered by then

export function startSync() {
  if (started) return;
  started = true;
  // The public demo's free server may be asleep: a first visitor sees the demo's own data at once
  // instead of waiting for it. (Written out like App.tsx, so no other build has the file.)
  if (import.meta.env.VITE_DEMO_BUILD === 'true') {
    window.setTimeout(() => {
      import('../showcase/demoCopy')
        .then(({ showDemoCopy }) => showDemoCopy())
        .catch((error: unknown) => console.warn('Demo copy not shown', error));
    }, DEMO_COPY_AFTER_MS);
  }
  let wasOnline = isOnline();
  subscribeConnectivity(() => {
    const nowOnline = isOnline();
    if (nowOnline && !wasOnline) void retrySoon().then(runSync); // signal came back
    wasOnline = nowOnline;
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && isOnline()) void runSync();
  }, PERIODIC_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isOnline()) void runSync();
  });
  // Opening the app is a good moment to retry at once, whatever the backoff said.
  void retrySoon(0).then(runSync);
}
