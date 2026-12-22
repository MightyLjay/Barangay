import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { count, eq, sql } from 'drizzle-orm';
import { createApp } from '../src/app';
import { createDatabase, type Database } from '../src/db/client';
import {
  auditLogs,
  broadcasts,
  checkIns,
  helpRequests,
  organizations,
  residents,
  smsMessages,
  users,
} from '../src/db/schema';
import { isDemoDaytime, startKeepAwake } from '../src/demo/keep-awake';
import { resetDemo, resetDemoIfDue } from '../src/demo/reset';
import { demoNeedsReset, lastDemoReset, nextDemoReset } from '../src/demo/schedule';
import { parseEnv } from '../src/env';
import { startTestApp, type TestApp } from './helpers';

describe('demo reset schedule (3:00 AM Manila = 19:00 UTC)', () => {
  it('uses today 19:00 UTC once it has passed, otherwise yesterday', () => {
    expect(lastDemoReset(new Date('2026-12-08T20:00:00Z')).toISOString()).toBe(
      '2026-12-08T19:00:00.000Z',
    );
    expect(lastDemoReset(new Date('2026-12-08T18:59:00Z')).toISOString()).toBe(
      '2026-12-07T19:00:00.000Z',
    );
  });

  it('sleeps until the next 3:00 AM Manila, today or tomorrow', () => {
    expect(nextDemoReset(new Date('2026-12-08T18:59:00Z')).toISOString()).toBe(
      '2026-12-08T19:00:00.000Z',
    );
    expect(nextDemoReset(new Date('2026-12-08T19:00:00Z')).toISOString()).toBe(
      '2026-12-09T19:00:00.000Z',
    );
    // Month and year boundaries.
    expect(nextDemoReset(new Date('2026-12-31T20:00:00Z')).toISOString()).toBe(
      '2027-01-01T19:00:00.000Z',
    );
  });

  it('resets data made before the last reset time, and never-made data', () => {
    const now = new Date('2026-12-08T20:00:00Z');
    expect(demoNeedsReset(null, now)).toBe(true);
    expect(demoNeedsReset(new Date('2026-12-08T18:00:00Z'), now)).toBe(true);
    expect(demoNeedsReset(new Date('2026-12-08T19:30:00Z'), now)).toBe(false);
  });
});

describe('keeping the demo awake on a free host', () => {
  afterEach(() => vi.useRealTimers());

  it('counts 7:00 AM to 11:00 PM in Manila as daytime', () => {
    expect(isDemoDaytime(new Date('2026-12-21T22:59:00Z'))).toBe(false); // 6:59 AM
    expect(isDemoDaytime(new Date('2026-12-21T23:00:00Z'))).toBe(true); // 7:00 AM
    expect(isDemoDaytime(new Date('2026-12-22T14:59:00Z'))).toBe(true); // 10:59 PM
    expect(isDemoDaytime(new Date('2026-12-22T15:00:00Z'))).toBe(false); // 11:00 PM
  });

  it('visits its own /health every 10 minutes in the daytime, and lets the host sleep at night', async () => {
    vi.useFakeTimers();
    const visits: string[] = [];
    let now = new Date('2026-12-22T14:35:00Z'); // 10:35 PM
    const stop = startKeepAwake('https://demo.example.test/', {
      visit: (url) => {
        visits.push(url);
        return visits.length === 1 ? Promise.reject(new Error('no answer')) : Promise.resolve();
      },
      now: () => now,
    });
    await vi.advanceTimersByTimeAsync(20 * 60_000); // one failed visit doesn't stop the next
    expect(visits).toEqual([
      'https://demo.example.test/api/v1/health',
      'https://demo.example.test/api/v1/health',
    ]);
    now = new Date('2026-12-22T15:05:00Z'); // 11:05 PM
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(visits).toHaveLength(2);
    stop();
  });
});

describe('demo data', () => {
  let database: Database;
  beforeAll(async () => {
    database = await createDatabase({});
    await database.migrate();
  });
  afterAll(() => database.close());

  it('builds the municipality and its activity through the real API, and rebuilds it the same', async () => {
    const first = await resetDemo(database.db);
    const totals = async () => {
      const [[h], [c], [r], [s], [b], [u]] = await Promise.all([
        database.db.select({ n: count() }).from(helpRequests),
        database.db.select({ n: count() }).from(checkIns),
        database.db.select({ n: count() }).from(residents),
        database.db.select({ n: count() }).from(smsMessages),
        database.db.select({ n: count() }).from(broadcasts),
        database.db.select({ n: count() }).from(users),
      ]);
      return {
        help: h!.n,
        checkIns: c!.n,
        residents: r!.n,
        texts: s!.n,
        alerts: b!.n,
        staff: u!.n,
      };
    };
    const before = await totals();
    expect(before.help).toBeGreaterThanOrEqual(10); // 9 from the app, 1 by text
    expect(before.checkIns).toBeGreaterThan(15);
    expect(before.texts).toBeGreaterThan(5); // texts in and replies out
    expect(before.alerts).toBe(1);
    expect(before.staff).toBe(2);

    // Requests are spread over the statuses, as they would be a few hours into a typhoon.
    const statuses = await database.db.select({ status: helpRequests.status }).from(helpRequests);
    const seen = new Set(statuses.map((row) => row.status));
    for (const status of ['new', 'acknowledged', 'en_route', 'resolved']) {
      expect(seen).toContain(status);
    }

    // A reset gives the same picture and the same organization id (residents' phones keep working).
    const second = await resetDemo(database.db);
    expect(second.orgId).toBe(first.orgId);
    expect(await totals()).toEqual(before);

    // The audit log's append-only guard is back on after the reset.
    await expect(database.db.execute(sql`TRUNCATE TABLE audit_logs CASCADE`)).rejects.toThrow();
    await expect(database.db.delete(auditLogs)).rejects.toThrow();
  });

  it('does not reset fresh data, but does once it is older than the last reset time', async () => {
    expect(await resetDemoIfDue(database.db)).toBeNull();
    await database.db
      .update(organizations)
      .set({ createdAt: new Date(Date.now() - 2 * 86_400_000) })
      .where(eq(organizations.slug, 'demo'));
    expect(await resetDemoIfDue(database.db)).not.toBeNull();
  });

  it('refuses to wipe a database that holds a real organization', async () => {
    await database.db
      .insert(organizations)
      .values({ slug: 'san-isidro', name: 'Real LGU', type: 'lgu' });
    await expect(resetDemo(database.db)).rejects.toThrow(/refuses to reset/);
    const [left] = await database.db.select({ n: count() }).from(helpRequests);
    expect(left!.n).toBeGreaterThan(0); // nothing was deleted
  });
});

describe('demo settings', () => {
  it('only runs with texts kept on the server and the demo organization', () => {
    expect(() =>
      parseEnv({ DEMO_MODE: 'true', SMS_PROVIDER: 'semaphore', SEMAPHORE_API_KEY: 'x' }),
    ).toThrow(/console/);
    expect(() => parseEnv({ DEMO_MODE: 'true', DEFAULT_ORG_SLUG: 'san-isidro' })).toThrow(/demo/);
    expect(parseEnv({ DEMO_MODE: 'false' }).DEMO_MODE).toBe(false);
    expect(parseEnv({}).DEMO_MODE).toBe(false);
    // A blank line in .env (`DEMO_MODE=`) means "not set", not "invalid".
    expect(parseEnv({ DEMO_MODE: '', PORT: ' ', SESSION_TTL_DAYS: '' })).toMatchObject({
      DEMO_MODE: false,
      PORT: 3000,
      SESSION_TTL_DAYS: 14,
    });
  });
});

describe('demo mode on the API', () => {
  let demo: TestApp;
  let normal: TestApp;
  beforeAll(async () => {
    demo = await startTestApp({ DEMO_MODE: 'true' });
    normal = await startTestApp();
  });
  afterAll(async () => {
    await demo.close();
    await normal.close();
  });

  it('matches the built-in copy the web app shows while the server starts', async () => {
    // Out of date? `npx vitest run test/demo.test.ts -u` in apps/api writes it again.
    const database = await createDatabase({});
    try {
      await database.migrate();
      const { orgId } = await resetDemo(database.db);
      const [org] = await database.db.select().from(organizations);
      const madeAt = org!.createdAt.getTime();
      const env = parseEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
      const server = createApp({ env, db: database.db, defaultOrgId: orgId }).listen(0);
      await once(server, 'listening');
      const { port } = server.address() as AddressInfo;
      const data = await (await fetch(`http://127.0.0.1:${port}/api/v1/bootstrap`)).json();
      server.close();
      // Times as whole minutes from when the demo was made, so every run writes the same file.
      const json = JSON.stringify(
        data,
        (_key, value: unknown) =>
          typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value)
            ? new Date(
                Date.UTC(2000, 0, 1) + Math.round((Date.parse(value) - madeAt) / 60_000) * 60_000,
              ).toISOString()
            : value,
        2,
      );
      await expect(`${json}\n`).toMatchFileSnapshot('../../web/src/showcase/demo-copy.json');
    } finally {
      await database.close();
    }
  });

  it('tells phones it is a demo', async () => {
    expect((await demo.call('GET', '/bootstrap')).body.demo).toBe(true);
    expect((await normal.call('GET', '/bootstrap')).body.demo).toBe(false);
  });

  it('signs in as the demo admin or responder without a password', async () => {
    for (const role of ['admin', 'responder'] as const) {
      const res = await demo.call('POST', '/auth/demo', { body: { role } });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe(role);
      const me = await demo.call('GET', '/auth/me', { token: res.body.token });
      expect(me.status).toBe(200);
    }
    expect((await demo.call('POST', '/auth/demo', { body: { role: 'owner' } })).status).toBe(400);
  });

  it('never shows visitors each other’s IP addresses in the audit log', async () => {
    const { token } = (await demo.call('POST', '/auth/demo', { body: { role: 'admin' } })).body;
    const log = await demo.call('GET', '/audit-logs', { token });
    expect(log.status).toBe(200);
    expect(log.body.length).toBeGreaterThan(0);
    expect(log.body.every((entry: { ip: string | null }) => entry.ip === null)).toBe(true);
    // Odd paging values fall back instead of failing.
    expect((await demo.call('GET', '/audit-logs?limit=1.5&before=-2', { token })).status).toBe(200);
  });

  it('answers "try again shortly" while the nightly reset rebuilds the data', async () => {
    demo.ctx.resetting = true;
    try {
      const res = await demo.call('GET', '/bootstrap');
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('resetting');
      expect((await demo.call('GET', '/health')).status).toBe(200);
    } finally {
      demo.ctx.resetting = false;
    }
    expect((await demo.call('GET', '/bootstrap')).status).toBe(200);
  });

  it('has no password-free sign-in outside the demo', async () => {
    const res = await normal.call('POST', '/auth/demo', { body: { role: 'admin' } });
    expect(res.status).toBe(404);
  });

  it('keeps staff accounts and organization details as they are', async () => {
    const { token } = (await demo.call('POST', '/auth/demo', { body: { role: 'admin' } })).body;
    const newUser = await demo.call('POST', '/users', {
      token,
      body: {
        name: 'Visitor',
        email: 'visitor@demo.local',
        role: 'admin',
        password: 'long-enough-1',
      },
    });
    expect(newUser.status).toBe(403);
    expect(newUser.body.error).toBe('demo_locked');
    const org = await demo.call('PATCH', '/organization', { token, body: { name: 'Renamed' } });
    expect(org.body.error).toBe('demo_locked');

    // Everything else works as usual, e.g. the text simulator for trying SMS commands.
    const text = await demo.call('POST', '/sms/simulate', {
      token,
      body: { from: '09170000299', message: 'EVAC Poblacion' },
    });
    expect(text.status).toBe(200);
  });
});
