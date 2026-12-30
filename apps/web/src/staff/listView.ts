import { useState } from 'react';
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

/** After any other screen the list shows everything: a forgotten filter must not hide a request. */
export function forgetListView() {
  last = { token: '', view: EVERYTHING };
}

export function useListView(token = ''): [ListView, (change: Partial<ListView>) => void] {
  const [current, setCurrent] = useState(last);
  const view = current.token === token ? current.view : EVERYTHING;
  function show(change: Partial<ListView>) {
    // Another list starts at its top; "Show more" gives its own limit.
    last = { token, view: { ...view, limit: PAGE, ...change } };
    setCurrent(last);
  }
  return [view, show];
}
