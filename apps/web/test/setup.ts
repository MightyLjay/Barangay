import 'fake-indexeddb/auto'; // the phone's storage, in memory
import { afterEach, beforeEach, vi } from 'vitest';
import { db } from '../src/lib/db';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
