import type { Env } from './env';
import type { Db } from './db/client';
import type { StaffPush } from './push/service';

/** Everything a route needs, passed in explicitly (no globals) so tests can build their own. */
export type AppContext = {
  env: Env;
  db: Db;
  /** The organization residents belong to in Phase 1 (single tenant). */
  defaultOrgId: number;
  /** Public demo: true while the nightly reset rebuilds the data; the API answers 503 meanwhile. */
  resetting?: boolean;
  /** When the API last answered a request other than /health (ms since epoch). */
  lastRequestAt?: number;
  /** Notifications for responders whose app is closed. Without it, nobody is notified. */
  push?: StaffPush;
};
