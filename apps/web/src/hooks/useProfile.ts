import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';

/**
 * The person registered on this phone, if any. `loaded` is false while IndexedDB is read;
 * `noStorage` means it can't be read at all (the phone's storage is full or blocked).
 */
export function useProfile() {
  const result = useLiveQuery(async () => {
    try {
      return { profile: await db.profile.get('me'), noStorage: false };
    } catch {
      return { profile: undefined, noStorage: true };
    }
  });
  return {
    loaded: result !== undefined,
    profile: result?.profile,
    noStorage: result?.noStorage ?? false,
  };
}

/** How many queued actions are still waiting to be sent, and since when. */
export function usePendingOutbox() {
  return (
    useLiveQuery(async () => {
      const pending = await db.outbox.where('state').equals('pending').sortBy('createdAt');
      return { count: pending.length, oldest: pending[0]?.createdAt ?? null };
    }) ?? { count: 0, oldest: null }
  );
}
