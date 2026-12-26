import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import {
  API_PREFIX,
  PRIVACY_NOTICE_VERSION,
  type BootstrapResponse,
  type CheckInInput,
  type HelpRequestInput,
  type ResidentProfileInput,
  type StaffEventInput,
} from '@barangay/shared';
import { sql } from 'drizzle-orm';
import { createApp } from '../app';
import type { Db } from '../db/client';
import { parseEnv } from '../env';

/*
 * A few hours of a typhoon, so a visitor to the public demo finds a dashboard with something on
 * it. A private copy of the API is started on this machine and every phone, text and responder
 * goes through the same endpoints the real ones use (sync push, the SMS handler, alerts). If any
 * of it is refused, the demo refuses to start, so the demo data can never drift away from what
 * the API really accepts.
 *
 * The one direct write comes after: `arriveWhenSent`. Everything records two times, when the phone
 * pressed Send and when the server received it, and the dashboard trusts only the server's. Here
 * the phones "sent" hours ago but reached the server a second ago, so their arrival is moved back
 * to when they were sent, as if the signal had been good all along.
 */

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

type Person = {
  name: string;
  barangay: string;
  phone?: string;
  language?: 'en' | 'tl';
  household?: [name: string, ageGroup: 'child' | 'adult' | 'senior'][];
  /** I'm Safe: at home, or at the named evacuation center. */
  checkIn?: { minutesAgo: number; at: 'home' | string };
};

// Fictional people. Phone numbers use the 0917 000 0xxx block of the development data; the demo
// never sends texts, so nothing reaches anyone.
const PEOPLE: Person[] = [
  {
    name: 'Maria Santos',
    barangay: 'Poblacion',
    phone: '09170000101',
    household: [
      ['Jose Santos', 'adult'],
      ['Ana Santos', 'child'],
      ['Carmen Santos', 'senior'],
    ],
    checkIn: { minutesAgo: 240, at: 'home' },
  },
  {
    name: 'Ramon dela Cruz',
    barangay: 'San Isidro',
    language: 'tl',
    household: [
      ['Lorna dela Cruz', 'adult'],
      ['Miguel dela Cruz', 'child'],
    ],
    checkIn: { minutesAgo: 185, at: 'San Isidro Covered Court' },
  },
  {
    name: 'Liza Reyes',
    barangay: 'Santa Cruz',
    phone: '09170000103',
    household: [['Nonoy Reyes', 'child']],
    checkIn: { minutesAgo: 300, at: 'Santa Cruz National High School' },
  },
  {
    name: 'Teresita Gomez',
    barangay: 'Bagong Silang',
    language: 'tl',
    checkIn: { minutesAgo: 130, at: 'home' },
  },
  {
    name: 'Paolo Villanueva',
    barangay: 'Mabini',
    household: [
      ['Rhea Villanueva', 'adult'],
      ['Paula Villanueva', 'child'],
      ['Pia Villanueva', 'child'],
      ['Ernesto Villanueva', 'senior'],
    ],
    checkIn: { minutesAgo: 70, at: 'home' },
  },
  {
    name: 'Grace Mendoza',
    barangay: 'Poblacion',
    phone: '09170000106',
    household: [['Lito Mendoza', 'senior']],
    checkIn: { minutesAgo: 150, at: 'Poblacion Elementary School' },
  },
  { name: 'Edwin Bautista', barangay: 'San Isidro', checkIn: { minutesAgo: 40, at: 'home' } },
  { name: 'Rosalie Aquino', barangay: 'Mabini', language: 'tl' },
  {
    name: 'Jun Navarro',
    barangay: 'Santa Cruz',
    household: [['Mila Navarro', 'adult']],
    checkIn: { minutesAgo: 95, at: 'Santa Cruz National High School' },
  },
];

type Step = { status: 'acknowledged' | 'en_route' | 'resolved'; minutesAgo: number; note?: string };

type HelpScenario = {
  /** Registered phone (by name) or an unregistered one. */
  from?: string;
  type: HelpRequestInput['type'];
  people: number;
  barangay: string;
  landmark: string;
  notes?: string;
  /** Offset from the barangay center, roughly in metres north/east, when GPS was shared. */
  gps?: [north: number, east: number];
  minutesAgo: number;
  /** Who works on it: the responder covers Poblacion and San Isidro, the admin everything. */
  by?: 'responder' | 'admin';
  steps?: Step[];
};

const HELP: HelpScenario[] = [
  {
    type: 'other',
    people: 2,
    barangay: 'Poblacion',
    landmark: 'Fallen acacia tree blocking the street beside the chapel',
    minutesAgo: 360,
    by: 'responder',
    steps: [
      { status: 'acknowledged', minutesAgo: 350 },
      { status: 'en_route', minutesAgo: 340 },
      { status: 'resolved', minutesAgo: 290, note: 'Road cleared with the barangay tanod.' },
    ],
  },
  {
    type: 'food_water',
    people: 8,
    barangay: 'Mabini',
    landmark: 'Sitio Ilaya, last houses before the rice fields',
    minutesAgo: 300,
    by: 'admin',
    steps: [
      { status: 'acknowledged', minutesAgo: 270 },
      { status: 'resolved', minutesAgo: 60, note: 'Relief packs and water delivered.' },
    ],
  },
  {
    type: 'rescue',
    people: 3,
    barangay: 'San Isidro',
    landmark: 'Roof of the yellow house on Rizal Street',
    gps: [120, -80],
    minutesAgo: 240,
    by: 'responder',
    steps: [
      { status: 'acknowledged', minutesAgo: 236 },
      { status: 'en_route', minutesAgo: 228 },
      {
        status: 'resolved',
        minutesAgo: 175,
        note: 'Family of 3 brought to San Isidro Covered Court.',
      },
    ],
  },
  {
    from: 'Rosalie Aquino',
    type: 'rescue',
    people: 5,
    barangay: 'Mabini',
    landmark: 'Beside the Mabini bridge, two-storey house with a blue gate',
    notes: 'Water is at the second floor. One person uses a wheelchair.',
    gps: [-60, 140],
    minutesAgo: 190,
    by: 'admin',
    steps: [
      { status: 'acknowledged', minutesAgo: 178 },
      { status: 'en_route', minutesAgo: 160, note: 'Rescue boat from the MDRRMO on the way.' },
    ],
  },
  {
    from: 'Grace Mendoza',
    type: 'medical',
    people: 1,
    barangay: 'Poblacion',
    landmark: 'Purok 3, near the water tank',
    notes: 'Senior with high blood pressure, ran out of maintenance medicine.',
    gps: [40, 30],
    minutesAgo: 120,
    by: 'responder',
    steps: [{ status: 'acknowledged', minutesAgo: 104 }],
  },
  {
    // Someone else reports the same senior: the API flags it as a possible duplicate.
    type: 'medical',
    people: 1,
    barangay: 'Poblacion',
    landmark: 'Near the water tank, Purok 3',
    gps: [55, 20],
    minutesAgo: 110,
  },
  {
    type: 'food_water',
    people: 6,
    barangay: 'San Isidro',
    landmark: 'Sitio Malinis, behind the covered court',
    minutesAgo: 80,
  },
  {
    type: 'shelter',
    people: 4,
    barangay: 'Santa Cruz',
    landmark: 'Riverside row houses near the basketball court',
    notes: 'House partly flooded. Two small children.',
    minutesAgo: 50,
  },
  {
    type: 'medical',
    people: 1,
    barangay: 'Bagong Silang',
    landmark: 'Barangay hall road, green sari-sari store',
    notes: 'Deep cut on the leg from roofing sheet.',
    gps: [-30, -45],
    minutesAgo: 25,
  },
];

/** Texts from basic phones, through the same handler as the gateway phone's webhook. */
const TEXTS: [from: string, message: string][] = [
  ['09170000201', 'SAFE Santa Cruz Nestor Ramos'],
  ['09170000202', 'HELP RESCUE 4 Mabini tabi ng tulay, bubong ng bahay'],
  ['09170000203', 'EVAC San Isidro'],
  ['09170000204', 'REG Carlo Lim Bagong Silang'],
  ['09170000205', 'may baha na po dito sa amin hanggang tuhod na po'],
];

const ALERT = {
  bodyEn: 'Low-lying parts of Mabini and Santa Cruz: go to the nearest open evacuation center now.',
  bodyTl:
    'Mabababang bahagi ng Mabini at Santa Cruz: pumunta na sa pinakamalapit na bukas na evacuation center.',
};

/** Creates the demo's activity through a private copy of the API on the same database. */
export async function createDemoActivity(db: Db, orgId: number): Promise<void> {
  // Test-mode limits (a dozen phones from one address in a second) and the SMS simulator.
  const env = parseEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
  const app = createApp({ env, db, defaultOrgId: orgId });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API_PREFIX}`;

  async function call<T>(
    path: string,
    init: { body?: unknown; headers?: Record<string, string> } = {},
  ) {
    const res = await fetch(base + path, {
      method: init.body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const body = (await res.json()) as T;
    if (!res.ok)
      throw new Error(`Demo activity: ${path} answered ${res.status} ${JSON.stringify(body)}`);
    return body;
  }

  type PushResult = { results: { opId: string; status: string; reason?: string; ref?: number }[] };
  async function push(headers: Record<string, string>, ops: { type: string; data: unknown }[]) {
    const envelope = ops.map((op) => ({ opId: randomUUID(), ...op }));
    const { results } = await call<PushResult>('/sync/push', { body: { ops: envelope }, headers });
    const refused = results.find((r) => r.status === 'rejected');
    if (refused) throw new Error(`Demo activity: an op was refused (${refused.reason})`);
    return results;
  }

  try {
    const reference = await call<BootstrapResponse>('/bootstrap');
    const barangay = (name: string) => {
      const found = reference.barangays.find((b) => b.name === name);
      if (!found) throw new Error(`Demo activity: no barangay "${name}"`);
      return found;
    };
    const center = (name: string) => {
      const found = reference.facilities.find((f) => f.name === name);
      if (!found) throw new Error(`Demo activity: no evacuation center "${name}"`);
      return found.id;
    };

    // ── Phones: register, then "I'm Safe" for the household ──
    const phones = new Map<string, Record<string, string>>();
    for (const person of PEOPLE) {
      const id = randomUUID();
      const device = { 'x-device-token': `${id}.${randomBytes(32).toString('base64url')}` };
      phones.set(person.name, device);
      const registeredAt = minutesAgo((person.checkIn?.minutesAgo ?? 200) + 30);
      const household = (person.household ?? []).map(([name, ageGroup]) => ({
        id: randomUUID(),
        name,
        ageGroup,
      }));
      const profile: ResidentProfileInput = {
        id,
        displayName: person.name,
        barangayId: barangay(person.barangay).id,
        phone: person.phone ?? null,
        language: person.language ?? 'en',
        consentVersion: PRIVACY_NOTICE_VERSION,
        consentAt: registeredAt,
        smsAlerts: Boolean(person.phone),
        household,
      };
      const ops: { type: string; data: unknown }[] = [{ type: 'resident.upsert', data: profile }];
      if (person.checkIn) {
        const atCenter = person.checkIn.at !== 'home';
        for (const memberId of [null, ...household.map((m) => m.id)]) {
          const checkIn: CheckInInput = {
            id: randomUUID(),
            memberId,
            status: atCenter ? 'evacuated' : 'safe',
            facilityId: atCenter ? center(person.checkIn.at) : null,
            at: minutesAgo(person.checkIn.minutesAgo),
          };
          ops.push({ type: 'check_in.create', data: checkIn });
        }
      }
      await push(device, ops);
    }

    // ── Help requests, oldest first, then what responders did about them ──
    const staffToken = async (role: 'admin' | 'responder') => {
      const { token } = await call<{ token: string }>('/auth/demo', { body: { role } });
      return { authorization: `Bearer ${token}` };
    };
    const staff = { admin: await staffToken('admin'), responder: await staffToken('responder') };

    for (const help of HELP) {
      const place = barangay(help.barangay);
      const gps =
        help.gps && place.centerLat !== null && place.centerLng !== null
          ? {
              lat: place.centerLat + help.gps[0] / 111_000,
              lng: place.centerLng + help.gps[1] / 108_000,
              accuracyM: 15,
            }
          : { lat: null, lng: null, accuracyM: null };
      const person = help.from ? PEOPLE.find((p) => p.name === help.from) : undefined;
      const request: HelpRequestInput = {
        id: randomUUID(),
        type: help.type,
        peopleCount: help.people,
        barangayId: place.id,
        landmark: help.landmark,
        ...gps,
        notes: help.notes ?? null,
        reporterName: person?.name ?? null,
        reporterPhone: person?.phone ?? null,
        at: minutesAgo(help.minutesAgo),
      };
      const device = (help.from && phones.get(help.from)) || {
        'x-device-token': `${randomUUID()}.${randomBytes(32).toString('base64url')}`,
      };
      await push(device, [{ type: 'help_request.create', data: request }]);

      for (const step of help.steps ?? []) {
        const event: StaffEventInput = {
          eventId: randomUUID(),
          helpRequestId: request.id,
          kind: 'status',
          toStatus: step.status,
          note: step.note ?? null,
          at: minutesAgo(step.minutesAgo),
        };
        await push(staff[help.by ?? 'admin'], [{ type: 'help_request.event', data: event }]);
      }
    }

    // ── Basic phones texting the LGU's number ──
    for (const [from, message] of TEXTS) {
      await call('/sms/simulate', { body: { from, message }, headers: staff.admin });
    }

    // ── The LGU's alert, in the app and by text (texts stay on the server in the demo) ──
    await call('/broadcasts', {
      body: { ...ALERT, targetBarangayIds: [], sendSms: true },
      headers: staff.admin,
    });
  } finally {
    server.close();
  }
  await arriveWhenSent(db, orgId);
}

/** The typhoon started 7 hours ago; phones' updates reached the server when they were sent. */
async function arriveWhenSent(db: Db, orgId: number) {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`UPDATE incidents SET started_at = now() - interval '7 hours' WHERE org_id = ${orgId}`,
    );
    await tx.execute(sql`UPDATE check_ins SET received_at = client_created_at`);
    await tx.execute(sql`UPDATE help_request_events SET received_at = client_created_at`);
    await tx.execute(sql`
      UPDATE help_requests r SET
        received_at = r.client_created_at,
        acknowledged_at = CASE WHEN r.acknowledged_at IS NULL THEN NULL ELSE (
          SELECT min(e.client_created_at) FROM help_request_events e
          WHERE e.help_request_id = r.id AND e.kind = 'status') END,
        resolved_at = CASE WHEN r.resolved_at IS NULL THEN NULL ELSE (
          SELECT max(e.client_created_at) FROM help_request_events e
          WHERE e.help_request_id = r.id AND e.kind = 'status') END,
        updated_at = (SELECT max(e.client_created_at) FROM help_request_events e
          WHERE e.help_request_id = r.id)
      WHERE r.source = 'app'`);
  });
}
