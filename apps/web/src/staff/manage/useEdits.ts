import { useState } from 'react';
import { onlyChanges } from '../../lib/admin';

/**
 * A form over something other admins can change too. Only what this person changed is kept apart;
 * every other field follows the server's copy, also when a newer one arrives while they type.
 */
export function useEdits<T extends object>(server: T) {
  const [edits, setEdits] = useState<Partial<T>>({});
  return {
    form: { ...server, ...edits },
    edit: (patch: Partial<T>) => setEdits(onlyChanges({ ...edits, ...patch } as T, server) ?? {}),
    /** After a save, once the server's copy has the changes. */
    clear: () => setEdits({}),
  };
}
