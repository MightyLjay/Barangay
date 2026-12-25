import { randomBytes, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { helpRequestEvents, helpRequests, users } from '../src/db/schema';
import { applyStaffEvent } from '../src/help/actions';
import { helpRequestCreate } from '../src/sync/help-ops';
import { HelpRequestLimits } from '../src/sync/limits';
import { residentUpsert } from '../src/sync/resident-ops';
import type { OpContext } from '../src/sync/types';
import type { AppContext } from '../src/context';
import type { StaffPrincipal } from '../src/auth/middleware';
import { ADMIN, startTestApp, type TestApp } from './helpers';

/**
 * Two pushes from the same phone can overlap: two tabs, or a retry after 20 seconds while the
 * first one is still working on a slow server. Each request is read before the other has saved
 * anything, so these call the handlers directly to make the overlap certain.
 */
let t: TestApp;
let ctx: AppContext;
beforeAll(async () => {
  t = await startTestApp();
  ctx = { env: t.env, db: t.db, defaultOrgId: t.orgId };
});
afterAll(() => t.close());

const newClaim = () => ({ id: randomUUID(), secret: randomBytes(32).toString('base64url') });
const unknownPhone = (deviceClaim: OpContext['deviceClaim']): OpContext => ({
  ctx,
  req: {} as Request,
  staff: null,
  resident: null,
  deviceClaim,
  limits: new HelpRequestLimits(ctx.env),
});
const help = (id = randomUUID()) => ({
  id,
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
});
const profile = (id: string) => ({
  id,
  displayName: 'Maria Santos',
  phone: null,
  barangayId: 1,
  language: 'en',
  consentVersion: '2026-10-01',
  consentAt: new Date().toISOString(),
  smsAlerts: false,
  household: [{ id: randomUUID(), name: 'Ana', ageGroup: 'child' }],
});

describe('a new phone whose first pushes overlap', () => {
  it('saves both of its requests for help', async () => {
    const claim = newClaim();
    const [a, b] = [help(), help()];
    const outcomes = await Promise.all([
      helpRequestCreate(a, unknownPhone(claim)),
      helpRequestCreate(b, unknownPhone(claim)),
    ]);
    expect(outcomes.map((o) => o.status)).toEqual(['applied', 'applied']);
    const saved = await t.db
      .select({ id: helpRequests.id })
      .from(helpRequests)
      .where(eq(helpRequests.residentId, claim.id));
    expect(saved.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('is told the same request arrived, not that it was refused', async () => {
    const claim = newClaim();
    const request = help();
    const outcomes = await Promise.all([
      helpRequestCreate(request, unknownPhone(claim)),
      helpRequestCreate(request, unknownPhone(claim)),
    ]);
    expect(outcomes.map((o) => o.status).sort()).toEqual(['applied', 'duplicate']);
    // Checked before the phone was registered, looked up after: still the same phone.
    const late = await helpRequestCreate(request, unknownPhone(claim));
    expect(late.status).toBe('duplicate');
  });

  it('registers once', async () => {
    const claim = newClaim();
    const mine = profile(claim.id);
    const outcomes = await Promise.all([
      residentUpsert(mine, unknownPhone(claim)),
      residentUpsert(mine, unknownPhone(claim)),
    ]);
    expect(outcomes.map((o) => o.status)).toEqual(['applied', 'applied']);
  });

  it('is still refused when the secret is another phone’s', async () => {
    const claim = newClaim();
    const request = help();
    await helpRequestCreate(request, unknownPhone(claim));
    const thief = { id: claim.id, secret: newClaim().secret };
    expect(await helpRequestCreate(help(), unknownPhone(thief))).toMatchObject({
      status: 'rejected',
      reason: 'device_mismatch',
    });
    expect(await helpRequestCreate(request, unknownPhone(thief))).toMatchObject({
      status: 'rejected',
    });
    expect(await residentUpsert(profile(claim.id), unknownPhone(thief))).toMatchObject({
      status: 'rejected',
      reason: 'device_mismatch',
    });
  });
});

it('a responder’s update sent twice at once is saved once, without an error', async () => {
  const request = help();
  await helpRequestCreate(request, unknownPhone(newClaim()));
  const [user] = await t.db.select().from(users).where(eq(users.email, ADMIN.email));
  const staff = { ...user!, barangayIds: [], sessionId: 'x' } as unknown as StaffPrincipal;
  for (const change of [
    { kind: 'status', toStatus: 'en_route', note: null },
    { kind: 'note', toStatus: null, note: 'Bringing a boat' },
    { kind: 'status', toStatus: 'acknowledged', note: null }, // too late: only kept on the timeline
  ] as const) {
    const event = {
      ...change,
      eventId: randomUUID(),
      helpRequestId: request.id,
      at: new Date().toISOString(),
    } as Parameters<typeof applyStaffEvent>[2];
    const outcomes = await Promise.all([
      applyStaffEvent(ctx, staff, event),
      applyStaffEvent(ctx, staff, event),
    ]);
    expect([change.kind, outcomes.some((o) => o.status === 'rejected')]).toEqual([
      change.kind,
      false,
    ]);
    const saved = await t.db
      .select()
      .from(helpRequestEvents)
      .where(eq(helpRequestEvents.id, event.eventId));
    expect(saved).toHaveLength(1);
  }
});
