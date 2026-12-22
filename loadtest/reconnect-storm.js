/**
 * k6 load test: thousands of phones getting signal back at once (DESIGN §7, "before pilot").
 *
 *   k6 run -e API=https://staging-api.example.ph/api/v1 loadtest/reconnect-storm.js
 *   k6 run -e API=http://localhost:3000/api/v1 -e PHONES=1000 -e DURATION=60 loadtest/reconnect-storm.js
 *
 * Run it against a STAGING copy, never production: every phone registers a fake resident and 10 %
 * create help requests ("load test" in the notes). See docs/DEPLOYMENT.md → "Load test".
 */
import http from 'k6/http';
import { check } from 'k6';
import { newPhone } from './scenario.mjs';

const API = __ENV.API || 'http://localhost:3000/api/v1';
const PHONES = Number(__ENV.PHONES || 5000);
const DURATION = Number(__ENV.DURATION || 60);
const CONSENT_VERSION = __ENV.CONSENT_VERSION || '2026-12-v3';

export const options = {
  scenarios: {
    reconnect: {
      // New phones arrive at a steady rate whether or not the server keeps up — like real phones.
      executor: 'constant-arrival-rate',
      rate: Math.ceil(PHONES / DURATION),
      timeUnit: '1s',
      duration: `${DURATION}s`,
      preAllocatedVUs: 200,
      maxVUs: 2000,
    },
  },
  thresholds: {
    // What "handles the spike" means for the pilot.
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    'http_req_duration{name:bootstrap}': ['p(95)<500'],
    'http_req_duration{name:push}': ['p(95)<2000'],
    'http_req_duration{name:pull}': ['p(95)<1000'],
  },
};

export function setup() {
  const res = http.get(`${API}/bootstrap`);
  if (res.status !== 200) throw new Error(`GET /bootstrap → ${res.status}`);
  const body = res.json();
  return {
    etag: res.headers.Etag || res.headers.ETag || '',
    barangayIds: body.barangays.map((b) => b.id),
    consentVersion: CONSENT_VERSION,
  };
}

export default function (reference) {
  const phone = newPhone(reference);

  const boot = http.get(`${API}/bootstrap`, {
    headers: phone.hasCopy && reference.etag ? { 'If-None-Match': reference.etag } : {},
    tags: { name: 'bootstrap' },
  });
  check(boot, { 'bootstrap 200 or 304': (r) => r.status === 200 || r.status === 304 });

  if (!phone.ops) return;
  const headers = { 'content-type': 'application/json', 'x-device-token': phone.device };
  const push = http.post(`${API}/sync/push`, JSON.stringify({ ops: phone.ops }), {
    headers,
    tags: { name: 'push' },
  });
  check(push, {
    'push 200': (r) => r.status === 200,
    'every op applied': (r) =>
      r.status === 200 && r.json('results').every((x) => x.status === 'applied'),
  });

  if (phone.kind === 'help' && push.status === 200) {
    const pull = http.get(`${API}/sync/pull`, { headers, tags: { name: 'pull' } });
    check(pull, { 'pull 200': (r) => r.status === 200 });
  }
}
