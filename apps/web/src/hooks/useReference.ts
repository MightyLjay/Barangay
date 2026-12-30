import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { clockOffset, subscribeClock } from '../lib/clock';
import { db, type MetaRecord } from '../lib/db';
import { refreshReference } from '../lib/sync';

/**
 * Reference data saved on the phone. Re-renders automatically when a sync replaces it.
 * `loaded` is false only for the first instant while IndexedDB is being read.
 */
export function useReference() {
  const data = useLiveQuery(async () => {
    const [meta, barangays, facilities, hotlines] = await Promise.all([
      db.meta.get('reference'),
      db.barangays.orderBy('name').toArray(),
      db.facilities.toArray(),
      db.hotlines.toArray(),
    ]);
    return { meta, barangays, facilities, hotlines };
  });
  return {
    loaded: data !== undefined,
    meta: data?.meta,
    barangays: data?.barangays ?? [],
    facilities: data?.facilities ?? [],
    hotlines: data?.hotlines ?? [],
  };
}

/**
 * The Refresh button. `failed` lasts only as long as the information it failed to replace: when a
 * newer copy arrives by itself, "could not update" is no longer true.
 */
export function useRefresh(meta: MetaRecord | undefined) {
  const fetchedAt = meta?.fetchedAt ?? 0;
  const [busy, setBusy] = useState(false);
  const [failedOn, setFailedOn] = useState<number | null>(null);

  async function refresh() {
    setBusy(true);
    const result = await refreshReference({ force: true });
    setFailedOn(result === 'failed' ? fetchedAt : null);
    setBusy(false);
  }

  return { refresh, busy, failed: failedOn === fetchedAt };
}

/**
 * The current time, updated every `intervalMs` — keeps "5 minutes ago" labels honest. Also draws
 * the screen again when the server's answer shows that this phone's clock is wrong (serverNow).
 */
export function useNow(intervalMs = 60_000): number {
  useSyncExternalStore(subscribeClock, clockOffset);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
