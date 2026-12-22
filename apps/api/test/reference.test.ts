import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effectiveFacilityStatus, type Facility } from '@barangay/shared';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

let app: TestApp;
let adminToken: string;
let responderToken: string;

beforeAll(async () => {
  app = await startTestApp();
  adminToken = await app.login(ADMIN);
  responderToken = await app.login(RESPONDER);
});
afterAll(() => app.close());

async function facilityByName(name: string): Promise<Facility> {
  const res = await app.call('GET', '/facilities', { token: adminToken });
  return res.body.find((f: Facility) => f.name === name);
}

describe('GET /bootstrap', () => {
  it('is public, cacheable, and contains no staff data', async () => {
    const res = await app.call('GET', '/bootstrap');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=60');
    expect(res.body.org.slug).toBe('demo');
    expect(res.body.barangays.length).toBeGreaterThanOrEqual(5);
    expect(res.body.facilities.length).toBeGreaterThanOrEqual(6);
    expect(res.body.hotlines.some((h: { number: string }) => h.number === '911')).toBe(true);
    expect(res.body.incident).toMatchObject({ status: 'active' });
    expect(JSON.stringify(res.body)).not.toMatch(/@test\.local|updatedBy|password/i);
  });

  it('answers 304 when the phone already has the latest copy', async () => {
    const first = await app.call('GET', '/bootstrap');
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    // fetch() adds "Cache-Control: no-cache" to hand-made conditional requests unless we set it,
    // which would force a full response. A browser revalidating its cache sends max-age=0.
    const second = await app.call('GET', '/bootstrap', {
      headers: { 'if-none-match': etag!, 'cache-control': 'max-age=0' },
    });
    expect(second.status).toBe(304);
  });

  it('404s for an unknown organization', async () => {
    expect((await app.call('GET', '/bootstrap?org=nowhere')).status).toBe(404);
  });
});

describe('facilities', () => {
  it('admins create facilities; they appear in /bootstrap immediately', async () => {
    const before = await app.call('GET', '/bootstrap');
    const created = await app.call('POST', '/facilities', {
      token: adminToken,
      body: {
        barangayId: 1,
        kind: 'evacuation_center',
        name: 'Test Gym',
        capacity: 50,
        headcount: 0,
        contactPhone: '0917 123 4567',
      },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ version: 1, contactPhone: '+639171234567' });
    const after = await app.call('GET', '/bootstrap');
    expect(after.body.facilities.length).toBe(before.body.facilities.length + 1);
  });

  it('responders cannot create facilities', async () => {
    const res = await app.call('POST', '/facilities', {
      token: responderToken,
      body: { barangayId: 1, kind: 'relief_point', name: 'Nope' },
    });
    expect(res.status).toBe(403);
  });

  it('rejects a stale edit with the current version, so nothing is silently overwritten', async () => {
    const gym = await facilityByName('Test Gym');
    const first = await app.call('PATCH', `/facilities/${gym.id}`, {
      token: adminToken,
      body: { version: gym.version, headcount: 10 },
    });
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(gym.version + 1);

    const stale = await app.call('PATCH', `/facilities/${gym.id}`, {
      token: adminToken,
      body: { version: gym.version, headcount: 99 },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe('version_conflict');
    expect(stale.body.current).toMatchObject({ headcount: 10, version: gym.version + 1 });
  });

  it('responders update status/headcount only, and only in their barangays', async () => {
    // Demo responder covers Poblacion and San Isidro, not Santa Cruz.
    const poblacion = await facilityByName('Poblacion Elementary School');
    const ok = await app.call('PATCH', `/facilities/${poblacion.id}`, {
      token: responderToken,
      body: { version: poblacion.version, status: 'full' },
    });
    expect(ok.status).toBe(200);

    const rename = await app.call('PATCH', `/facilities/${poblacion.id}`, {
      token: responderToken,
      body: { version: ok.body.version, name: 'Renamed' },
    });
    expect(rename.status).toBe(403);

    const santaCruz = await facilityByName('Santa Cruz National High School');
    const outOfScope = await app.call('PATCH', `/facilities/${santaCruz.id}`, {
      token: responderToken,
      body: { version: santaCruz.version, headcount: 1 },
    });
    expect(outOfScope.status).toBe(403);
    expect(outOfScope.body.error).toBe('out_of_scope');
  });

  it('responders set relief supply levels, which residents receive; each item once', async () => {
    const plaza = await facilityByName('Poblacion Plaza Relief Desk');
    expect(plaza.supplies.length).toBeGreaterThan(0); // the demo data reports some
    const supplies = [
      { item: 'water', level: 'out' },
      { item: 'rice', level: 'plenty' },
    ];
    const ok = await app.call('PATCH', `/facilities/${plaza.id}`, {
      token: responderToken,
      body: { version: plaza.version, supplies },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.supplies).toEqual(supplies);
    const boot = await app.call('GET', '/bootstrap');
    expect(boot.body.facilities.find((f: Facility) => f.id === plaza.id).supplies).toEqual(
      supplies,
    );

    const twice = await app.call('PATCH', `/facilities/${plaza.id}`, {
      token: responderToken,
      body: {
        version: ok.body.version,
        supplies: [
          { item: 'water', level: 'low' },
          { item: 'water', level: 'out' },
        ],
      },
    });
    expect(twice.status).toBe(400);
    const unknown = await app.call('PATCH', `/facilities/${plaza.id}`, {
      token: responderToken,
      body: { version: ok.body.version, supplies: [{ item: 'gold', level: 'low' }] },
    });
    expect(unknown.status).toBe(400);
  });

  it('counts arrivals atomically and never below zero', async () => {
    const gym = await facilityByName('Test Gym');
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.call('POST', `/facilities/${gym.id}/headcount`, {
          token: adminToken,
          body: { delta: 3 },
        }),
      ),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect((await facilityByName('Test Gym')).headcount).toBe((gym.headcount ?? 0) + 15);

    const down = await app.call('POST', `/facilities/${gym.id}/headcount`, {
      token: adminToken,
      body: { delta: -1000 },
    });
    expect(down.body.headcount).toBe(0);
  });

  it('archived facilities disappear from /bootstrap but stay in the staff list', async () => {
    const gym = await facilityByName('Test Gym');
    await app.call('PATCH', `/facilities/${gym.id}`, {
      token: adminToken,
      body: { version: gym.version, archived: true },
    });
    const boot = await app.call('GET', '/bootstrap');
    expect(boot.body.facilities.some((f: Facility) => f.id === gym.id)).toBe(false);
    expect((await facilityByName('Test Gym')).archived).toBe(true);
  });

  it('shows a center at capacity as full', () => {
    expect(effectiveFacilityStatus({ status: 'open', capacity: 100, headcount: 100 })).toBe('full');
    expect(effectiveFacilityStatus({ status: 'open', capacity: 100, headcount: 99 })).toBe('open');
    expect(effectiveFacilityStatus({ status: 'closed', capacity: 100, headcount: 0 })).toBe(
      'closed',
    );
    expect(effectiveFacilityStatus({ status: 'open', capacity: null, headcount: 500 })).toBe(
      'open',
    );
  });
});

describe('incidents', () => {
  it('allows only one active incident, and closing one allows the next', async () => {
    const clash = await app.call('POST', '/incidents', {
      token: adminToken,
      body: { name: 'Second', type: 'flood' },
    });
    expect(clash.status).toBe(409);
    expect(clash.body.error).toBe('incident_active');

    const boot = await app.call('GET', '/bootstrap');
    const closed = await app.call('POST', `/incidents/${boot.body.incident.id}/close`, {
      token: adminToken,
    });
    expect(closed.body).toMatchObject({ status: 'closed' });
    expect((await app.call('GET', '/bootstrap')).body.incident).toBeNull();

    const next = await app.call('POST', '/incidents', {
      token: adminToken,
      body: { name: 'Habagat Flooding', type: 'flood' },
    });
    expect(next.status).toBe(201);
    expect((await app.call('GET', '/bootstrap')).body.incident.name).toBe('Habagat Flooding');
  });
});

describe('barangays, hotlines and organization', () => {
  it('rejects a duplicate barangay name regardless of letter case', async () => {
    const res = await app.call('POST', '/barangays', {
      token: adminToken,
      body: { name: 'poblacion' },
    });
    expect(res.status).toBe(409);
  });

  it.each(['---', '( ) +', '9 1'])('refuses "%s", a hotline nobody can call', async (number) => {
    const res = await app.call('POST', '/hotlines', {
      token: adminToken,
      body: { label: 'X', number },
    });
    expect(res.status).toBe(400);
  });

  it('adds a hotline that residents receive', async () => {
    const res = await app.call('POST', '/hotlines', {
      token: adminToken,
      body: { label: 'MDRRMO', number: '(02) 8123-4567', sortOrder: 5 },
    });
    expect(res.status).toBe(201);
    const boot = await app.call('GET', '/bootstrap');
    expect(boot.body.hotlines.map((h: { label: string }) => h.label)).toContain('MDRRMO');
  });

  it('sets the SMS number shown to residents, normalised', async () => {
    const res = await app.call('PATCH', '/organization', {
      token: adminToken,
      body: { smsNumber: '0918 765 4321' },
    });
    expect(res.status).toBe(200);
    expect((await app.call('GET', '/bootstrap')).body.org.smsNumber).toBe('+639187654321');
  });

  it('sets the privacy contact; other changes keep it, an empty box clears it', async () => {
    const contact = 'MDRRMO office, Municipal Hall · dpo@example.gov.ph';
    const patch = (body: object) => app.call('PATCH', '/organization', { token: adminToken, body });
    const contactNow = async () =>
      (await app.call('GET', '/bootstrap')).body.org.privacyContact as string | null;

    expect((await patch({ privacyContact: `  ${contact} ` })).status).toBe(200);
    expect(await contactNow()).toBe(contact);
    await patch({ smsNumber: '0918 765 4321' });
    expect(await contactNow()).toBe(contact);
    await patch({ privacyContact: '' });
    expect(await contactNow()).toBeNull();
  });

  it('audits every reference-data change', async () => {
    const res = await app.call('GET', '/audit-logs?limit=200', { token: adminToken });
    const actions = new Set(res.body.map((e: { action: string }) => e.action));
    for (const action of [
      'facility.create',
      'facility.update',
      'facility.headcount',
      'incident.close',
      'incident.create',
      'hotline.create',
      'organization.update',
    ]) {
      expect(actions).toContain(action);
    }
  });
});

describe('wind signal', () => {
  it('the admin sets the PAGASA wind signal; residents receive it; 1 to 5 only', async () => {
    // (Earlier tests replace the demo typhoon, so start from whatever incident is active now.)
    const active = (await app.call('GET', '/bootstrap')).body.incident;
    const set = await app.call('PATCH', `/incidents/${active.id}`, {
      token: adminToken,
      body: { windSignal: 3 },
    });
    expect(set.status).toBe(200);
    expect(set.body.windSignal).toBe(3);
    expect((await app.call('GET', '/bootstrap')).body.incident.windSignal).toBe(3);

    const tooHigh = await app.call('PATCH', `/incidents/${active.id}`, {
      token: adminToken,
      body: { windSignal: 6 },
    });
    expect(tooHigh.status).toBe(400);
    const cleared = await app.call('PATCH', `/incidents/${active.id}`, {
      token: adminToken,
      body: { windSignal: null },
    });
    expect(cleared.body.windSignal).toBeNull();
  });
});
