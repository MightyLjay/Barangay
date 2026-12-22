import { BootstrapResponseSchema } from '@barangay/shared';
import { db } from '../lib/db';
import copy from './demo-copy.json';

/**
 * The public demo's API sleeps on its free plan and takes up to a minute to start. Until it answers,
 * a first visitor sees this copy of the demo's data (centers, hotlines, the alert), labelled as a
 * copy. It works like data saved on the phone, and the ids are the server's own: the demo is rebuilt
 * with the same ones every night. So a help request sent meanwhile waits and then goes out.
 *
 * demo-copy.json is written by the API tests from the real demo ("built-in copy" in demo.test.ts),
 * which fail when the two differ. Its times count from COPY_MADE_AT and are moved to now.
 */
const COPY_MADE_AT = Date.parse('2000-01-01T00:00:00.000Z');
const ISO_TIME = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;

function moveTimes(value: unknown, byMs: number): unknown {
  if (typeof value === 'string' && ISO_TIME.test(value)) {
    return new Date(Date.parse(value) + byMs).toISOString();
  }
  if (Array.isArray(value)) return value.map((item) => moveTimes(item, byMs));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, moveTimes(item, byMs)]),
    );
  }
  return value;
}

/** Saves the copy as this phone's data, unless the server (now or on an earlier visit) got there. */
export async function showDemoCopy(now = Date.now()): Promise<boolean> {
  const data = BootstrapResponseSchema.parse(moveTimes(copy, now - COPY_MADE_AT));
  return db.transaction('rw', [db.meta, db.barangays, db.facilities, db.hotlines], async () => {
    if (await db.meta.get('reference')) return false;
    await Promise.all([
      db.barangays.bulkPut(data.barangays),
      db.facilities.bulkPut(data.facilities),
      db.hotlines.bulkPut(data.hotlines),
      db.meta.put({
        key: 'reference',
        org: data.org,
        incident: data.incident,
        alerts: data.alerts,
        demo: data.demo,
        copy: true,
        fetchedAt: now,
      }),
    ]);
    return true;
  });
}
