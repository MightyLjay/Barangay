import 'fake-indexeddb/auto'; // the phone's storage, in memory
import { afterEach, beforeEach, vi } from 'vitest';
import { noteServerTime } from '../src/lib/clock';
import { db } from '../src/lib/db';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});
afterEach(() => {
  vi.useRealTimers();
  noteServerTime(new Date().toISOString(), Date.now()); // this phone's clock is right again
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
