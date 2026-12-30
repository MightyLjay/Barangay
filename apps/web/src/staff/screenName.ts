import { useEffect, useSyncExternalStore } from 'react';

let name = '';
const listeners = new Set<() => void>();

function rename(next: string) {
  name = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The open staff screen says what it is called; NewRequestAlert writes it on the browser's tab. */
export function useNameScreen(title: string) {
  useEffect(() => {
    rename(title);
    return () => rename('');
  }, [title]);
}

export const useScreenName = () => useSyncExternalStore(subscribe, () => name);
