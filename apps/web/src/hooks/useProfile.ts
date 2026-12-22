import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';

/**
 * The person registered on this phone, if any.
 * - `loaded` is false while IndexedDB is read.
 * - `hasDevice`: this phone has registered or asked for help, so the server may know it.
 * - `noStorage`: IndexedDB can't be read at all (the phone's storage is full or blocked).
 */
export function useProfile() {
  const result = useLiveQuery(async () => {
    try {
      const [profile, device] = await Promise.all([db.profile.get('me'), db.device.get('me')]);
      return { profile, hasDevice: Boolean(device), noStorage: false };
    } catch {
      return { profile: undefined, hasDevice: false, noStorage: true };
    }
  });
  return {
    loaded: result !== undefined,
    profile: result?.profile,
    hasDevice: result?.hasDevice ?? false,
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
