import { useSyncExternalStore } from 'react';
import type { HelpRequestType } from '@barangay/shared';

/** Rows drawn at a time: hundreds of them freeze a cheap phone. */
export const PAGE = 100;

type ListView = {
  tab: 'open' | 'closed';
  type: HelpRequestType | '';
  barangayId: number | '';
  limit: number;
};

const EVERYTHING: ListView = { tab: 'open', type: '', barangayId: '', limit: PAGE };

/**
 * What the request list shows. Kept while someone looks at a request and comes back; another
 * sign-in starts over.
 */
let last = { token: '', view: EVERYTHING };
const listeners = new Set<() => void>();

function change(next: typeof last) {
  last = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The list shows everything: after any other screen, and when a notification opens it. A forgotten
 * filter must not hide a request.
 */
export const forgetListView = () => change({ token: '', view: EVERYTHING });

export function useListView(token = ''): [ListView, (part: Partial<ListView>) => void] {
  const current = useSyncExternalStore(subscribe, () => last);
  const view = current.token === token ? current.view : EVERYTHING;
  // Another list starts at its top; "Show more" gives its own limit.
  return [view, (part) => change({ token, view: { ...view, limit: PAGE, ...part } })];
}
