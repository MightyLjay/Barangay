/**
 * The same reconnect storm as reconnect-storm.js, with plain Node (no k6 to install). Good for a
 * quick check on a laptop; use k6 for the real pre-pilot test (it can push far more traffic).
 *
 *   node loadtest/run.mjs                     # 1,000 phones over 60 s against localhost:3000
 *   API=https://staging-api.example.ph/api/v1 PHONES=5000 DURATION=60 node loadtest/run.mjs
 *
 * Never against production: it registers fake residents and creates help requests.
 */
import { newPhone } from './scenario.mjs';

const API = process.env.API ?? 'http://localhost:3000/api/v1';
const PHONES = Number(process.env.PHONES ?? 1000);
const DURATION = Number(process.env.DURATION ?? 60);
const CONSENT_VERSION = process.env.CONSENT_VERSION ?? '2026-12-v3';

const timings = { bootstrap: [], push: [], pull: [] };
const statuses = {};
const problems = {};
let notApplied = 0;
let inFlight = 0;
let maxInFlight = 0;

async function timed(name, url, init = {}) {
  const started = performance.now();
  inFlight++;
  maxInFlight = Math.max(maxInFlight, inFlight);
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    const body = res.status === 200 ? await res.json() : await res.text();
    timings[name].push(performance.now() - started);
    statuses[`${name} ${res.status}`] = (statuses[`${name} ${res.status}`] ?? 0) + 1;
    return { status: res.status, body, etag: res.headers.get('etag') };
  } catch (error) {
    const key = `${name}: ${error.cause?.code ?? error.name}`;
    problems[key] = (problems[key] ?? 0) + 1;
    return { status: 0, body: null };
  } finally {
    inFlight--;
  }
}

async function onePhone(reference) {
  const phone = newPhone(reference);
  await timed('bootstrap', `${API}/bootstrap`, {
    // A phone revalidating its copy. Set cache-control ourselves: fetch() otherwise adds
    // "no-cache" to hand-made conditional requests, which makes the server skip the 304.
    headers:
      phone.hasCopy && reference.etag
        ? { 'if-none-match': reference.etag, 'cache-control': 'max-age=0' }
        : {},
  });
  if (!phone.ops) return;
  const headers = { 'content-type': 'application/json', 'x-device-token': phone.device };
  const push = await timed('push', `${API}/sync/push`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ops: phone.ops }),
  });
  if (push.status === 200 && !push.body.results.every((r) => r.status === 'applied')) notApplied++;
  // Only a phone whose help request got through asks how it's going.
  if (phone.kind === 'help' && push.status === 200) {
    await timed('pull', `${API}/sync/pull`, { headers });
  }
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const first = await fetch(`${API}/bootstrap`);
if (!first.ok) throw new Error(`GET /bootstrap → ${first.status}`);
const boot = await first.json();
const reference = {
  etag: first.headers.get('etag') ?? '',
  barangayIds: boot.barangays.map((b) => b.id),
  consentVersion: CONSENT_VERSION,
};

console.log(`${PHONES} phones over ${DURATION} s → ${API}`);
const started = performance.now();
const gap = (DURATION * 1000) / PHONES;
const running = [];
for (let i = 0; i < PHONES; i++) {
  // Arrive on schedule even if the server is slow — real phones don't wait for each other.
  const due = started + i * gap;
  const wait = due - performance.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  running.push(onePhone(reference));
}
await Promise.all(running);
const seconds = (performance.now() - started) / 1000;

const total = Object.values(timings).reduce((n, list) => n + list.length, 0);
console.log(
  `\nDone in ${seconds.toFixed(1)} s · ${total} requests · ${(total / seconds).toFixed(0)}/s`,
);
console.log(`Most requests open at once: ${maxInFlight}`);
console.log('\nLatency (ms)        count    p50    p95    p99    max');
for (const [name, list] of Object.entries(timings)) {
  const row = [list.length, 50, 95, 99].map((p, i) =>
    i === 0 ? String(p).padStart(5) : percentile(list, p).toFixed(0).padStart(6),
  );
  const max = list.length ? Math.max(...list).toFixed(0) : '0';
  console.log(`${name.padEnd(18)} ${row.join(' ')} ${max.padStart(6)}`);
}
console.log('\nResponses:', statuses);
if (notApplied) console.log(`Pushes with an op not applied: ${notApplied}`);
if (Object.keys(problems).length) console.log('Network errors / timeouts:', problems);

const failed =
  Object.entries(statuses)
    .filter(([key]) => !/ (200|304)$/.test(key))
    .reduce((n, [, count]) => n + count, 0) + Object.values(problems).reduce((n, c) => n + c, 0);
const ok =
  failed / Math.max(total, 1) < 0.01 &&
  notApplied === 0 &&
  percentile(timings.bootstrap, 95) < 500 &&
  percentile(timings.push, 95) < 2000 &&
  percentile(timings.pull, 95) < 1000;
console.log(
  `\n${ok ? 'PASS' : 'FAIL'}: < 1 % errors, bootstrap p95 < 500 ms, push p95 < 2 s, pull p95 < 1 s`,
);
process.exitCode = ok ? 0 : 1;
