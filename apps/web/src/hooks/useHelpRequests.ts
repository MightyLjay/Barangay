import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { isActive, requestsForHome } from '../lib/help';

/** Requests for help made on this phone that are still open, newest first. */
export function useOpenHelpRequests() {
  return (
    useLiveQuery(async () => {
      const all = await db.helpRequests.orderBy('createdAt').reverse().toArray();
      return all.filter(isActive);
    }) ?? []
  );
}

/** The ones Home shows: also a refused one, for a while (see requestsForHome). */
export function useHomeHelpRequests() {
  return useLiveQuery(async () => requestsForHome(await db.helpRequests.toArray())) ?? [];
}

/** One request, or null once loaded if it isn't on this phone. */
export function useHelpRequest(id: string | undefined) {
  const result = useLiveQuery(
    async () => ({ request: id ? ((await db.helpRequests.get(id)) ?? null) : null }),
    [id],
  );
  return { loaded: result !== undefined, request: result?.request ?? null };
}
