import { eq } from 'drizzle-orm';
import { loadEnv, type Env } from './env';
import { createDatabase } from './db/client';
import { describeError } from './db/errors';
import { seedDemoData } from './db/seed';
import { organizations } from './db/schema';
import { createApp } from './app';
import { BootstrapCache } from './cache';
import type { AppContext } from './context';
import { startKeepAwake } from './demo/keep-awake';
import { resetDemoIfDue } from './demo/reset';
import { nextDemoReset } from './demo/schedule';
import { createStaffPush } from './push/service';
import { createSmsProviders } from './sms/providers';
import { startSmsWorker } from './sms/queue';

let env: Env;
try {
  env = loadEnv();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const database = await createDatabase({
  databaseUrl: env.DATABASE_URL,
  pgliteDir: env.DATABASE_URL ? undefined : env.PGLITE_DIR,
});
await database.migrate(); // applies any new files in apps/api/drizzle/ — safe to run every start
console.log(
  `Database: ${database.kind === 'pglite' ? `PGlite (${env.PGLITE_DIR})` : 'PostgreSQL'}`,
);

// Public demo: build the fictional municipality, or rebuild it if the daily reset is due. If the
// activity fails half-way the organization is dated back, and the timer below tries again in 10
// minutes; crashing here would only make the host restart and rebuild in a loop. (With no
// organization at all, the check after this one stops the server with a clear message.)
let demoBuildFailed = false;
if (env.DEMO_MODE) {
  try {
    await resetDemoIfDue(database.db, console.log);
  } catch (error) {
    demoBuildFailed = true;
    console.error('Demo build failed; trying again in 10 minutes:', describeError(error));
  }
}

// In development, create the demo organization on first run so `npm run dev` just works.
if (env.NODE_ENV === 'development' && !env.DEMO_MODE) {
  await seedDemoData(database.db, {
    orgSlug: env.DEFAULT_ORG_SLUG,
    adminEmail: env.SEED_ADMIN_EMAIL,
    adminPassword: env.SEED_ADMIN_PASSWORD,
    responderEmail: env.SEED_RESPONDER_EMAIL,
    responderPassword: env.SEED_RESPONDER_PASSWORD,
    log: console.log,
  });
}

async function findOrganization() {
  const [row] = await database.db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, env.DEFAULT_ORG_SLUG));
  return row ?? null;
}
const org = await findOrganization();
if (!org) {
  console.error(
    `Organization "${env.DEFAULT_ORG_SLUG}" does not exist. Create it first ` +
      '(a real deployment: npm run db:setup -w @barangay/api, see docs/DEPLOYMENT.md; ' +
      'development: npm run db:seed -w @barangay/api).',
  );
  process.exit(1);
}

const ctx: AppContext = {
  env,
  db: database.db,
  defaultOrgId: org.id,
  push: await createStaffPush(database.db, {
    demo: env.DEMO_MODE,
    contact: env.CORS_ORIGINS.find((origin) => origin.startsWith('https://')),
  }),
};
const bootstrapCache = new BootstrapCache();
const app = createApp(ctx, bootstrapCache);

// Sends queued texts (replies, alerts) through the configured providers. It reads the database
// only while the API is in use or texts are waiting, so an idle server lets the database sleep.
const smsProviders = createSmsProviders(env);
// Short on purpose: texts a request queues are sent within seconds, and retries keep the worker
// going on their own. Each minute of polling keeps the database awake (and billed) a minute more.
const IDLE_AFTER_MS = 60_000;
const smsWorker = startSmsWorker(database.db, smsProviders, {
  isBusy: () => Date.now() - (ctx.lastRequestAt ?? 0) < IDLE_AFTER_MS,
});

// Public demo: sleep until the next 3:00 AM reset (a free host asleep at that time rebuilds when it
// wakes up, above). Checking more often would wake the free database for nothing. After a failed
// build, try again in 10 minutes.
if (env.DEMO_MODE) {
  const RETRY_MS = 10 * 60_000;
  const untilNextReset = () => nextDemoReset(new Date()).getTime() - Date.now() + 5_000;
  const schedule = (delayMs: number) => {
    const timer = setTimeout(() => {
      let failed = false;
      let stayClosed = false;
      resetDemoIfDue(database.db, console.log, () => {
        ctx.resetting = true;
      })
        .then((reset) => {
          if (!reset) return;
          ctx.defaultOrgId = reset.orgId;
          bootstrapCache.invalidate(reset.orgId);
          smsWorker.wake(); // the rebuilt activity queued its replies and alert
        })
        .catch(async (error: unknown) => {
          failed = true;
          console.error('Demo reset failed; trying again in 10 minutes:', describeError(error));
          // Without its organization the demo would refuse what phones send, for good. Keep
          // answering "try again shortly" until the retry has built it.
          stayClosed = !(await findOrganization().catch(() => null));
        })
        .finally(() => {
          ctx.resetting = stayClosed;
          schedule(failed ? RETRY_MS : untilNextReset());
        });
    }, delayMs);
    timer.unref();
  };
  schedule(demoBuildFailed ? RETRY_MS : untilNextReset());

  // Only when asked for: stay awake while people may visit, never at night (demo/keep-awake.ts).
  if (env.DEMO_KEEP_AWAKE && env.RENDER_EXTERNAL_URL) startKeepAwake(env.RENDER_EXTERNAL_URL);
}

console.log(`SMS: replies via ${env.SMS_PROVIDER}, bulk via ${env.SMS_BULK_PROVIDER}`);

const server = app.listen(env.PORT, (error) => {
  if (error) {
    console.error(`Could not start on port ${env.PORT}:`, error.message);
    process.exit(1);
  }
  console.log(`API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

// Hosts send SIGTERM when redeploying: stop taking new requests, finish current ones, close the DB.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    smsWorker.stop();
    server.close(async () => {
      await database.close();
      process.exit(0);
    });
  });
}
