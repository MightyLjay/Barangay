import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { helpRequests } from '../src/db/schema';
import { createOrganization } from '../src/db/setup';
import { parseEnv } from '../src/env';
import { describeError } from '../src/db/errors';
import { ADMIN, startTestApp, type TestApp } from './helpers';

let t: TestApp;
let admin: string;
beforeAll(async () => {
  t = await startTestApp();
  admin = await t.login(ADMIN);
});
afterAll(() => t.close());

const newDevice = () => {
  const id = randomUUID();
  return { id, token: `${id}.${randomBytes(32).toString('base64url')}` };
};
const helpOp = (over: Record<string, unknown> = {}) => ({
  opId: randomUUID(),
  type: 'help_request.create',
  data: {
    id: randomUUID(),
    type: 'rescue',
    peopleCount: 2,
    barangayId: 1,
    landmark: 'Blue gate',
    lat: null,
    lng: null,
    accuracyM: null,
    notes: null,
    reporterName: null,
    reporterPhone: null,
    at: new Date().toISOString(),
    ...over,
  },
});

describe('values the database cannot store', () => {
  it('refuses only that request, not the ones sent with it', async () => {
    const good = helpOp();
    const push = await t.call('POST', '/sync/push', {
      device: newDevice().token,
      body: {
        ops: [
          helpOp({ barangayId: 9_999_999_999 }),
          helpOp({ at: '0000-01-01T00:00:00.000Z' }),
          good,
        ],
      },
    });
    expect(push.status).toBe(200);
    const statuses = push.body.results.map((r: { status: string }) => r.status);
    expect(statuses[0]).toBe('rejected');
    expect(statuses[2]).toBe('applied');
  });

  it('drops an invisible NUL character instead of refusing the text around it', async () => {
    const op = helpOp({ notes: 'two\u0000 children' });
    const push = await t.call('POST', '/sync/push', {
      device: newDevice().token,
      body: { ops: [op] },
    });
    expect(push.body.results[0].status).toBe('applied');
    const [row] = await t.db.select().from(helpRequests).where(eq(helpRequests.id, op.data.id));
    expect(row!.notes).toBe('two children');
  });

  it('answers 4xx, not 500, to ids and cursors that cannot exist', async () => {
    for (const [method, path, token] of [
      ['GET', '/bootstrap?org=%00', undefined],
      ['POST', '/broadcasts/99999999999/withdraw', admin],
      ['GET', '/dashboard/summary?incidentId=99999999999', admin],
      ['GET', `/help-requests?since=2026~all~${randomUUID()}`, admin],
    ] as const) {
      const res = await t.call(method, path, { token });
      expect([path, res.status < 500]).toEqual([path, true]);
    }
  });
});

describe('server log', () => {
  it('names the failed query but never the values in it', () => {
    const failed = Object.assign(new Error('Failed query: insert …\nparams: Maria Santos'), {
      query: 'insert into "residents" values ($1, $2)',
      params: ['Maria Santos', '+639175550199'],
      cause: Object.assign(new Error('null value in column "org_id"'), {
        code: '23502',
        detail: 'Failing row contains (Maria Santos, +639175550199)',
      }),
    });
    const line = describeError(new Error('outer', { cause: failed }));
    expect(line).toContain('insert into "residents"');
    expect(line).toContain('23502');
    expect(line).not.toMatch(/Maria|63917/);
    // Postgres quotes the value itself in "invalid input syntax" messages (class 22).
    const invalid = Object.assign(new Error('Failed query'), {
      query: 'select 1',
      params: [],
      cause: Object.assign(new Error('invalid input syntax for type integer: "Maria"'), {
        code: '22P02',
      }),
    });
    expect(describeError(invalid)).not.toContain('Maria');
    // A note can have a line that looks like part of an error's trace.
    const pasted = Object.assign(
      new Error('Failed query\nparams: Bahay\n    at 12 Rizal St, +6391'),
      {
        query: 'insert into "help_requests"',
      },
    );
    expect(describeError(pasted)).not.toContain('Rizal');
    expect(describeError(pasted)).toContain('hardening.test');
  });

  it('is what an unexpected failure prints', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const execute = vi.spyOn(t.db, 'select').mockImplementationOnce(() => {
      throw Object.assign(new Error('Failed query\nparams: secret-value'), {
        query: 'select "users"',
        params: ['secret-value'],
      });
    });
    const res = await t.call('POST', '/auth/login', { body: ADMIN });
    execute.mockRestore();
    expect(res.status).toBe(500);
    expect(JSON.stringify(log.mock.calls)).toContain('select');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-value');
    log.mockRestore();
  });
});

it('a value the database refuses is answered as the sender’s mistake, and still logged', async () => {
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const select = vi.spyOn(t.db, 'select').mockImplementationOnce(() => {
    throw Object.assign(new Error('Failed query'), {
      query: 'select 1 / 0',
      cause: Object.assign(new Error('division by zero'), { code: '22012' }),
    });
  });
  const res = await t.call('POST', '/auth/login', { body: ADMIN });
  select.mockRestore();
  expect(res.status).toBe(400);
  expect(JSON.stringify(log.mock.calls)).toContain('select 1 / 0');
  log.mockRestore();
});

describe('sign-in limit', () => {
  it('counts wrong passwords, not the staff signing in at the start of a shift', async () => {
    const app = await startTestApp({ NODE_ENV: 'development' });
    try {
      const signIn = (password: string) =>
        app.call('POST', '/auth/login', { body: { ...ADMIN, password } });
      for (let i = 0; i < 22; i++) expect((await signIn(ADMIN.password)).status).toBe(200);
      const wrong: number[] = [];
      for (let i = 0; i < 21; i++) wrong.push((await signIn('wrong-password')).status);
      expect(wrong.slice(0, 20)).toEqual(Array(20).fill(401));
      expect(wrong[20]).toBe(429);
    } finally {
      await app.close();
    }
  });
});

describe('settings that could lose or expose real data', () => {
  it('keeps the name "demo" for the demo, whose data is wiped every night', async () => {
    await expect(
      createOrganization(t.db, {
        slug: 'demo',
        name: 'Municipality of San Isidro MDRRMO',
        adminName: 'First Admin',
        adminEmail: 'first@example.org',
      }),
    ).rejects.toThrow(/demo/);
  });

  it('needs a webhook secret with a real SMS provider, whatever NODE_ENV says', () => {
    const gateway = {
      SMS_PROVIDER: 'android-gateway',
      SMS_GATEWAY_LOGIN: 'user',
      SMS_GATEWAY_PASSWORD: 'secret',
    };
    expect(() => parseEnv({ ...gateway, NODE_ENV: 'development' })).toThrow(/SMS_WEBHOOK/);
    expect(() =>
      parseEnv({ ...gateway, NODE_ENV: 'development', SMS_WEBHOOK_TOKEN: 'x'.repeat(24) }),
    ).not.toThrow();
  });
});

describe('a flood of requests', () => {
  it('never pushes the longest-waiting one off the staff list', async () => {
    const oldest = helpOp();
    await t.call('POST', '/sync/push', { device: newDevice().token, body: { ops: [oldest] } });
    await t.db.execute(sql`
      insert into help_requests (id, org_id, type, people_count, barangay_id, source, client_created_at, received_at, updated_at)
      select gen_random_uuid(), ${t.orgId}, 'rescue', 1, 1, 'app', now(), now() + interval '1 minute', now() + interval '1 minute'
      from generate_series(1, 5000)`);
    const list = await t.call('GET', '/help-requests', { token: admin });
    expect(list.body.items.some((r: { id: string }) => r.id === oldest.data.id)).toBe(true);
  }, 60_000);
});
