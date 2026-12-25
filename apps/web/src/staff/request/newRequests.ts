import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { StaffEventInput } from '@barangay/shared';
import { useConnectivity } from '../../hooks/useConnectivity';
import { db } from '../../lib/db';
import { playSound } from '../../lib/sound';
import { refreshStaffList, wasLoggedHere } from '../../lib/staff';
import { effectiveStatus } from '../StatusBadge';
import { byUrgency } from '../order';

const POLL_MS = 30_000;
/**
 * The public demo's free server and database go to sleep when nobody asks them anything. A tab
 * somebody forgot must not keep them awake (their hours are limited).
 */
const DEMO_HIDDEN_MS = 15 * 60_000;

/**
 * Keeps the request list up to date while a staff screen is open, also behind another tab: that
 * is when the count on the tab and the sound matter. Every try is made whatever the app believes
 * about the signal, because it doesn't check for signal while hidden.
 */
function useListRefresh(enabled: boolean, demo: boolean, onRefreshed: () => Promise<void>) {
  const online = useConnectivity(); // back online: ask at once
  const done = useRef(onRefreshed);
  useEffect(() => {
    done.current = onRefreshed;
  });
  useEffect(() => {
    if (!enabled) return;
    const isVisible = () => document.visibilityState === 'visible';
    let hiddenSince = isVisible() ? null : Date.now();
    const refresh = () =>
      refreshStaffList()
        .then(() => done.current())
        .catch(() => {}); // no signal: the next one asks again
    const onVisibility = () => {
      hiddenSince = isVisible() ? null : Date.now();
      if (isVisible()) void refresh();
    };
    const timer = window.setInterval(() => {
      if (demo && hiddenSince !== null && Date.now() - hiddenSince > DEMO_HIDDEN_MS) return;
      void refresh();
    }, POLL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    void refresh();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react/exhaustive-effect-dependencies -- the signal is a trigger
  }, [enabled, demo, online]);
}

/** Every request on this phone, with this phone's unsent updates counted. */
async function readRequests() {
  return db.transaction('r', [db.staffRequests, db.outbox], async () => {
    const [requests, ops] = await Promise.all([db.staffRequests.toArray(), db.outbox.toArray()]);
    const events = ops
      .filter((op) => op.type === 'help_request.event' && op.state === 'pending')
      .map((op) => op.data as StaffEventInput);
    return requests.map((request) => ({
      request,
      status: effectiveStatus(
        request.status,
        events.filter((event) => event.helpRequestId === request.id).map((e) => e.toStatus),
      ),
    }));
  });
}

/**
 * The requests nobody has taken (`waiting`), and those of them that arrived while the app was open
 * (`arrived`, the most urgent first). What was on the list already when the app opened is not news, and
 * neither is a request once it has been opened (`openId`).
 */
export function useNewRequests(enabled: boolean, demo: boolean, openId: string | undefined) {
  const all = useLiveQuery(readRequests);
  const seen = useRef(new Set<string>());
  const [ready, setReady] = useState(false);
  const [news, setNews] = useState<string[]>([]);

  useListRefresh(enabled, demo, async () => {
    if (ready) return;
    for (const id of await db.staffRequests.toCollection().primaryKeys()) seen.current.add(id);
    setReady(true);
  });

  const waiting = (all ?? [])
    .filter(({ request, status }) => status === 'new' && request.duplicateOf === null)
    .sort(byUrgency)
    .map(({ request }) => request);

  useEffect(() => {
    if (!ready || !all) return;
    const fresh = all.filter(({ request }) => !seen.current.has(request.id));
    for (const { request } of fresh) seen.current.add(request.id);
    const arrived = fresh.filter(
      ({ request, status }) =>
        status === 'new' && request.duplicateOf === null && !wasLoggedHere(request.id),
    );
    if (arrived.length === 0) return;
    setNews((before) => [...before, ...arrived.map(({ request }) => request.id)]);
    playSound();
  }, [all, ready]);

  if (openId && news.includes(openId)) setNews(news.filter((id) => id !== openId));

  return {
    waiting,
    arrived: waiting.filter(({ id }) => news.includes(id)),
    hide: () => setNews([]),
  };
}
