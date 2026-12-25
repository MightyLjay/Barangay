import { eq, getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { seedDemoData } from '../db/seed';
import { DEMO_ORG_SLUG } from '../env';
import { createDemoActivity } from './activity';
import { demoNeedsReset } from './schedule';

/**
 * Every table the app owns (not Drizzle's own migrations table), except the key for notifications:
 * it holds nothing a visitor made, and browsers remember it.
 */
const APP_TABLES = (Object.values(schema) as unknown[])
  .filter((value): value is PgTable => is(value, PgTable) && value !== schema.pushKeys)
  .map((table) => `"${getTableName(table)}"`);

/**
 * Wipes the database and builds the demo again: the fictional municipality, its staff, and a few
 * hours of activity. Refuses to touch a database that holds any other organization, so turning on
 * DEMO_MODE by mistake can't erase a real LGU's data.
 */
export async function resetDemo(db: Db, log: (message: string) => void = () => {}) {
  const orgs = await db.select({ slug: schema.organizations.slug }).from(schema.organizations);
  const foreign = orgs.find((org) => org.slug !== DEMO_ORG_SLUG);
  if (foreign) {
    throw new Error(
      `DEMO_MODE refuses to reset: this database holds the organization "${foreign.slug}". ` +
        'Use an empty database for the demo.',
    );
  }

  // The audit log is append-only (migration 0001): a trigger refuses TRUNCATE. The demo's log
  // holds only visitors' clicks on fictional data, so for this one statement the TRUNCATE guard
  // is lifted and put back in the same transaction; a failure rolls both back. The guard against
  // UPDATE and DELETE is never touched. RESTART IDENTITY: the demo organization keeps its id.
  await db.transaction(async (tx) => {
    await tx.execute(sql`ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_truncate`);
    await tx.execute(sql.raw(`TRUNCATE TABLE ${APP_TABLES.join(', ')} RESTART IDENTITY CASCADE`));
    await tx.execute(sql`ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_truncate`);
  });
  // Nobody signs in with a password in the demo (one-click sign-in), so these stay random.
  const { orgId } = await seedDemoData(db, { orgSlug: DEMO_ORG_SLUG });
  try {
    await createDemoActivity(db, orgId);
  } catch (error) {
    // A half-built demo must not count as today's reset: date the organization back so the next
    // check (at most 10 minutes away) builds it again.
    await db
      .update(schema.organizations)
      .set({ createdAt: new Date(0) })
      .where(eq(schema.organizations.id, orgId));
    throw error;
  }
  log('Demo: data reset (fictional municipality and a few hours of activity).');
  return { orgId };
}

/**
 * Resets when the demo data is missing or older than the last 3:00 AM (Manila) reset time.
 * `onStart` runs just before the wipe (the server then answers "try again shortly").
 */
export async function resetDemoIfDue(
  db: Db,
  log?: (message: string) => void,
  onStart?: () => void,
) {
  const orgs = await db
    .select({ slug: schema.organizations.slug, createdAt: schema.organizations.createdAt })
    .from(schema.organizations);
  const demo = orgs.find((org) => org.slug === DEMO_ORG_SLUG);
  if (orgs.length > 0 && !demoNeedsReset(demo?.createdAt ?? null)) return null;
  onStart?.();
  return resetDemo(db, log);
}
