# Progress, Decisions & Open Questions

> Update this file at the end of every build step: tick the checklist, add to the decision log,
> and move answered questions out of "Open questions". The full design lives in [DESIGN.md](DESIGN.md).

## Where we are

Phase 1 is being built on the **`phase-1`** branch, one commit per step (not pushed). `main` stays at the
Step 1 commit until you review and merge.

**Phase 1 is complete (Steps 1–10, 2026-12-08).** Step 10 added the load test, security headers, the
privacy notice pass and the deployment guide.
**After Phase 1:** the resident screens got a desktop layout (government-portal style) and an "About this app"
page; then end-to-end tests, lint and CI, a public demo mode and a portfolio README; then a full code review
with 40+ fixes (SMS parsing and merges, the staff list, erasure, the demo) — see the sections below.
Then a **go-live rehearsal**: a clean clone built exactly as Render and Cloudflare Pages will build it, run
on the production Postgres driver, with web and API on different hosts. It found one crash and one cost
trap; both are fixed.
**The public demo is live (2026-12-08):** web app at <https://project-barangay.pages.dev> (Cloudflare
Pages), API at <https://barangay-demo-api.onrender.com> (Render free plan, Singapore, from `render.yaml`),
database on Neon (Singapore, Postgres 18). The code is on GitHub
([MightyLjay/Barangay](https://github.com/MightyLjay/Barangay); `main` was fast-forwarded to
`phase-1`, CI green; commits use the GitHub private email). Both hosts deploy `main` on every push. Checked
on the live site: home with the demo strip, Request Help (saved, then sent as #1011), Try as admin and the
dashboard, Try a text (`EVAC Bagong Silang` answered and sent), security headers, CORS for the Pages address
only, and links like `/staff` opened directly.
**Interface redesign (started 2026-12-09):** a bolder look, laptop first, in one direction called
"Typhoon Bulletin" (the look of PAGASA's storm bulletins and track maps). Part 1, the demo's **portfolio
page** at `/`, is built (section below); residents' Home moved to `/home` in the demo. Then, one at a time
and each checked by you: resident pages on desktop, the phone layout, the staff screens.
**Interface push (2026-12-10), run straight through at your request:** the project is first a portfolio
piece, so visible interface comes first. Done, each in its own commit and section below: the demo's
**No signal** switch; redesign **part 2** (every resident screen in the bulletin look); **relief supply
levels**; **part 3** (phones: Request Help first, a menu); **part 4** (staff screens, a printable
**situation report**, **text threads** with replies); the **PAGASA wind signal** on the incident.
121 API tests, 11 end-to-end tests (15 runs), all passing. Nothing on screen is mocked.
**Live (2026-12-10):** at your go-ahead `main` was fast-forwarded to this work (`d4d2748`); Cloudflare
Pages and Render redeployed, the live bundle has the new screens, and the live API sends the wind signal
and supply levels. The portfolio's Project Barangay plates and numbers were updated from the new
screenshots (Portfolio `af3c4e6`).
**Photos on help requests (2026-12-10, after the merge):** built (section below); 125 API tests, 12
end-to-end tests (16 runs), all passing. **Live:** at your go-ahead `main` was fast-forwarded to it
(`d9e4f21`), CI green; the live bundle has the photo field, the live API's upload route answers, and the
staff list reads the new table on Neon (the migration ran). The portfolio's numbers and 2G highlight were
updated (Portfolio `c56c6d1`).
Still open from part 1: `VITE_SHOWCASE=true` in Cloudflare Pages (DEPLOYMENT.md step 4). Later: an uptime
monitor on `/api/v1/health` (optional; keeps the API awake), and the pilot preparation (hosting accounts,
gateway phone, Semaphore check, DPO and Tagalog review).

## Phase 1 checklist

- [x] **Step 1** — Monorepo, PWA shell, English + Tagalog _(deploy pipeline deferred until hosting accounts exist)_
- [x] **Step 2** — Database (Postgres + Drizzle), staff auth + roles, audit log
- [x] **Step 3** — Facilities (evac centers + relief points): admin CRUD + offline resident list; Hotlines page
      _(their admin screens were built in Step 7)_
- [x] **Step 4** — Resident onboarding (consent, barangay, household) + I'm Safe + share via SMS/share sheet
      _(the outbox and `/sync/push` were built here, a step early, because I'm Safe needs them offline)_
- [x] **Step 5** — Help request + outbox/sync (the hard part)
- [x] **Step 6** — Responder view: claim, status updates, offline-capable
- [x] **Step 7** — Admin dashboard: table, filters, counts, basic map
      _(plus the admin settings screens for Steps 2–3 and headcount updates for responders)_
- [x] **Step 8** — SMS inbound (SAFE/HELP/STATUS/EVAC) + replies + unparsed inbox
      _(plus CANCEL, REG, STOP, the send queue and worker, and a development-only "try a text" box)_
- [x] **Step 9** — SMS broadcast to registered numbers (preview → confirm)
      _(plus alerts on the residents' home screen, offline, and withdrawing a wrong alert)_
- [x] **Step 10** — k6 load test, privacy notice, pilot prep
      _(plus a strict Content-Security-Policy, a cheaper `/bootstrap`, the first-organization setup command
      and [DEPLOYMENT.md](DEPLOYMENT.md); deploying itself waits for hosting accounts)_

## Step 1 — what was built

**Structure:** npm workspaces — `apps/web`, `apps/api`, `packages/shared`.

**`packages/shared`** — domain vocabulary used by both apps (`constants.ts`: staff roles, help-request types and
statuses, facility kinds, record sources, languages, `API_PREFIX`) and the `HealthResponse` Zod schema.
Exports TypeScript source directly (no build step).

**`apps/web`** (React + Vite PWA)

- Home screen (formal restyle, see [DESIGN.md §9](DESIGN.md#9-visual-style)): Request Help (solid red), I'm Safe
  (outlined green), and an "Information" list (Evacuation Centers, Hotlines); placeholders behind them.
- Navy header with logo, app name, subtitle, language switch. Lucide line icons — no emoji.
- Fixed **Emergency hotline 911 · Call** strip on every screen (`tel:911`).
- Language switch EN / Tagalog, remembered in `localStorage`, follows phone language on first open;
  `<html lang>` kept in sync. Translation keys are type-checked against `en.json`.
- **Connectivity banner** driven by a real `/api/v1/health` ping, not just `navigator.onLine`.
- **Service worker** (vite-plugin-pwa, `generateSW`): precaches the whole app shell; any page URL opened offline
  falls back to the cached shell; `/api/*` is never served from cache.
- "Ready to use even without internet" banner (first install) and "New version — Update / Later" banner
  (we never auto-reload).
- Asks for persistent storage so the phone doesn't wipe offline data.
- Icons generated from `public/logo.svg` (`npm run icons -w @barangay/web`).

**`apps/api`** (Express 5)

- `GET /api/v1/health` → `{ ok, serverTime, version }`, `Cache-Control: no-store`.
- helmet, CORS (origins from env), gzip, 32 KB JSON body limit.
- Env validated with Zod at startup; `.env` loaded with Node's built-in `process.loadEnvFile()`.
- Same JSON shape for every error: `{ error, message }` (404, 400 bad JSON, 413 too large, 500).
- Graceful shutdown on SIGTERM/SIGINT. `createApp()` separated from `server.ts` for testing later.
- Production bundle: tsdown → `dist/server.mjs` (shared package bundled in, npm deps external).

**Verified 2026-12-05**

- `npm run typecheck` passes in all 3 packages; a deliberate translation-key typo fails it ("Did you mean 'home.imSafe'?").
- `npm run build` succeeds for web and API.
- `/health` → 200; bad JSON → 400; >32 KB body → 413; unknown route → JSON 404.
- Web dev server proxies `/api` to the API (health → 200 through port 5173).
- Built PWA precaches 20 files (~420 KB).
- **API stopped** → app loads, shows the "no connection" banner even though the browser reports online.
- **API and web server both stopped** → deep link `/help` still opens (from service-worker cache), in Tagalog.
- Mobile viewport (375 px) checked in English and Tagalog — before and after the formal restyle
  (app name and hotline label fit on one line in both languages).

## Step 2 — what was built

**Database** (`apps/api/src/db/schema.ts`, Drizzle ORM)

- All Phase 1 tables from DESIGN §4 in one migration (`apps/api/drizzle/0000_init.sql`): organizations,
  barangays, users, user_barangays, staff_sessions, incidents, residents, household_members, check_ins,
  help_requests, help_request_events, facilities, hotlines, broadcasts, sms_messages, audit_logs.
- Enum values come from `packages/shared/src/constants.ts`, so the database, API and UI can never disagree.
- Rules enforced by the database itself: one active incident per organization; `people_count` 1–500; unique
  provider message id per SMS (gateway retries can't create duplicates); help-request reference codes start at
  1001 and are unique.
- `audit_logs` is **append-only**: a trigger (`0001_audit_log_append_only.sql`) rejects UPDATE, DELETE and
  TRUNCATE — even from someone with direct database access.
- **Two database drivers, same code**: `DATABASE_URL` set → real Postgres (`pg`, pool of 10). Not set →
  **PGlite** (real Postgres compiled to WASM) in `apps/api/.data/pglite`. Tests use an in-memory PGlite.
- Migrations run automatically on startup. In development an empty database is seeded with a demo
  municipality (5 barangays, 4 evacuation centers, 2 relief points, 911 hotline, an active "Demo Typhoon",
  one admin and one responder). Logins: `SEED_*` values in `apps/api/.env` (see `.env.example`).
- `npm run db:reset -w @barangay/api` deletes the local dev database; `db:seed` seeds without starting the server;
  `db:generate` writes a new migration after a schema change.

**Staff auth & roles**

- `POST /auth/login` (rate-limited 20 per 15 min per IP), `POST /auth/logout`, `GET /auth/me`.
- Passwords hashed with **scrypt** (Node built-in), minimum 10 characters. Unknown email and wrong password
  return the same error and take the same time (dummy hash), so emails can't be probed.
- Opaque session tokens (only their SHA-256 is stored), 14-day sliding expiry. Deactivating a user or changing
  their password deletes their sessions immediately.
- Roles: `admin` (whole organization), `responder` (only assigned barangays — `barangayScope()`).
- Admin-only: `GET/POST /users`, `PATCH /users/:id` (an admin can't deactivate or demote themselves),
  `GET /audit-logs`.
- Residents' device tokens (`X-Device-Token`) are already recognised by the auth middleware; the endpoints
  that create them come in Step 4.

**Audit log** — every sign-in (and failed sign-in), sign-out and user change is recorded with actor, IP,
before/after (passwords and hashes never included).

**Tests** — `npm test` (Vitest): 12 API tests run against a fresh in-memory database each time
(login, case-insensitive email, same error for wrong password/unknown email, validation errors, roles,
user management, deactivation ends sessions, self-lockout, audit log content, audit log can't be changed).

**Verified 2026-12-05**: typecheck passes; 12/12 tests pass; dev server boots on PGlite, auto-seeds, and the
`.env` admin can sign in and call `/auth/me`.

## Step 3 — what was built

**API**

- `GET /bootstrap` (public): organization, barangays, facilities, hotlines, active incident — everything a
  phone needs offline, ~2 KB gzipped for the demo data. `Cache-Control: public, max-age=60,
stale-while-revalidate=600`, an ETag (unchanged data → 304 with no body), and a 30-second in-memory cache
  that every staff edit clears. Archived rows are left out.
- Facilities: `GET/POST /facilities`, `PATCH /facilities/:id` with **optimistic concurrency** — the edit must
  send the `version` it started from; if someone saved in between the answer is 409 `version_conflict` with
  the current facility, so nothing is silently overwritten. `POST /facilities/:id/headcount { delta }` for
  registration desks — applied atomically, never below zero.
- Responders can change only headcount, status, schedule and available items, and only in their barangays.
- Barangays, hotlines (`GET/POST/PATCH`, archive instead of delete), incidents (`GET/POST/PATCH`,
  `POST /incidents/:id/close`, only one active at a time), `PATCH /organization` (name, SMS number).
- Every change is audited (`facility.create/update/headcount`, `barangay.*`, `hotline.*`, `incident.*`,
  `organization.update`).
- Shared: `effectiveFacilityStatus()` — a center at or over capacity shows as **Full** even if staff
  forgot to change its status. `distanceKm()` (haversine) for nearest-first sorting (and later, duplicates).

**Web**

- **Dexie (IndexedDB)** database on the phone (`apps/web/src/lib/db.ts`). Screens read only from it, so they
  look the same online and offline.
- **Sync engine** (`lib/sync.ts`): refreshes reference data on app open, when the connection comes back, every
  5 minutes while on screen, and on the Refresh button. Replaces the saved copy in one transaction.
- **Connectivity** is now one shared monitor (`lib/connectivity.ts`); every real API call also reports
  whether it reached the server, so the offline banner reacts immediately.
- `apiFetch()` helper: JSON, 20 s timeout (2G), `NetworkError` vs `ApiError` (with the server's error code).
- **Evacuation Centers screen**: Evacuation centers / Relief points tabs with counts, barangay filter,
  status badge (Open green · Full amber · Closed grey — red stays reserved for emergencies), occupancy bar,
  schedule and available items, **Directions** (opens Google Maps), **Call** when there's a contact number,
  "Updated 5 minutes ago" per facility. "Show nearest first" asks for location only when pressed
  (GPS works without mobile data).
- **Hotlines screen**: 911 built in (shows even before the first download), then local and per-barangay
  hotlines, each a large Call button.
- "Saved on this phone · updated X ago" + Refresh on both screens; a clear "Not downloaded yet" message
  if the phone has never had signal.
- Home shows the **current emergency** (from the active incident) above the main buttons.

**Verified 2026-12-05**

- 27/27 API tests (15 new: bootstrap shape/no staff data/304/unknown org, facility create/permissions,
  version conflict, responder scope and allowed fields, concurrent headcount, archive, effective status,
  one active incident, duplicate barangay, hotline, SMS number normalisation, audit entries).
- Browser at 375 px, English and Tagalog: centers list, relief tab, nearest-first (location stubbed — the
  preview browser blocks GPS; the "couldn't get location" message also checked), hotlines.
- Admin added 185 arrivals via the API → resident pressed Refresh → card showed "305 of 300 · Full".
- **API stopped** → reloaded the centers screen: offline banner, saved list still shown, Refresh hidden.

## Step 4 — what was built

**Outbox protocol (API + web)** — the core of offline-first, built now because I'm Safe needs it:

- `POST /sync/push { ops: [{ opId, type, data }] }` (max 25 per batch) → per-op `applied` | `duplicate` |
  `rejected` + reason. Ops run in order, each checked on its own; unknown op types are rejected one by one
  (an old server never breaks a newer phone). Rate limit 30 batches/min per device.
- Op `resident.upsert`: registers the phone the first time (the `X-Device-Token` id must match; only the
  SHA-256 of the secret is stored; an id already taken by another secret → `device_mismatch`), afterwards
  replaces profile + household (member ids kept, so past check-ins still point at the right person).
- Op `check_in.create`: one per person; server fills in name, barangay, active incident; idempotent on the
  client UUID (a retry answers `duplicate`); phone clock times are never stored later than "now".
- `DELETE /residents/me` ("Remove my information"): erases names and phone numbers in residents, check-ins and
  help requests, deletes the household, retires the device token, audits `resident.erase`. Anonymous counts stay.
- Web `lib/outbox.ts`: everything is written to IndexedDB first, together with its op, in one transaction.
  Flushes on app open, reconnect, return to the app, every 5 min, and right after a new action. Failed
  batches back off exponentially (5 s → 5 min) **with ±50 % random jitter**; when the signal returns, retries are
  pulled forward to within 0–4 s (also jittered) so a barangay's phones don't all hit the server at once.
  A scheduled retry doubles as the "is the server back?" check.
- 502/503/504 from a proxy now count as "server unreachable" (found in testing: the offline banner disappeared
  when the API was down behind the Vite proxy; hosting load balancers behave the same).

**Resident screens**

- **Register this phone** (`/setup`): 1) plain-language privacy notice (EN/TL) + "I agree"; 2) name, barangay,
  optional mobile number (normalised to +63…), SMS alerts (only offered with a number), household members
  with age group (child / adult / senior). No password or email. Works offline.
- **I'm Safe** (`/safe`, asks to register first): "At home / safe place" or "At an evacuation center" (choose
  which; own barangay's centers first), tick who is safe (you + household, all ticked), one big green Send.
  Shows the last update with an honest status — "Saved on this phone — will be sent when there is signal" vs
  "Sent to your barangay". **Tell your family** opens the phone's share sheet (falls back to an SMS draft).
  Offline and still unsent: **"No data? Send by SMS"** pre-fills `SAFE <count> <name> <barangay>` (LIGTAS in
  Tagalog) to the LGU's SMS number, when one is set.
- **My information** (`/me`, also on Home): edit everything; shows whether the change has reached the
  barangay; link to the privacy notice; **Remove my information** (two-step confirm, needs internet) →
  back to Home with "Your information has been removed."
- **Privacy notice** page (`/privacy`). Notice version `2026-12-v1` is stored with each registration.
- Banner on every screen: "N updates saved on this phone, waiting for signal" (hidden for the first 15 s
  while online, so a normal send doesn't flash a warning).

**Verified 2026-12-07**

- 35/35 API tests (8 new: register + check-ins in one batch, retry → duplicate, per-op rejections in order,
  impostor device, missing token / oversized batch, household replace, SMS alerts need a number, erase).
- Browser (375 px): validation messages; register with a household member → I'm Safe at an evacuation center
  → "Sent to your barangay". **API stopped** → sent again → "Saved on this phone…" + both banners → API
  restarted → delivered automatically **18 s later** without reloading. Remove my information: server-registered
  profile and a never-sent profile both cleared from the phone (evacuation center list kept) → Home with
  confirmation.

## Photos on help requests (2026-12-10)

**Why:** a photo of the water level, the damage or the way in tells a rescue team what to bring before
they set out. It was on the Phase 2 list; it is built now because the project is first a portfolio
piece, and it shows the offline design under a harder load than a 300-byte request.

**What was built:**

- **Phone** (`lib/photos.ts`): Request Help has an optional "A photo" part (`components/Photo.tsx`): one
  button opens the phone's own chooser (camera or gallery). The photo is drawn again on a canvas, longest
  side 1,024 px, as a JPEG of about 100 KB (quality steps down, then the size, until it fits; never over
  200 KB). Drawing it again also drops the file's hidden details (EXIF), such as where it was taken. It is
  kept in IndexedDB (`photos`, Dexie version 5, as an ArrayBuffer since older iPhones can't keep Blobs) in
  the same transaction as the request, and sent only after the request has arrived (the request's settle
  handler and every sync pass call `sendPhotos()`). No signal: the outbox's backoff with jitter, and
  "signal came back" wakes waiting photos too. Refused for good (too big, not a JPEG, not this phone's
  request): kept on the phone, shown as not sent. The status page shows the photo and its state
  (waiting, sent, not sent). "Remove my information" clears it from the phone.
- **API:** `help_request_photos` (one per request, `bytea`, deleted with the request; migration
  `0007_help_request_photos.sql`). `PUT /residents/me/help-requests/:id/photo` takes the JPEG itself
  (`express.raw` on that path only, 200 KB limit, must start with FF D8 FF), only from the phone that made
  the request (404 otherwise), 10 a minute per phone; sending again replaces it, and the request's
  `updated_at` moves so responders' lists pick it up. `GET /help-requests/:id/photo` for staff who may
  see the request (`private, no-store`). The staff list has `hasPhoto`. Erasure deletes the photos
  outright (names are blanked, photos can show people or a home). The demo reset empties the table with
  the rest.
- **Staff screens:** a **Photo** flag on the request list; the request's page shows it under "Who and
  where", fetched when the page opens and not kept on the responder's phone.
- Photos are shown as `data:` images made while rendering (no object URLs to release, and the CSP
  already allows `data:`). The privacy notice now names photos (collect, on this phone):
  **`PRIVACY_NOTICE_VERSION` 2026-12-v3**, so registered residents are asked to read it again.
- Tests: 4 API tests (owner sends and staff see it with the list flag; replacing it; another phone, no
  phone, a PNG, a wrong type and 200 KB + 1 refused; a responder outside the barangay gets 404; erasure
  deletes it): **125 API tests**. One end-to-end test (a 2,000 × 1,500 PNG drawn in the page becomes a
  1,024-px JPEG, is sent after the request and seen by the admin): **12 tests, 16 runs**.
- Checked in the demo at phone size: a 506 KB picture became 15 KB; with **No signal** on the photo
  waited ("Waiting to send"), and when the signal came back the request arrived as #1011 and the photo
  followed; the responder's list showed the flag and the request's page the photo. No console errors.
- Resident bundle: **210.2 KB gzipped** (index 208.0 + workbox 2.2), from 207.9 KB.

## Interface push: PAGASA wind signal on the incident (2026-12-10)

**Why:** the screens had the bulletin's signal tags in the design system but nothing real to put in
them; a typhoon's wind signal is what every resident checks first. A drawn storm track would have been
invented data, so the LGU relays PAGASA's signal instead (a real PAGASA feed stays on the Phase 3 list).

**What was built:** `WIND_SIGNALS` (1–5) in `packages/shared`; `windSignal` on incidents (migration
`0006_incident_wind_signal.sql`, a 1–5 check), set by the admin on a typhoon (Settings → Incident) and
sent to residents in `/bootstrap`. `components/WindSignal.tsx` draws it as the bulletin's signal tag
(one-hue ramp, white ring on the sea) on Home's band and the dashboard's band. The demo typhoon is
Signal No. 2. One API test (set, sent, 6 refused, cleared): **121 API tests**.

## Interface redesign, part 4 — staff screens, the situation report and text threads (2026-12-10)

**What was built**

- **Frame and primitives:** the staff frame now wears the bulletin (ink masthead with "Responders",
  white menu bar, sticky 911 on phones) inside `BulletinContext`, so shared notices, fields and help tiles
  take the new look. `staff/ui.tsx` buttons, panels and titles, `formStyles.ts` fields and the status
  badges moved over; a script swapped 384 old navy classes across the staff screens for the bulletin
  tokens, then the screens were checked one by one (no sideways scrolling on 15 screens at 1280 and 390).
- **Status ramp:** request statuses are one hue, darker the more a request needs someone (new, seen, on
  the way), grey once closed; the dashboard's bars and map pins use the same ramp (it was navy, blue,
  orange, green). New tokens `signal-1/2/3`.
- **Dashboard:** a sea band with the incident and four readings; status, needs, map, barangays and
  centers as ruled sections. Bars are drawn in SVG.
- **Situation report** (`staff/report/StaffReport.tsx`, `/staff/report`, from the dashboard): the incident
  in six readings, requests per hour with the open backlog, time until a responder answered, tables by
  barangay and need, centers with supplies low or out. Built from the live summary and the request list
  on the device; prints on A4 with the app's frame hidden (`print:hidden`, an `@media print` block).
- **Request page:** a sea band with the request's track and the next step as the big white button; the
  details as ruled rows; the **text thread** beside them.
- **Text threads** (the Step 8 scope cut): `GET/POST /help-requests/:id/texts` (`sms/staff.ts`
  `requestThread`): the texts behind a request, the system's replies and staff replies, oldest first (a
  reply saved with its text sorts after it); staff text the person back through the normal SMS queue
  (≤ 300 characters, 10 a number an hour, audited, 404 outside the responder's barangays).
  `staff/TextThread.tsx` shows it as a conversation with a reply box. One API test: **120 API tests**.
- Sign-in's header and every remaining staff screen follow the same primitives.

**Fixed on the way:** four files edited through PowerShell's `Get-Content` came out with garbled `·` and
`—` (read as ANSI, saved with a BOM); repaired by reversing the mapping, and now checked before commits.

**Checked:** typecheck, lint, prettier; 120 API tests; all end-to-end runs; the dashboard, report and an SMS
request's page at 1280 and 390 px with no sideways scrolling and no console errors; a reply sent from the
thread appears as "Waiting to send".

## Interface redesign, part 3 — phones (2026-12-10)

**Why:** a resident in a typhoon opens the app on a small phone. Request Help had fallen below the fold
(the follow-up from part 2): at 360×740 on a first visit it ended 176 px under the 911 strip in English
and 310 px in Tagalog.

**What was built**

- **Home on phones:** Request Help and I'm Safe first, as two tiles side by side (`ActionCard compact`),
  then the bulletin band, open requests and the links. Tablets and laptops keep the band first.
- **A menu on phones and tablets** (`components/PhoneMenu.tsx`): a button beside EN/TL opens the resident
  screens, About and Privacy as ruled rows. Before, phones had only Back on inner screens.
- **Demo strip:** a short sentence beside the No signal switch on phones.
- **First-visit notice:** a short sentence and a close icon on phones.
- The end-to-end helper accepts either offline sentence.

**Checked:** on the production demo build, first visit with the notice showing, Request Help's whole tile
is above the 911 strip at 360×740 (bottom 397 px of 649 in English, 464 in Tagalog) and 390×844 (374 and
415 of 753). Menu open, Escape and link close it. 15/15 end-to-end runs pass.

## Interface push: relief supply levels (2026-12-10)

**Why:** the relief inventory on the Phase 2 list, in a form a resident can read at a glance and a busy
desk can keep current: no counts, three levels.

**What was built**

- `SUPPLY_ITEMS` (water, food packs, rice, hygiene kits, medicine, blankets, baby supplies) and
  `SUPPLY_LEVELS` (plenty, low, out) in `packages/shared`; `supplies` on facilities (each item at most
  once), a `jsonb` column with migration `0005_facility_supplies.sql`, in `/bootstrap` for residents.
  Responders may set it for their barangays, like headcount and status. Older copies saved on phones
  read as "no supplies" until the next refresh.
- Residents (`components/Supplies.tsx`): each center and relief point lists its supplies under its name,
  an icon and three bars for the level; "out" takes the amber flag, as FULL does; a legend above the
  list. The free-text "available" line shows only where no supplies are set.
- Staff (`StaffCenterEdit.tsx`): one level per supply ("Not stocked" to leave it off), kept through the
  edit-conflict merge like the other fields.
- Demo data: the centers and relief points report a mix of levels.
- One API test (saved, sent to residents, each item once, unknown items refused): **119 API tests**.

## Interface redesign, part 2 (second round) — every other resident screen (2026-12-10)

**What was built**

- `components/ResidentPage.tsx`: every resident screen but Home opens with a sea title band (Back, the
  title in condensed capitals, an "as of" stamp or intro, an optional row of readings) over the content
  on paper. The frame (`Layout.tsx`) now gives every resident route the full width; pages set their own.
- **Evacuation Centers:** the band reads "3/4 centers open · 305 people in centers · 625 spaces left"
  from the saved data, with the stamp and Refresh. Centers and relief points are ruled rows with column
  heads on laptops (`Facilities.tsx`, replacing `FacilityCard.tsx`), space bars drawn in SVG, the amber
  FULL flag, Directions and Call.
- **Hotlines:** ruled tables, numbers set large; when the LGU has added none of its own, it says so (the
  demo has only 911; no invented numbers, since a made-up number could ring a real person).
- **Request Help:** condensed section titles, bulletin choice tiles and fields (`Field.tsx`,
  `HelpFields.tsx`, both still navy on staff screens), the red send in condensed capitals, and on laptops
  a "What happens next" panel: the five steps a request takes, and the SMS route when the LGU has a number.
- **Help status:** the request's progress is now a dated track in the band (`RequestTrack.tsx`): saved,
  sent, seen, on the way, resolved, with times and the reference number; the step it waits on is amber.
  Below: what to do, numbered "while you wait" tips, and what was sent as label/value rows.
- **I'm Safe, My information, setup, Privacy, About, Not found:** the same band and ruled sections; I'm
  Safe's send is ink (green is gone: no second accent); setup shows its two steps as readings in the band;
  About's "at a glance" is a readings table.
- Text: new keys for the readings, the track, "what happens next" and the profile intro (EN and TL).

**Checked:** typecheck, lint, prettier; 15/15 end-to-end runs; no sideways scrolling on nine resident
screens at 1280 and 390 px; no console errors.

## Interface push: the demo's "No signal" switch (2026-12-10)

**Why:** the project is first a portfolio piece (your call, 2026-12-10), and its best feature, a help
request that survives no signal, was invisible unless a visitor turned off their own Wi-Fi.

**What was built**

- `lib/connectivity.ts`: a demo switch (`setNoSignal`, kept for the tab in sessionStorage) and
  `deviceOnline()`, which replaces `navigator.onLine` in the monitor and the outbox. While it is on,
  `apiFetch` fails before anything leaves the phone (`NetworkError`, reported as unreachable) and the
  health check answers false, so the app takes exactly the path it takes with no network. Switching it
  back runs the normal "signal came back" path: check, resend the outbox, refresh.
- `components/SignalSwitch.tsx` in the demo strip (both frames): "Try with no signal" ("No signal" on
  phones); while the signal is off it is filled ink and reads "Bring the signal back". On phones it drops
  to its own row so the demo sentence keeps its width.
- `ConnectivityBanner.tsx`: with the switch on, the offline notice says what to try.
- The portfolio page's fine print points to the switch.
- `e2e/no-signal.spec.ts`: switches the signal off, reloads (still off), sends a request that waits on
  the phone, brings the signal back and sees the reference number. It marks `/bootstrap` as the demo's,
  since the switch shows on the demo only.

**Checked:** typecheck, lint, prettier; the new test and the offline test (desktop and phone) pass; in
the demo a request waited as "Saved on this phone — not sent yet" and went out as #1011 a few seconds after
the signal came back.

## Interface redesign, part 2 (first round) — residents' frame and Home (2026-12-09)

**Your answers:** the new look at every screen size now (laptop designed properly, phones keep their
one-column layout until part 3); Barlow Condensed for headings only, body text in the phone's own font;
frame and Home first, then the other pages; staff keep the navy look until part 4. Of three Home layouts
you chose **"Alerts as a track"**.

**What was built**

- **Home's bulletin band** (`components/AlertTrack.tsx`): a sea-blue band with the chart's hairline grid. It
  shows the emergency's name in condensed capitals, "From {LGU} · As of {time}" (when this phone last saved
  the information) and Refresh when online. Below that is a **dated track**: the emergency's start, each LGU
  alert (up to 5, last 72 h, only those for the resident's barangay or everyone) and "Now" sit as points on
  a cased ink line, with a dashed line ahead of "Now". Choosing a point (click, tap, or arrow keys / Home /
  End: one tab stop, ARIA tabs) opens its text in the white panel beside it. The newest alert is open by
  default. With no emergency and no alerts the band says "No emergency declared"; before the first
  download it says so. Replaces `LguAlerts.tsx` (deleted).
- **Below the band:** open help requests (red outline), Request Help (solid red) beside I'm Safe (ink
  outline), the privacy-changed reminder. On laptops there are two ruled tables: evacuation centers
  ("as of" stamp, space bars, FULL on an amber flag) and hotlines (911 in red). On phones the list of
  links stays.
- **Frame** (`components/Layout.tsx`): residents and staff now have separate frames, so the staff side is
  untouched. Residents get a white demo strip with an amber DEMO flag and an ink masthead with the name in
  condensed capitals plus the LGU's name. The white menu, red 911 button and phone 911 strip are restyled,
  and the footer is ink.
- **Notices** (`Alert.tsx`, `PwaStatus.tsx`, `DemoBanner.tsx`): they look different inside the residents'
  frame (`components/bulletin.ts` context). Information and confirmations are fully bordered with a light
  sea wash; offline is white with a 2px ink border. Staff screens keep the old notices.
- **Tokens and type** (`index.css`): `chart` (ink), `chart-2`, `chart-soft`, `sea`, `sea-ink`, `sea-wash`,
  `paper`, `rule`, `signal-amber`, and `font-display`. The old navy tokens stay for staff screens.
  `src/fonts/` holds Barlow Condensed 700 (latin only, **15 KB, precached**: `woff2` added to the service
  worker's list; the portfolio's own copies stay `showcase-*` and are not precached). Resident screens have
  an ink focus ring with a white halo and amber text selection. The old orange focus rule moved into
  Tailwind's base layer: as unlayered CSS it had beaten every component's own focus style.
- **Text:** a new `bulletin` group in `en.json` / `tl.json`; `alerts.earlier_*` was removed.
  `lib/format.ts` gained `formatClock`, `formatDay` and `sameDay`.
- **Recorded:** `apps/web/DESIGN.md` (with `.impeccable/design.json`) was merged to cover the resident
  frame and Home beside the portfolio page. The direction is in
  `apps/web/.impeccable/surfaces/src-pages-home-tsx.md`.

**Design review.** Impeccable's finish reviewer returned "fix" with six items, all addressed:

- Phone track points had no dates. Now times always show, and the day shows when it isn't today. Phones
  label only the two ends from six points up.
- Request Help had fallen too low on phones. The band was tightened, "What do you need?" is screen-reader
  only below tablet width, and "For everyone in …" is hidden on phones.
- The offline notice used amber. It is now white with an ink border.
- A "now" stamp read like the track's "Now" point. It now says "just now".
- Focus on the sea was too faint. It is now a white ring.
- DESIGN.md is updated.

A second pass caught a regression: phone labels had dropped "Dec 8". That is fixed. The last pass found
that text selection had the same cascade problem as the focus ring: the old periwinkle `::selection` rule
was unlayered, so it beat the residents' amber. That rule moved into the base layer too. Verdict:
**ship**. It covers the review's fixes, all resolved, not a fresh look at the whole surface.

**Checked:**

- Typecheck, lint and prettier pass. 14/14 end-to-end runs pass. The production demo build runs under the
  real CSP: the font loads, and the only console item is zod's own `Function("")` probe, which was there
  before and is caught.
- No sideways scrolling at 360, 390, 1280 and 1440 in English and Tagalog. A test with seven track points
  (an alert from yesterday included) also passes.
- Keyboard along the track, offline state, and staff screens: the old masthead and orange focus are
  unchanged.
- At 390×844 the whole Request Help card sits above the 911 strip.

**Cost:** resident JS 196.1 → 199.0 KB gzipped, CSS 7.0 → 8.4 KB, plus the 15 KB font.

## Interface redesign, part 1 — the demo's portfolio page (2026-12-09)

**Why:** the public demo opened straight onto the residents' Home. Someone arriving from a portfolio or CV
link (recruiters, employers) saw a phone app with no explanation of what is special about it: the request
that survives no signal, plain SMS from any phone, the responders' board, the engineering behind it.

**Direction.** The user chose a bolder redesign, laptop first, keeping only the house logo as binding (not
the navy or the formal tone). Of seven grounded directions the user picked **"Typhoon Bulletin"**: the
project told the way a PAGASA bulletin tells a storm. It is recorded in
`apps/web/.impeccable/surfaces/src-pages-landing-tsx.md` (brief and direction contract) and
`apps/web/PRODUCT.md` (product context for the design work).

**What was built**

- `lib/showcase.ts`, `App.tsx`: with `VITE_SHOWCASE=true` (demo builds only) `/` is the portfolio page and
  residents' Home is `/home`; the menu, logo, back links, Not found, My information and Setup all point
  there, and the installed app starts there (`vite.config.ts`). `npm run demo` sets it; the screenshot
  script uses `/home`. Any other build has no trace of the page (the test is written out in `App.tsx` so
  the bundler can drop the files).
- `showcase/Showcase.tsx`: an ink masthead (logo, EN/TL, Code on GitHub); the hero, a sea-blue **track
  map** of the fictional municipality (`TrackChart.tsx`) with one help request plotted as the storm's
  track: five dated points from 1:37 PM "Saved on the phone" to 3:12 PM "Resolved". Pointing at, tapping or
  arrowing to a point shows that moment's screen (`StageInset.tsx`: the phone's outbox, the SMS and its
  real reply, the responders' board, "on the way", resolved), worded like the app itself. Evacuation
  centers on the map show **live numbers from the demo** (the app's own `/bootstrap` copy). A title box
  at the chart's top left says when those numbers are from, or that the free server is waking. Every
  point is labelled with its time and stage; phones, with no room beside the points, show the chosen
  point's label in the open sea at the top right. Below: the three connectivity "signals" table (2G, no data, no
  smartphone), the responders' side with a live table set like the bulletin's others (its own "as of" stamp, centers
  with bars on equal tracks, the total, the latest alert), the
  measured results (load test, 118 API tests, 10 E2E tests in 14 runs, payload, languages, CSP), and a closing section.
- Text in `i18n/showcase.en.json` / `showcase.tl.json`, its own i18n namespace `showcase`: loaded with the
  page only, and keeping its keys apart keeps the app's key types small (two helpers in `HelpStatus.tsx`
  and `ManageTexts.tsx` now say `TFunction<'translation'>`).
- `showcase.css`, plain CSS scoped to `.sc` (Tailwind ignores the folder), fonts **Barlow** and **Barlow
  Condensed** self-hosted (the CSP allows only this site's fonts). The page sizes its type from 16 px; the
  app's 18 px comes back on leaving it. Track plotting is the one animation; none under reduced motion.
- Files are named `showcase-*` and kept out of the service worker's precache: residents never download
  them. The page: 12 KB JS + 4.6 KB CSS gzipped, plus the fonts.

**Design review.** A finish review against the direction contract said "ship after fixes": label the points
with their stages, move the live stamp to the chart's top left, let the next section's heading show above a
laptop's fold, state the end-to-end count truthfully (10 tests, 14 runs), stop the phone legend promising
counts it hides, 44 px touch targets, and carry the bulletin look below the fold (the dark live card became
a ruled table). All done except section numbers, which would read as the same numbering as "Signal No.
1–3" beside them. The re-review's verdict: **ship**.

**Recorded:** `apps/web/DESIGN.md` (with `apps/web/.impeccable/design.json`) now describes the Typhoon
Bulletin look as built: colors, type, tables, the track chart, motion and the rules (red only in the logo,
Request Help and 911; amber marks "this one"). It covers the visual design only; this file's companion
`docs/DESIGN.md` stays the product design. Only the portfolio page uses the new look so far.

**Checked:** typecheck, lint, prettier, 14/14 end-to-end runs, a regular build (no `showcase-` files), the
demo's production build under the real CSP (fonts load, no console errors or violations). A script checked
every pair of chart labels, centers, points, point labels, title box and moment panel for overlap, with each
point chosen in turn, at 14 widths from 360 to 1920 px in English and Tagalog: none, and no sideways
scrolling. The next section's heading starts above the fold at 1440×900 and 1280×800. Every link and button
is at least 44×44 px. Keyboard: one tab stop for the track, arrow keys and Home/End move along it.

## After Phase 1 — go-live rehearsal (2026-12-08)

**Why:** every test so far used PGlite inside the API process, with the web app and API on one origin.
Production is different: the `pg` driver over the network to Neon, the web app on Cloudflare Pages and the
API on Render (two origins), a database that sleeps, a fresh `npm ci` on the host. The rehearsal ran that
setup on this computer before going live.

**How:** PGlite served over the Postgres wire protocol (`@electric-sql/pglite-socket`, installed in a
temporary folder only, not a project dependency) stood in for Neon. A clean clone of `phase-1` was installed
and built with Render's and Pages' exact commands, the API started with the `render.yaml` settings
(`NODE_ENV=production`, `DEMO_MODE`), and the web build served on another port with its `_headers`.

**Passed as it was**

- All API tests (then 111) also pass on the production `pg` driver: the suite was pointed at the wire-protocol
  server for one run. Counts, timestamps and the staff list cursor (`to_char` in SQL) come back the same as
  on PGlite.
- Clean install and both builds; migrations and the demo build on first start; restart keeps the data and
  does not rebuild the demo; health check.
- In the browser across origins: home data, a help request (#1011), staff one-click sign-in, dashboard
  counts, the request list and its update cursor, the SMS simulator, CORS for an unknown site (refused),
  and the security headers (`connect-src` lists the API).
- Offline: with the API down the app said "No connection", registered a resident and saved "I'm Safe";
  when the API came back both were sent on their own.

**Found and fixed**

- **Crash when the database drops connections (critical).** Neon closes idle connections when it
  scales to zero, and node-postgres reports that as an `error` event on the pool; with no listener Node
  stopped the whole API. Reproduced by stopping the database under a running API. Now logged ("Database
  connection lost…") and the next query opens a new connection; requests fail fast after 10 s instead of
  hanging (`db/client.ts`). During the outage `/bootstrap` still answered from its cache.
- **The free database would run out mid-month.** The SMS worker queried the database every 2 seconds, and
  the demo checked its reset every 10 minutes, so Neon could never sleep. Its free plan allows about 400
  awake hours a month (100 CU-hours at 0.25 CU), fewer than a month's 730. The worker now polls only for a
  minute after the last real request (`/health` doesn't count), while texts are waiting or being retried,
  and when woken after the nightly rebuild; the rebuild is one timer for the next 3:00 AM. Verified: with only
  `/health` pings the API made no database calls at all (`sms/queue.ts`, `server.ts`).
- **Typos in host settings:** `CORS_ORIGINS` and `VITE_API_URL` ending in `/` used to break every request
  (the browser's Origin never ends in `/`; the API address gave `//api`). Both are trimmed now.
- **Cross-origin round trips:** browsers checked permission (`OPTIONS`) before every call; the answer is now
  remembered for 2 hours. Requests with a changing address (`/sync/pull?since=`) still pay it, noted in
  DEPLOYMENT.md (serve the API under the site's domain for a real deployment).
- **Mistyped addresses:** an unknown page said "This service is not available yet" (Step 1 placeholder);
  an unknown staff address showed an empty screen. Now a "Page not found" page with a way home, and
  unknown staff addresses go to the request list.
- **Proxy count:** `TRUST_PROXY` setting (default 1) instead of editing code, with how to tell it's wrong.

**Checked:** 118 API tests, lint, typecheck, Prettier, build, E2E (see the commit).

## After Phase 1 — full code review and fixes (2026-12-08)

**Why:** before the project goes in a portfolio, every part was reviewed at the deepest level: five
reviewers from different angles (line by line, removed behaviour, callers across files, language
pitfalls, caches and wrappers) plus the project conventions. Each finding was then checked by a separate
verifier, most by running the real API against PGlite, and a final sweep looked for gaps. Hands-on checks
in the browser (phone and laptop sizes, English and Tagalog, offline) ran alongside.

**Fixed: residents**

- **People count:** erasing "1" to type "5" gave "15" (the box refilled itself). It can now be empty while typing.
- **After a new version is deployed:** the staff screens used to show "Signing in needs internet" while
  online, and stayed broken until a reload. Now "Try again" works, and the message says what happened
  (`components/LazyScreen.tsx`).
- **Registration order:** saving the profile twice offline used to move the registration behind check-ins
  queued after it (refused as "not registered"). It now keeps its place in the queue.
- **"Remove my information":**
  - It waits for anything already on its way, so a profile save landing after the erase can no longer
    put the name back. The server also refuses that save (`erased`).
  - It keeps a signed-in responder's unsent updates.
  - Household member ids stay (without names), so the dashboard still counts a family as its people.
- **Cancel:** a status check that was already running can no longer undo a cancel that just went through.
- **Center list:** the 5-minute refresh always asks the server (a cheap 304 when nothing changed).
  Before, the browser could hand back a copy up to 10 minutes old, saved as "updated just now".
- **Connectivity:** one failed request no longer freezes the app as offline for 2 minutes. It checks
  again in 10 s.
- **Outbox:** a batch too big for the server (413) is split, instead of blocking everything behind it forever.

**Fixed: responders and admins**

- **Request list:**
  - The first load cut the list at 500, dropping the longest-waiting open requests. Every open
    request now loads, and changes come in pages.
  - Changing a responder's barangays or role now rebuilds their list (the cursor carries the area).
  - A refresh that finishes after sign-out, or after someone else signs in, no longer writes into the
    new person's list or marks their session expired.
  - A slow response can't replace a newer status.
- **Alerts:** editing the draft while "Review" was loading used to send the old text. Stale previews are
  now dropped.
- **Text log:** "Show older" skipped most of a large alert's texts (they share one timestamp). It now
  pages by message id, shows an error if it fails, and ignores a page for an old filter.
- **Staff tab bar:** it overflowed on a 375 px phone (admin, 4 tabs) and sat 16 px off on laptops.
  Fixed, along with the Tagalog desktop menu wrapping at 1024 px.

**Fixed: SMS**

- **Punctuation after the keyword:** "Tulong,baha", "HELP,RESCUE 5 …" and "SOS-sagip" were not
  recognized as HELP at all. They are now.
- **Names that contain a place:** in SAFE and REG, the barangay is now the last place named ("SAFE 3
  Ana Mabini Santa Cruz" → Santa Cruz).
- **Merged requests:**
  - CANCEL used to follow a merge and cancel another family's request. It now cancels only the
    sender's own report and tells the main request's responders.
  - When a family cancels a request others were merged into, those reports go back on the list as
    possible duplicates (by app or SMS), instead of staying open but hidden.
  - A new HELP is never added as a note to a closed request.
- **Send queue:**
  - A withdrawn alert could still go out from texts that were mid-send. They are now cancelled too,
    and a failed send can't re-queue them.
  - The same number twice in one bulk call no longer breaks the queue.
  - A gateway "already have this message" (409) after a timeout counts as sent.
- **Gateway webhook:** it now accepts batches up to 512 KB. The 32 KB limit refused a phone's backlog on
  every retry.

**Fixed: API, demo and setup**

- **Bad ids:** a malformed device token or id gave a 500 on every route. Ids are now checked as real
  UUIDs. `/audit-logs` paging values are validated (a negative limit used to remove the cap).
- **Blank `.env` values** (`DEMO_MODE=`) mean "not set" instead of stopping the server.
- **/bootstrap cache:** a build that read data before an edit is no longer kept for 30 s. Requests
  that miss the cache at the same moment share one build.
- **Public demo:**
  - The audit log hides IP addresses (visitors share one admin account).
  - The one-click sign-in has its own rate limit, and a 429 shows "too many attempts".
  - A half-built nightly reset is retried at the next check.
  - The API answers 503 while the reset runs.
  - A phone the reset forgot registers again the first time a check-in is refused.
- **E2E:** the scope test passed even when nothing had loaded. It now waits for a covered request first,
  then checks by landmark.
- **Conventions:** the remaining duplicated domain strings (staff statuses, event actors, facility
  kinds and statuses, language unions) now come from `packages/shared/src/constants.ts`.

**Not changed (decisions for later):** "Remove my information" erases what the app sent. It does not
erase a separate SMS registration (REG) from the same number, or the SMS log (Q8). The demo's nightly
rebuild still takes a few seconds; the 503 covers it.

**Found by the final sweep (and fixed):**

- A too-late CANCEL from a merged report landed on that hidden report. It now reaches the main
  request's responders, by app or by SMS.
- List pages could skip rows that share one instant (an incident adopting hundreds of requests at once).
  Page cursors now carry the database's exact time and the row id.
- A failed demo build at startup crashed the server, so the host restarted it in a loop. It now logs
  and retries in 10 minutes.
- In the text log, a late "Show older" reply could hide the "Older" button under a new filter.
- A refused check-in could register the phone again while "Remove my information" was running. It now
  re-registers only in one transaction that sees the phone's current data, and never during an erase.
- A responder was offered "Open #…" and "Merge into #…" for a possible duplicate in a barangay they
  don't cover (the button gave "not found"). Only duplicates they may open are named now.

**Checked:** Prettier, lint (0 warnings), type check, API tests (111, up from 100), build, E2E (14), and
in the browser (people count, admin tab bar at 375 and 1280 px, the list cursor, the update flow).

**Sizes:** resident JS 196.0 KB gzip (+0.9 KB).

## After Phase 1 — portfolio readiness: tests, CI, public demo (2026-12-08)

**Why:** the project goes in a portfolio, so a visitor must be able to try all of it (including the staff
side) without an account, and a reviewer must be able to see that it really works: real API, real
database, tested end to end, nothing mocked on screen.

**End-to-end tests (Playwright, `npm run test:e2e`, 10 tests in 14 runs: the `phone` project repeats the
resident and offline tests)**

- `playwright.config.ts` starts a real API on :3100 (in-memory PGlite, `PGLITE_DIR=memory://`) and the
  **production build** with `vite preview` on :4300, so the service worker is the real one.
- `e2e/resident.spec.ts`: home, centers, hotlines, registration and I'm Safe, Tagalog that persists.
- `e2e/help-loop.spec.ts`: the whole loop. A resident asks for help → a responder acknowledges and goes →
  the resident sees "on the way" → resolved. Plus barangay scope (a responder doesn't see other barangays).
- `e2e/staff.spec.ts`: a text through the SMS simulator becomes a request, an alert reaches residents, the
  dashboard, a wrong password.
- `e2e/offline.spec.ts`: with **no network**, the app reloads from the phone's copy, shows saved data and
  keeps a help request ("No reference number yet"); with the network back it sends it by itself.
- Desktop (1280 × 800) and phone (Pixel 7) projects. Locally it uses the installed Chrome; CI installs
  Chromium.

**Lint and CI**

- **Oxlint** (`npm run lint`, `.oxlintrc.json`): correctness rules as errors, suspicious ones as warnings,
  plus React, hooks, jsx-a11y, import and Vitest plugins. Fixed what it found (refs updated during render
  in `staff/ui.tsx` and `DashboardMap.tsx`, a useless spread, label checks).
- `.github/workflows/ci.yml`: Prettier check, lint, type check (now including `e2e/`), API tests, build,
  E2E; the Playwright report is uploaded when it fails. Runs on pushes to `main` and on pull requests.

**Public demo mode (`DEMO_MODE=true`, [DESIGN.md §10](DESIGN.md#10-public-demo))**

- `apps/api/src/demo/`: `reset.ts` empties every table and rebuilds the demo organization, `activity.ts`
  creates a believable few hours of a typhoon **through the real endpoints** (a private copy of the API
  on a random local port: sync push, staff actions, `/sms/simulate`, `/broadcasts`), `schedule.ts` says
  when (daily at 3:00 AM Manila; checked at start and every 10 minutes).
- `POST /auth/demo` signs in as the demo admin or responder with one click (404 outside demo mode).
  Staff accounts and organization settings answer `403 demo_locked` in the demo.
- `/bootstrap` says `demo: true`; the web app shows an amber **DEMO** strip on every screen and the
  "Try the staff screens" panel on the staff sign-in page, which says "Starting the demo server…" when the
  free host is waking up.
- The SMS simulator (renamed **Try a text**) works in the demo too; texts never leave the server.
- Startup refuses `DEMO_MODE` with a real SMS provider or another organization slug, and the reset refuses
  a database that holds any organization other than `demo`.
- `npm run demo` (`scripts/dev-demo.mjs`) runs it locally on :3200 + :5174, in memory, alongside
  `npm run dev`; `npm run demo -- api preview` serves the production build on :4174 instead.

**Deployment and README**

- `render.yaml` (Render Blueprint for the demo API, free plan, Singapore) and a "Public demo" section in
  [DEPLOYMENT.md](DEPLOYMENT.md): Neon → Render → Cloudflare Pages → check.
- Connectivity: when the server can't be reached but the phone is online, it retries after 10 s, then
  doubles up to the normal 2 min, so a sleeping free server is noticed soon after it wakes.
- `README.md` rewritten for visitors: what it is, screenshots, how it works, what is real and what is
  simulated, tests, architecture, how to run it. `npm run screenshots` (`scripts/screenshots.mjs`)
  retakes the nine pictures in `docs/screenshots/` from the local demo, including a real offline one.
- Home: the hotline buttons use two columns (three made "Emergency hotline 911" wrap at 1280 px).

**Checked:** Prettier, lint (0 errors), type check, API tests (100), build, E2E (14) and the demo in the
browser at 1280 px and on a phone size (banner, one-click admin, dashboard numbers, simulator, offline).

**Sizes:** resident JS 195.1 KB gzip (+0.2 KB: the demo strip and the retry backoff).

## After Phase 1 — desktop layout and About page (2026-12-08)

**Why:** on a laptop every resident screen was a 36 rem phone column in the middle of a grey page — it
looked like a phone app, not a website (the user wants it in their portfolio, and LGU staff and relatives
abroad do open it on computers). Phones and tablets keep the layout they had.

**What changed (≥ 1024 px only, except where noted)**

- `components/Layout.tsx`: full-width navy masthead (all sizes) with the red **911 · Call** button on
  laptops; a white **menu bar** (Home, Request Help in red, I'm Safe, Evacuation Centers, Hotlines, My
  information; current page underlined) for resident screens; status notices aligned with the content;
  content up to 72 rem; forms and the privacy notice in a 48 rem column (chosen by route, so every branch of
  a page gets it). The 911 strip stays on phones and tablets and is a plain container now (two `<footer>`
  landmarks on one page confused screen readers).
- `components/SiteFooter.tsx` (all sizes): navy footer with the LGU, the **SMS fallback number** and links to
  About, Privacy notice and Staff sign-in (the "Responder or staff? Sign in" link moved here from Home).
- **Home**: two columns — left: your open requests, the two actions side by side (from 1280 px), and
  **hotline call buttons**; right: LGU alerts and an **evacuation-centers panel** (open ones first, most free
  places first, with occupancy and status). Phones still see the link list (`components/HomePanels.tsx`).
- **Evacuation Centers**: tabs and filters in one toolbar row; cards in a 2–3 column grid with the buttons
  aligned at the bottom. **Hotlines**: groups in two columns. Page titles one size larger.
- **About this app** (`/about`, EN/TL): what residents can do, offline use, SMS for phones without data,
  the staff side, privacy (links to the notice), how it is built, and an "At a glance" list.
- `index.css`: selection colour, caret, `accent-color` and scrollbar from the palette.

**Checked in the browser** at 1440 px (home, centers, help form, hotlines, about, staff sign-in, staff
dashboard), 820 px (tablet: single column, full-width masthead) and 375 px (phone: unchanged, no sideways
scrolling, footer above the 911 strip). Screen-reader landmarks: banner, "Main menu", main, one footer.

**Sizes:** resident JS 194.9 KB gzip (+4.2 KB: the About text in two languages and the layout); CSS 6.8 KB.

## Step 10 — what was built

**Load test** (`loadtest/`)

- The scenario from DESIGN §7: **5,000 phones reconnect within 60 s** after a typhoon. Each phone fetches
  the reference data (80 % already have a copy and send `If-None-Match`), 70 % send I'm Safe, 10 % a help
  request, then pull updates. `reconnect-storm.js` is the k6 version (for staging, before the pilot);
  `run.mjs` runs the same scenario with plain Node, nothing to install. **Never against production:**
  they create fake residents and help requests.
- Pass = under 1 % errors, p95 under 500 ms (reference data), 2 s (push), 1 s (pull).
- Results on the development laptop (API and PGlite in one Node process — the weakest setup):

  | Load                          | Requests       | p95 data / push / pull | Result                                |
  | ----------------------------- | -------------- | ---------------------- | ------------------------------------- |
  | 5,000 phones in 60 s (target) | 9,480 (158/s)  | 12 / 18 / 11 ms        | Pass, no errors                       |
  | 7,000 phones in 60 s          | 13,315 (222/s) | 501 / 412 / 412 ms     | No errors, just over the 500 ms bar   |
  | 5,000 phones in 15 s          | —              | seconds                | Fail: overloaded, connections refused |

  Clean limit ≈ **110 phones/s**, 30 % above the target. Production (separate Postgres, CDN in front of
  `/bootstrap`) should do better; DEPLOYMENT.md §7 says how to measure it on staging.

**Cheaper `/bootstrap`:** the in-memory cache now keeps the serialized JSON and its ETag, so a phone that
already has the data gets `304` with no database query, no `JSON.stringify` and no hashing (79 % of the
reference-data requests in the test). Org slugs are looked up once. Found while testing: `fetch()` adds
`Cache-Control: no-cache` to hand-made `If-None-Match` requests and Express then never answers 304; the
runner sends `max-age=0` like a browser does. The app itself is unaffected.

**Security headers:** the web build writes `dist/_headers` (Cloudflare Pages / Netlify) and `vite preview`
sends the same: strict CSP without `'unsafe-inline'` (API and tile hosts from `VITE_API_URL` /
`VITE_MAP_TILE_URL`), `nosniff`, `Referrer-Policy`, `Permissions-Policy` (location only), `X-Frame-Options`,
HSTS; `/assets/*` cached a year, `sw.js` always revalidated. To make that possible the dashboard map's CSS
is now a normal staff-only stylesheet (Leaflet used to inject a `<style>` tag) and its markers are built
with the DOM. Staff stylesheets get the `staff-` prefix too, so the service worker doesn't precache them.
Checked with the headers on: dashboard + map, alerts, centers, settings, texts, and the resident screens —
no CSP violations.

**Privacy notice pass** (notice version **`2026-12-v2`**)

- New text (EN/TL): help requests may include health details; texts sent to the LGU number are kept;
  sending alerts is a purpose; the companies that host the app and deliver texts handle data for the LGU
  under an agreement; a **Text alerts** section (how to stop them: STOP or untick the box); an **On this
  phone** section (saved for offline use, visible to anyone using the phone, removed by "Remove my
  information").
- **DPO contact:** new organization setting (Settings → Organization, migration `0004`), sent in
  `/bootstrap` and shown in the notice when set. Empty box = none; leaving the field out of a `PATCH` keeps it.
- **Asking again:** someone who agreed to an older version sees "The privacy notice has changed" on the
  home screen, below Request Help and I'm Safe; the notice page then has the "I agree" box. Agreeing
  re-sends the profile with the new version and time through the outbox (works offline). Nothing is blocked
  while they haven't. People who texted REG are recorded as `sms:<version>`.

**First organization in production:** `npm run db:setup -w @barangay/api -- --slug … --name … --admin-name …
--admin-email …` creates the organization and its first admin with a generated password shown once,
audited as `organization.setup`, refusing taken slugs and emails. Before this there was no way to start a
production API: it needs its organization, and the demo seed refuses production.

**Smaller fixes:** a new screen now opens at the top (the router kept the previous screen's scroll
position, so a tap low on the home screen could land in the middle of a form; Back still restores).

**[DEPLOYMENT.md](DEPLOYMENT.md):** what runs where, Neon, the setup command, API settings, Cloudflare
Pages, checks after deploying, the gateway phone and Semaphore checks, the load test on staging, backups
and monitoring, and the **pilot checklist** (privacy, language, phones and people, data).

**Tests:** 4 new (privacy contact; setup creates a working admin, audits without the password, refuses
duplicates and bad slugs). **90 API tests in all.**

**Checked in the browser:** registered a test resident (notice v2 shown in Setup), set its consent back to
v1 → reminder on home → notice page → agreed → saved as v2 and sent, reminder gone; set the DPO contact as
admin → audited with before/after → shown in the notice in English and Tagalog; signed out.

**Sizes:** resident bundle 190.7 KB gzip (+1.2 KB: the longer notice and the reminder).

## Step 9 — what was built

**What an admin does:** Alerts → write the message (English, optional Tagalog) → everyone or chosen
barangays → "Also send as a text message" → **Check before sending** → sees exactly who gets it, the text
as phones will show it, SMS count and cost → **Send alert**. A wrong alert can be **withdrawn**.

**Shared** (`packages/shared/src/api/broadcasts.ts`)

- `BroadcastInput` (`bodyEn`, `bodyTl?`, `targetBarangayIds` — empty = everyone, `sendSms`), max 450
  characters (three SMS). `BroadcastPreview`, `Broadcast` (staff view with delivery counts) and `Alert`
  (the public copy residents get: text, barangays, time — no names, numbers or counts).
- `/bootstrap` now carries `alerts`: not withdrawn, from the last 72 h, newest 5.

**API** (`apps/api/src/broadcasts/`, `routes/broadcasts.ts`; migration `0003`)

- **Who gets a text:** numbers with SMS alerts on (app checkbox or REG) in the chosen barangays, **one
  text per number** — a family phone shared by several profiles gets one, in the language of the profile
  updated last. A number where any profile texted **STOP** is left out, even if someone ticked "SMS alerts"
  in the app later: STOP came from the phone itself. Texting **REG** lifts STOP for every profile on that number.
- **The text** is `<org name>: <message>`, run through `toGsm7` (curly quotes, accents, emoji replaced so
  it stays in 160-character SMS). The preview says when something was replaced and how many SMS each is.
- **Cost** = numbers × SMS each × `SMS_COST_PER_SEGMENT` (blank until that's set on the server).
- `POST /broadcasts/preview` (admin) sends nothing. `POST /broadcasts` (admin) works out the recipients
  again **inside the transaction** (people keep registering during a disaster), saves the alert, queues one
  `sms_messages` row per number for `SMS_BULK_PROVIDER`, writes the audit entry (text, barangays, counts —
  **no phone numbers**) and clears the `/bootstrap` cache. `GET /broadcasts` (all staff): latest 50 with
  sent / waiting / not-sent counts. `POST /broadcasts/:id/withdraw` (admin): off residents' screens, texts
  not yet sent marked failed "Withdrawn before sending", audited; doing it twice is harmless.
- **Queue changes** (`sms/queue.ts`): each provider claims its own rows; a bulk provider (Semaphore) gets up
  to 500 at a time and is called **once per distinct text** with up to 500 numbers (their limit is 1,000 per
  call and 120 calls a minute — one call per number would take hours for a town). **Replies to people who
  texted us always go before queued alerts.** `SemaphoreSmsProvider.sendToMany` reads the per-number result.
- New column `broadcasts.withdrawn_at`; index on `sms_messages (broadcast_id, status)` for the counts.
- Tests: 7 new (`test/broadcasts.test.ts` — preview counts incl. shared phone, STOP over app checkbox,
  Tagalog text, GSM-7 replacement, cost; admin-only + validation; send → texts, bootstrap, audit without
  numbers; bulk batching with replies first; withdraw; app-only; REG lifting STOP). **86 API tests in all.**
  Also fixed a 1-in-16 flaky signature test from Step 8.

**Web**

- **Staff:** a new **Alerts** tab (`/staff/alerts`) for all staff — responders see what was sent so they
  can repeat it on the ground; admins also get the form, the review step and **Withdraw** (with a
  confirmation that explains sent texts can't be recalled). Delivery counts refresh every 10 s while texts
  are still going out. 3.7 KB gzip, loaded on first use.
- **Residents:** the home screen shows the newest alert under the emergency banner (blue — red stays
  reserved), older ones folded under "N earlier alerts", in Tagalog when the app is in Tagalog and the LGU
  wrote a Tagalog version. Registered residents see alerts for everyone and their own barangay; a phone
  that isn't registered sees all, each labelled with its barangays. Alerts arrive with the reference data,
  so they're readable offline, and expire on the phone after 72 h even if it never reconnects.

**Checked in the browser (admin, 1024 px; phone 375 px in Tagalog):** registered 3 numbers with REG via
the test box → wrote an English + Tagalog alert → review showed 4 numbers, the exact 112-character text,
1 SMS each, "cost not set" → sent → all 4 printed by the worker, list went from "4 waiting" to "4 sent" →
resident home showed it (English, then Tagalog) → withdrew it on a phone → gone from the home screen.
Not browser-tested: Semaphore for real (needs a key), a Tagalog-language recipient (API tests cover it).

**Sizes:** resident bundle 189.5 KB gzip (+0.9 KB: the alert card and its text).

## Step 8 — what was built

**How a text flows:** resident's phone → the LGU's number (an Android phone running _SMS Gateway for
Android_) → `POST /webhooks/sms/inbound` → stored, read, carried out, reply queued (one transaction) →
the worker sends the reply back through the gateway phone.

**Shared** (`packages/shared`)

- `parseSms(text, barangays)` in `sms.ts`, next to `buildHelpSms` / `buildSafeSms` — the app's pre-filled
  texts and the parser use one keyword table, and a test round-trips every help type in English and
  Tagalog. Case, spacing and punctuation don't matter; barangay names are matched with small typos and
  short forms ("sn isidro", "Brgy. Pob", "sto nino"); what's left becomes the landmark or the name.
  **Anything starting with a help word is a HELP** (type `other` if nothing else could be read). `SOS` and
  `SAKLOLO` were added as HELP words. "SAVE US" is deliberately _not_ SAFE.
- `gsm.ts`: `toGsm7` (curly quotes, dashes and accents GSM-7 lacks are replaced, so a reply never switches
  to the 70-character alphabet) and `countSmsSegments` (Step 9's cost estimate will use it).
- `api/sms.ts`: webhook shapes (the gateway's envelope and a plain `{ from, message }`), the staff
  `SmsMessage`, inbox / log / simulate responses. SMS statuses moved into `constants.ts`.

**API** (`apps/api/src/sms/`, `routes/sms.ts`)

- **Webhook** — accepts `?token=` (or `X-Webhook-Token`) or the gateway's HMAC signature (raw body +
  timestamp, ±5 min, constant-time compare). Without either configured it only works outside production.
  Handles `sms:received`, `sms:batch:received`, delivery reports (`sms:failed` marks a reply failed), and
  acknowledges other events so the phone stops retrying. The same gateway message id is handled once.
- **Commands** (`inbound.ts`):
  - **HELP** → a help request (`source sms`; `verified` only if the number is registered), the original
    text in its notes, flagged as a possible duplicate like any other. A second text within 15 min that's
    the same emergency fills in what was missing; a different need or place is a new, flagged request.
    No barangay → the reply asks "Where are you?" with an example.
  - **SAFE** → a check-in. Unknown number: a minimal SMS-only resident and one check-in for the group
    (`check_ins.people_count`, new column — so "LIGTAS 4 …" counts as 4 people on the dashboard). A
    registered household: everyone on it. Repeats within 15 min are not recorded twice.
  - **STATUS / CANCEL** → only this number's own requests (merged ones answer with the main request).
    Cancel works while `new`/`acknowledged`; later the responders get a "cancel requested" note.
  - **EVAC** → up to 3 open centers, the person's barangay first, with free spaces.
  - **REG** → alerts on, consent recorded (`sms:<notice version>`); needs a barangay. **STOP** → opted out.
  - Anything else → one short "our staff will read this" reply, and the staff inbox.
  - Replies: English or Tagalog by keyword (Bisaya keywords → English for now), always with the ref,
    GSM-7, ≤ 2 SMS. Capped per number per hour (`SMS_REPLY_LIMIT_PER_HOUR`, default 10) — the command still
    runs, only the reply is skipped. Texts from non-mobile senders are stored as ignored.
- **Send queue** (`queue.ts`): rows in `sms_messages`; one worker per API instance every 2 s, 20 at a time,
  `SKIP LOCKED`, 2-minute lease, backoff 30 s → 4 min, 5 attempts, permanent errors (4xx) fail at once.
- **Providers** (`providers.ts`): `console` (development — prints with the number partly hidden),
  `android-gateway` (the official `android-sms-gateway` client with a 15 s timeout; our row id is the
  gateway's message id, so a retry isn't sent twice; priority 100 to skip the phone's send delays) and
  `semaphore` (form POST to `/api/v4/messages`, unverified against a real account). The API refuses to start
  if a configured provider has no credentials.
- **Staff endpoints:** `GET /sms/inbox` (all staff), `POST /sms/:id/handled` (audited), `GET /sms/messages`
  (admins), `POST /sms/simulate` (admins, development only). `GET /help-requests` now also returns
  `textsWaiting`.
- **Responders now also see requests with no barangay** (an SMS that named no place). Before, only admins
  could see those.
- Tests: 10 parser tests + 12 SMS API tests (webhook auth incl. signature replay, every command, repeats,
  cap, inbox, queue retries / permanent failure / delivery report, simulator) — 79 API tests in all.

**Web** (staff area only)

- **Request list:** "N texts could not be read and need a person" banner → **Texts to read** (`/staff/texts`):
  each text with the number, time, the words as sent; texts with help words first, marked "May be asking
  for help" (amber — red stays reserved). Buttons: **Make a help request** (opens the log form pre-filled
  with the number and the text; saving links the text to the request), **Call**, **Mark as done**.
- **Settings → Text messages** (`/staff/manage/texts`, admins): every text in and out, filter by number,
  "Show older", what each became ("Read as HELP · Request #1166", "Not sent after 5 tries: …").
- **Try a text (development only):** type a text as if from a phone (example buttons included) and see
  the reply. The server refuses this in production and the box isn't shown there.

**Checked in the browser (admin, 1024 px and 375 px Tagalog):** HELP via the test box → request #1166 and
the Tagalog reply (printed by the worker); an unreadable "pls po tulong baha na dito" → banner on the list
→ inbox → "Make a help request" → saved, linked as #1167, done by Demo Admin; the log in Tagalog on a phone.
Not browser-tested: a real gateway phone (needs Q6), Semaphore, responder view of the inbox (API tests
cover it).

**Sizes:** resident bundle 188.6 KB gzip (+0.4 KB); staff `StaffApp` 20.7 KB (+2 KB, mostly the new
staff text); texts screens 1.5 KB and 2.9 KB, loaded on first use.

## Step 7 — what was built

**API**

- `GET /dashboard/summary?incidentId=` (`apps/api/src/dashboard/summary.ts`, shared `DashboardSummarySchema`):
  everything aggregated in Postgres (the dashboard polls every 30 s; rows never travel to Node). For the
  active incident by default, any past incident by id, or — with no incident — the last 7 days plus every
  request still open. Returns: request counts by status and by need, people waiting, **longest wait**,
  **median minutes to acknowledge**, open possible duplicates, open unverified (SMS) requests; check-ins as
  **people by their latest status** (`DISTINCT ON` resident + household member); evacuation-center totals
  (open / full / closed, capacity, headcount); and a row per barangay. Merged duplicates are never counted
  twice. Responders get the same view for their barangays only. `no-store`.
- **Declaring an incident now adopts what came before it**: requests still open with no incident, and
  I'm Safe check-ins from the last 24 h. People ask for help before anyone declares the emergency; without
  this they would be missing from the dashboard. The counts are written to the audit entry.

**Web** (everything in the staff area; residents download none of it)

- Staff navigation: **Requests · Dashboard · Centers · Settings** (Settings for admins only). Staff
  screens use a laptop's width; the request screens stay one readable column.
- **Dashboard** (`staff/dashboard/`): four headline tiles (waiting + longest wait, open requests + people,
  people checked in safe/evacuated, people in evacuation centers with a capacity meter), "needs attention"
  line (median time to acknowledge, possible duplicates, unverified senders → link to Requests), requests by
  status (thin segmented bar + labelled list with counts and shares), open requests by need (one-hue ranked
  bars), **map** of open requests and centers, table by barangay, and a meter per evacuation center.
  Past incidents can be selected. Refreshes every 30 s while visible and online; offline it says the
  numbers may be out of date.
- **Map**: Leaflet (lazy, 51 KB gzip, only on the dashboard and only online) with OpenStreetMap tiles —
  requests as circles colored by status (drawn above centers), centers as squares by status, legend, popups
  built with `textContent` (names and landmarks are typed by the public), "Open request" goes to its detail.
  Requests without GPS are counted under the map instead. Tiles are never cached by our service worker.
- **Centers** (all staff): responders update **headcount (+ arrived / − left, atomic on the server)**,
  status and the schedule / available items of centers in their barangays — this is what residents see as
  Open / Full. Admins also add, edit and archive. If two people edit at once, the server's `version_conflict`
  answer is merged: **the person's own changes are kept, the other person's fill the remaining fields**, and
  they check and save again.
- **Settings** (admins): current emergency (declare / rename / close with confirmation, past incidents),
  barangays (PSGC code, map center, archive), hotlines (whole municipality or one barangay, order, archive),
  staff accounts (role, barangays, new password, deactivate — never delete; can't lock yourself out),
  organization (name, SMS number), and the read-only **activity log** (newest first, before/after details,
  "Show older").
- All forms: explicit labels with hints and errors linked by `aria-describedby`, 48 px controls, errors next
  to the Save button.
- Staff and admin text moved to `i18n/staff.en.json` / `staff.tl.json`, loaded with the staff screens.
  Type-checked like the rest, and `tl` must have every `en` key (`satisfies`).
- Build: every staff module, `lib/admin.ts` and Leaflet go into `staff-*.js` files, which the service
  worker leaves out of the precache and caches when first used.

**Sizes**: resident bundle **188 KB gzip** (down from 189 KB — the Step 6 staff text moved out too);
staff screens 18.5 KB + ~2 KB per settings page; map 51 KB.

**Verified 2026-12-07**

- 57/57 API tests (4 new: counts for the active incident incl. merged duplicate excluded and latest
  check-in per person, responder scope, no-incident fallback + past incident + adoption by a new incident,
  401/404/400).
- Browser, admin at 1280 px: dashboard tiles/bars/table/meters match the data; a new GPS request appeared
  on the map after Refresh, popup → request detail; centers +12 / −12 and Open → Full → Open; edit form
  with a simulated second editor → merged values + warning by Save → saved; hotline invalid number refused
  → valid saved → archived; activity log lists each change. 375 px Tagalog dashboard. Admin settings open
  directly by URL after reload.
- Fixed during verification: map covered the sticky 911 bar (now `isolate`), request pins hidden under
  center markers (own pane), Settings URL bounced to the list on reload, request pins missing until the
  first 30 s poll, conflict discarded the person's typing, form controls without accessible names.
- Not covered in the browser: the responder's scoped dashboard/centers (API tests cover the scope),
  declaring/closing an incident (API tests), creating staff accounts.

## Step 6 — what was built

**API** (`apps/api/src/help/staff.ts`, `routes/help-requests.ts`)

- `GET /help-requests` — responders see their assigned barangays only, admins the whole organization.
  Without `since`: everything open plus what closed in the last 7 days; with `since` (the previous
  `cursor`): only what changed, any status — so the phone keeps an offline copy with tiny responses.
  Each item includes contact details, assignee name, possible-duplicate ref and a "family asked to cancel"
  flag. `no-store`.
- `GET /help-requests/:id` — the request, its timeline (actor names for staff; residents stay anonymous) and
  the requests merged into it.
- Status changes and notes: op `help_request.event` (works offline) or `POST /help-requests/:id/events`.
  Forward-only with an optimistic `UPDATE … WHERE status = <what I saw>` (retried if someone changed it in
  between). A change that arrives after a further-along one is **kept on the timeline as
  `status_superseded` and answered `duplicate`**, so two offline responders never fight. Acknowledging
  claims an unassigned request; "On the way" assigns whoever is going. Closing without help needs a reason.
- Requests taken by radio, phone or in person: op `help_request.log` or `POST /help-requests`
  (`source = staff`, verified, responders only in their barangays, possible-duplicate check too).
- `POST /help-requests/:id/merge { intoId }` — the duplicate disappears from lists, keeps its history, and
  **follows the main request's status from then on**, so the family that sent it still sees progress.
  Requests already merged into it move along. Audited. `POST /help-requests/:id/not-duplicate` clears the
  flag. Both online-only.
- Staff ops sent without a valid session are refused with `unauthorized` (the phone keeps them).

**Web** (`apps/web/src/staff/`, `lib/staff.ts`)

- `/staff` is a **separate 8 KB (gzip) chunk**, loaded only when someone opens it and **left out of the
  service-worker precache** (residents on 2G never download it); a responder's first visit caches it.
- Sign-in (`/staff/login`): the session lives in IndexedDB so the screens open offline. Wrong password,
  rate limit and "needs internet" have their own messages.
- **Request list**: Open / Closed tabs, filter by need and barangay, oldest-waiting new requests first,
  "Waiting 28 min", status badge (New is navy — red stays reserved for Request Help and 911), flags for
  possible duplicate, family asked to cancel, unverified sender, and updates not sent yet. Reads only the
  copy on the phone; refreshed every 30 s while visible and online.
- **Request detail**: people, place, GPS accuracy + **Directions**, reporter + **Call**, notes, source; the
  next step as one big button (Acknowledge → On the way → Resolved), "Close without help" (reason
  required), notes, possible-duplicate card (Open / Merge / Not the same), merged requests, history.
- **Log a request** (radio / phone / walk-in): same type tiles and people stepper as Request Help
  (now shared components), barangay limited to the responder's own.
- Responder updates go through the same outbox. They wait while nobody is signed in; if the session ended
  they are kept and the screen says "Sign in again to send N saved updates". **Signing out — or a different
  person signing in on a shared phone — deletes unsent responder updates and the offline copy** (with a
  warning first), so nothing is ever sent under the wrong name.
- Unsent updates show immediately (badge moves to "On the way" with "saved on this phone — not sent yet");
  when the server confirms, the list and that request's history refresh.
- Home has a small "Responder or staff? Sign in" link.

**Verified 2026-12-07**

- 53/53 API tests (9 new: scope for responders vs admins + 404 outside scope, `since` delta,
  acknowledge → on the way → resolved with assignment and timeline + the family's pull, out-of-order offline
  updates keep the furthest status (`status_superseded`), cancel needs a reason, staff op without session
  → `unauthorized`, notes + late-cancel flag, logged requests (idempotent, out-of-scope refused, admin REST),
  merge rules + merged request follows the main one, "not the same").
- Browser (375 px): responder list scoped to Poblacion + San Isidro; #1067 flagged as possible duplicate of
  #1034 → "Not the same" → Acknowledge (auto-assigned) → **API stopped** → On the way shows "saved on this
  phone — not sent yet" → API restarted → delivered; the same phone's resident screen then showed
  "Responders are on the way" with the time it was seen. Resolved → history complete. Logged a radio
  request. Sign out cleared session, list and timelines. Wrong password → "Incorrect email or password."
- Not covered in the browser: merging (covered by API tests); a second responder at the same time.

## Step 5 — what was built

**API**

- Op `help_request.create` via `/sync/push`. **No registration needed**: a phone the server has never seen is
  registered quietly by its device token (no name, no consent record) so it can follow its request. Validates
  the barangay, attaches the active incident, stores phone-clock time (never later than "now"), writes a
  `created` event, answers with the reference number (`ref`, e.g. #1042). A retry of the same request answers
  `duplicate` with the same ref; another phone reusing the id → `id_conflict`; a stolen device id →
  `device_mismatch`.
- **Possible duplicates are flagged, never merged** (`apps/api/src/help/duplicates.ts`): an open request in the
  last 30 min from the same phone/resident or the same mobile number, or the same type within 100 m.
  Responders decide in Step 6.
- Op `help_request.cancel` ("We no longer need help"): only the phone that sent it, only while status is
  `new` or `acknowledged` (shared `canTransition`). Too late (responders on the way) → refused with
  `cannot_cancel`, the request stays open, and a `cancel_requested` event is added so the responder sees the
  family asked (DESIGN §7). Retries get the same answer as the first time.
- `GET /sync/pull?since=<cursor>` (device only): this phone's own requests changed since the cursor — id,
  ref, type, status, acknowledged/resolved times. No responder names or notes. `Cache-Control: no-store`.
  The cursor is server time minus a 2-minute overlap so a slow transaction is never skipped (repeats are
  harmless: the phone upserts by id).
- `check_in.create` now needs a real registration (consent on record); a help-only phone is asked to register
  first.
- Shared: `HelpRequestInputSchema`, `HelpRequestCancelSchema`, `ResidentHelpRequestSchema`,
  `SyncPullResponseSchema`; **`packages/shared/src/sms.ts`** — the SMS keyword table (SAFE/LIGTAS/LUWAS,
  HELP/TULONG/TABANG, type words like SAGIP/MEDIKAL/PAGKAIN) and `buildHelpSms` / `buildSafeSms`, so the app's
  pre-filled texts and the Step 8 parser can never disagree.

**Web**

- IndexedDB v3: the phone's identity moved to its own `device` table (an upgrade copies it out of the profile),
  so Request Help works before — or without — registering; registering later reuses the same identity and
  upgrades the quiet record. New `helpRequests` table.
- **Request Help** (`/help`): five large type tiles (Rescue, Medical, Food or water, Shelter, Other), people
  stepper (pre-filled with household size), **Add my location (GPS)** only on tap (shows accuracy; suggests the
  nearest barangay), barangay, landmark, optional name/number/notes (pre-filled from the profile), privacy
  line, one red **Send**. Only type and barangay are required. Warns if this phone already has an open request
  of the same type.
- **Request status** (`/help/:id`): honest headline ("Saved on this phone — not sent yet" → "Received —
  waiting for a responder" → "Seen by responders" → "Responders are on the way" → "Resolved"), step list with
  times, reference number, **Send by SMS instead** (pre-filled `TULONG SAGIP 5 San Isidro tabi ng kapilya` to
  the LGU number) when offline or still unsent after 1 minute, **Check for updates**, "While you wait" safety
  tips, what was sent, and **We no longer need help** (two-step confirm) while still allowed.
- Status updates: pulled every 30 s while the status screen is open and visible, and in every sync pass — but
  only while a request is still open (costs nothing on a normal day).
- Home shows open requests at the top ("Your request: Rescue · Ref. #1042 — Seen by responders").
- Outbox fixes found while testing: a **new action now retries everything waiting at once** (before, a new
  help request could sit behind an older update that was still backing off), and **opening the app retries
  immediately** instead of waiting out the backoff.
- "Remove my information" also clears the device identity and help requests on the phone. Requests already
  received stay with responders, without the name and number.

**Verified 2026-12-07**

- 44/44 API tests (9 new: works unregistered + retry stored once with the same ref, id conflict and stolen
  device id, bad input, possible-duplicate flags (nearby same type / same phone yes; different type no),
  help-only phone must register before I'm Safe, cancel + retry, refused when en route (with
  `cancel_requested` event, retry still refused) and for someone else's request, pull: unknown device 401,
  own requests only, no internal fields, cursor).
- Browser (375 px, EN + TL): Rescue for 3 with GPS (barangay suggested) → Ref #1001 → cancel → "Cancelled".
  **API stopped** → Medikal request → "Naka-save sa teleponong ito — hindi pa naipapadala" + Home strip → API
  restarted → app opened → sent at once (#1034). With a test SMS number set on the phone, offline request
  shows "Ipadala na lang sa SMS" → `sms:` link with `TULONG SAGIP 1 San Isidro tabi ng kapilya`. Queued
  request delivered on its own after the API came back.
- Not yet testable in the browser: a status change by a responder (needs the Step 6 screens; covered by the
  API tests).

## Open questions (defaults in use until answered)

| #   | Question                                                                                      | Default we're using                                                                                                         |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Q1  | What stack did your previous full-stack app use?                                              | React + Vite / Express / Postgres (DESIGN §8) — already built on this                                                       |
| Q2  | How many weeks and hours/week? Capstone/thesis with deadline or panel requirements?           | 10–12 weeks at ~15 h/week                                                                                                   |
| Q3  | Pilot barangay/LGU and municipality?                                                          | None yet — sample seed data                                                                                                 |
| Q4  | Third language?                                                                               | Cebuano/Bisaya (`ceb`), keys reserved, UI not translated yet                                                                |
| Q5  | Production database host?                                                                     | Neon (cloud Postgres) when we deploy. Development uses PGlite, so no account is needed yet                                  |
| Q6  | Spare Android phone + SIM for the SMS gateway?                                                | Development uses the `console` provider and the "Try a text" box; a phone + SIM is needed before the pilot (see follow-ups) |
| Q7  | Real app name?                                                                                | "Project Barangay" placeholder (one place: `vite.config.ts` manifest + `i18n/*.json` `app.name` + `index.html`)             |
| Q8  | Should "Remove my information" also erase an SMS registration and texts from the same number? | Not yet: a family often shares one phone, so the DPO should decide. Today it erases what the app sent                       |

## Decision log

| Date       | Decision                                                                                                                 | Why                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-04 | Design review adopted as baseline ([DESIGN.md](DESIGN.md))                                                               | Roadmap, schema, API, SMS format, sync strategy                                                                                                   |
| 2026-12-05 | Started building before Q1–Q7 were answered, on recommended defaults                                                     | User asked to proceed                                                                                                                             |
| 2026-12-05 | npm workspaces monorepo; shared package exports TS source                                                                | One install, shared types/validation; Vite and tsx compile it directly                                                                            |
| 2026-12-05 | API production bundle with **tsdown**, not tsup                                                                          | tsup's README says it's no longer maintained and points to tsdown                                                                                 |
| 2026-12-05 | PWA `registerType: 'prompt'`                                                                                             | An automatic reload could wipe a half-typed help request                                                                                          |
| 2026-12-05 | Connectivity = `navigator.onLine` **and** a `/health` ping                                                               | `navigator.onLine` is true on Wi-Fi with no internet                                                                                              |
| 2026-12-05 | Red reserved for "Request Help"; system fonts; 18 px base; pinch-zoom allowed                                            | Usable by elderly users under stress; no web-font download on 2G                                                                                  |
| 2026-12-05 | Language codes `en`, `tl`, `ceb`; UI ships `en` + `tl` first                                                             | Matches roadmap (Bisaya UI in Phase 2)                                                                                                            |
| 2026-12-05 | Translation keys type-checked against `en.json`                                                                          | Missing/typo'd keys fail the build instead of showing raw keys to residents                                                                       |
| 2026-12-05 | `@types/node` pinned to v24                                                                                              | Matches installed Node 24 (npm defaulted to v26 types)                                                                                            |
| 2026-12-05 | `.env` loaded via `process.loadEnvFile()`                                                                                | Built into Node; one less dependency                                                                                                              |
| 2026-12-05 | Dev database will be Neon unless Q5 says otherwise                                                                       | Docker not installed                                                                                                                              |
| 2026-12-05 | **Phase 1 built autonomously on branch `phase-1`**, one local commit per step                                            | User asked to finish the project while away; easy to review step by step                                                                          |
| 2026-12-05 | **PGlite** for development and tests; `DATABASE_URL` → real Postgres                                                     | No Docker or cloud account needed; it is real Postgres, so SQL behaves same                                                                       |
| 2026-12-05 | **Opaque session tokens instead of JWT** (DESIGN §5 updated)                                                             | Logout/deactivation take effect immediately; one table, no refresh dance                                                                          |
| 2026-12-05 | scrypt (Node built-in) for passwords                                                                                     | Memory-hard, no native module to compile on Windows                                                                                               |
| 2026-12-05 | Audit log append-only enforced by a database trigger                                                                     | Data Privacy Act accountability — even an admin with DB access can't edit                                                                         |
| 2026-12-05 | `sms_messages` table doubles as the outbound SMS queue (no pg-boss)                                                      | One less dependency; SMS volume is small; status visible in the same table                                                                        |
| 2026-12-05 | Integration tests start the real app on a random port with in-memory PGlite                                              | Tests the real HTTP + SQL path, still runs in ~4 s                                                                                                |
| 2026-12-05 | Screens read only from IndexedDB (Dexie); network only refreshes it                                                      | One code path for online and offline; no "works only with signal" screens                                                                         |
| 2026-12-05 | `/bootstrap`: HTTP cache 60 s + ETag + 30 s in-memory cache cleared on edits                                             | Absorbs the "whole city opens the app" spike; edits still show up at once                                                                         |
| 2026-12-05 | Facility edits use `version` (409 + current copy); headcount uses atomic delta                                           | No silent overwrites; two desks counting at once can't lose arrivals                                                                              |
| 2026-12-05 | Center at/over capacity shown as Full automatically                                                                      | Staff may forget to flip status; residents shouldn't walk to a full center                                                                        |
| 2026-12-05 | "Full" is amber, not red                                                                                                 | Red is reserved for Request Help and 911                                                                                                          |
| 2026-12-05 | No map on the resident centers screen in Phase 1; Directions opens Google Maps                                           | A list + directions works on 2G; Leaflet comes with the admin map (Step 7)                                                                        |
| 2026-12-05 | Reference data archived, never deleted                                                                                   | Old help requests and check-ins still point at those rows                                                                                         |
| 2026-12-07 | Outbox + `/sync/push` built in Step 4 instead of Step 5                                                                  | I'm Safe must work offline; Step 5 adds help-request ops to the same pipe                                                                         |
| 2026-12-07 | Registration is an outbox op (`resident.upsert`), not separate endpoints                                                 | Registering must work with no signal; one code path for every phone write                                                                         |
| 2026-12-07 | JSON field names camelCase everywhere (`opId`, `serverTime`; DESIGN §5 updated)                                          | Consistent with the rest of the API and the TypeScript code                                                                                       |
| 2026-12-07 | Request Help will not require registration                                                                               | An emergency must never wait behind a form (DPA: protecting life is a lawful basis)                                                               |
| 2026-12-07 | "Remove my information" erases names/numbers but keeps anonymous rows                                                    | Right to erasure without breaking incident counts and reports                                                                                     |
| 2026-12-07 | A help request from an unknown phone registers it quietly (device token only, no name/consent)                           | Request Help never waits behind a form, but the phone can still follow its own request                                                            |
| 2026-12-07 | Device identity stored apart from the profile (IndexedDB v3)                                                             | Help-only phones have an identity but no profile; registering later reuses it                                                                     |
| 2026-12-07 | Possible duplicates flagged by phone/resident, mobile number, or same type within 100 m / 30 min — never auto-merged     | Two families on one street are two emergencies; a human decides                                                                                   |
| 2026-12-07 | Late cancel (responders on the way) is refused but recorded as a `cancel_requested` event                                | DESIGN §7: keep en_route, tell the responder                                                                                                      |
| 2026-12-07 | `/sync/pull` cursor = server time − 2 min; only polled while a request is open (30 s on the status screen)               | Never skips a change committed late; no traffic on a normal day                                                                                   |
| 2026-12-07 | "Send by SMS instead" offered when offline or still unsent after 1 min (DESIGN said ~10 min)                             | In an emergency 10 minutes is too long; SMS is the reliable fallback                                                                              |
| 2026-12-07 | A new action or opening the app makes every queued op due at once                                                        | Ops go in order: a new help request must not wait behind an older op's backoff                                                                    |
| 2026-12-07 | Reference numbers may skip (e.g. #1001 → #1034)                                                                          | Postgres sequences jump after an unclean restart; refs only need to be unique, they are not a count                                               |
| 2026-12-07 | Responder screens are a lazy chunk excluded from the service-worker precache                                             | Residents on 2G never download them; responders get them cached on first visit                                                                    |
| 2026-12-07 | Responder status changes go through the outbox (`help_request.event`), merging stays online-only                         | "On the way" must work in a dead zone; merging needs the server's current view of both requests                                                   |
| 2026-12-07 | A late status change is kept as `status_superseded` and answered `duplicate`                                             | Forward-only rule without errors on the losing phone; nothing lost from the record                                                                |
| 2026-12-07 | Merged requests follow the main request's status                                                                         | The family that sent the duplicate still sees "on the way"                                                                                        |
| 2026-12-07 | Acknowledge claims an unassigned request; "On the way" assigns whoever is going                                          | No separate "claim" step under pressure; the list shows who has it                                                                                |
| 2026-12-07 | Closing without help needs a reason                                                                                      | Accountability: a closed request must say why                                                                                                     |
| 2026-12-07 | Sign-out or a different person signing in deletes unsent responder updates (after a warning)                             | Never send one person's updates under another's name on a shared phone                                                                            |
| 2026-12-07 | "New" badge is navy, not red                                                                                             | Red is reserved for Request Help and 911                                                                                                          |
| 2026-12-07 | Dashboard numbers are aggregated in SQL, one endpoint, polled every 30 s while visible                                   | Thousands of requests in a city-wide event; the browser never downloads raw rows for counts                                                       |
| 2026-12-07 | Responders get the dashboard too, limited to their barangays (DESIGN §1 said admin only)                                 | Barangay captains coordinate their own area; the API was already scoped                                                                           |
| 2026-12-07 | Declaring an incident adopts open requests and the last 24 h of check-ins that have no incident                          | Help is requested before an emergency is declared; otherwise those people vanish from the dashboard                                               |
| 2026-12-07 | Check-ins counted as people by their latest status                                                                       | A family member who marked "safe" then "evacuated" is one evacuee, not two records                                                                |
| 2026-12-07 | Map: Leaflet + OSM tiles, online only, lazy (51 KB); list and table carry the same data                                  | OSM forbids bulk/offline tile use; offline map packs stay a Phase 2 item                                                                          |
| 2026-12-07 | Responders update center headcount/status from the Centers screen                                                        | Residents' "Open / Full" is only as good as the desk that counts arrivals                                                                         |
| 2026-12-07 | Concurrent edit of a center: keep the person's changes, fill the rest from the newer version                             | No silent overwrite and no lost typing                                                                                                            |
| 2026-12-07 | Staff text in its own language files, loaded with the staff screens                                                      | ~7 KB gzip that residents on 2G never need                                                                                                        |
| 2026-12-07 | Status colors for charts/map: navy, blue, amber, green, gray — always with a label and count                             | Validated for color-blind separation; red stays reserved for Request Help and 911                                                                 |
| 2026-12-07 | SMS: parser in `packages/shared`, next to the app's pre-filled texts; round-trip tested                                  | The app's "Send by SMS instead" and the server can never disagree                                                                                 |
| 2026-12-07 | Each incoming text: stored + handled + reply queued in one transaction                                                   | If anything fails, the gateway's retry starts clean — an emergency is never marked "seen" unhandled                                               |
| 2026-12-07 | Repeat HELP within 15 min fills the first request only if it's the same need/place; otherwise a new, flagged request     | Resends and added details stay one request; a rescue never hides inside an earlier food request                                                   |
| 2026-12-07 | `SOS` / `SAKLOLO` are HELP words; no fuzzy matching of command words                                                     | Panic texts must not land in the inbox; "SAVE" must never be read as SAFE                                                                         |
| 2026-12-07 | `check_ins.people_count` (1 from the app; the group size from an SMS)                                                    | "LIGTAS 4 Juan Cruz" from a basic phone is four safe people, not one                                                                              |
| 2026-12-07 | Responders also see requests with no barangay                                                                            | An SMS that named no place belongs to nobody's area — everyone sees it rather than no one                                                         |
| 2026-12-07 | Reply cap per number per hour skips the reply, never the command                                                         | Protects credits from a stuck phone without dropping an emergency                                                                                 |
| 2026-12-07 | Webhook auth: shared token or the gateway's HMAC signature; open only outside production                                 | Signature keeps the secret out of URLs and logs; token works with any gateway                                                                     |
| 2026-12-07 | Unknown-number replies: Tagalog if the text has Tagalog words, else English; Bisaya → English for now                    | Most texts will be Tagalog/Taglish; Bisaya replies need a native speaker (Q4)                                                                     |
| 2026-12-07 | Development "Try a text" box (admins, refused in production)                                                             | The whole SMS flow can be tested without a phone or SIM                                                                                           |
| 2026-12-07 | Alerts always show in the app; SMS is an option per alert                                                                | The app copy is free and works offline; texts cost money and reach basic phones                                                                   |
| 2026-12-07 | Preview is a separate call; send recounts recipients in the transaction                                                  | The admin sees cost and exact text first; the texts go to who is registered at that moment                                                        |
| 2026-12-07 | One alert text per number, language of the profile updated last                                                          | Family phones are common — the same alert three times wastes money and annoys                                                                     |
| 2026-12-07 | STOP (from the phone) beats the app checkbox; only REG from the phone lifts it                                           | The person holding the number decides; an app user can't re-subscribe someone else's phone                                                        |
| 2026-12-07 | Alert SMS prefixed with the org name, forced to GSM-7, max 450 chars                                                     | People must know who sent it; one emoji would triple the cost                                                                                     |
| 2026-12-07 | Bulk provider called once per distinct text (500 numbers), replies before alerts                                         | Semaphore allows 120 calls/min; a town-wide alert must not delay someone's HELP reply                                                             |
| 2026-12-07 | Withdraw instead of delete; cancels unsent texts                                                                         | Audit trail stays; a wrong alert stops spreading as fast as possible                                                                              |
| 2026-12-07 | Alerts tab for all staff (form for admins only)                                                                          | Responders repeat alerts to people on the ground and need to see what was said                                                                    |
| 2026-12-07 | Resident home: newest alert in full, older ones folded                                                                   | Request Help must stay near the top of the screen                                                                                                 |
| 2026-12-07 | Audit of a broadcast stores text and counts, never the numbers                                                           | The numbers are already in `sms_messages`; the audit log shouldn't copy personal data                                                             |
| 2026-12-07 | `/bootstrap` cache keeps the serialized JSON + ETag; 304 answered from memory                                            | In a reconnect storm most phones already have the data; answering them must cost nothing                                                          |
| 2026-12-07 | Load test in k6 **and** plain Node (same scenario module)                                                                | k6 for the real staging test; Node for a check with nothing to install                                                                            |
| 2026-12-07 | Strict CSP without `'unsafe-inline'`; map CSS as a file, markers built with the DOM                                      | The staff session token is in IndexedDB; the CSP is what keeps injected scripts out                                                               |
| 2026-12-07 | Security headers generated at build (`_headers`) from the same `VITE_*` variables                                        | The policy always matches the API and tile hosts the build uses; testable with `vite preview`                                                     |
| 2026-12-08 | Privacy notice v2: text alerts, processors, data on the phone, DPO contact                                               | The app gained SMS alerts and outside processors after v1 was written                                                                             |
| 2026-12-08 | Changed notice → reminder below the main actions, agree again on the notice page; never blocking                         | Consent must match the current notice, but nothing may stand between a resident and Request Help                                                  |
| 2026-12-08 | DPO contact is an organization setting                                                                                   | Each LGU has its own Data Protection Officer                                                                                                      |
| 2026-12-08 | `db:setup` command for the first organization and admin; password generated and shown once                               | A production API needs its organization and the demo seed refuses production; no passwords in config files                                        |
| 2026-12-08 | A new screen opens at the top (Back keeps the browser's restore)                                                         | The router kept the scroll position and could open a form half-way down                                                                           |
| 2026-12-08 | Desktop layout as a government portal: masthead + menu bar, two-column home, navy footer                                 | User chose it over a side-menu app or a wider single column; it reads as an official LGU website                                                  |
| 2026-12-08 | Desktop starts at 1024 px; phones and tablets unchanged; same screens and order everywhere                               | Only the arrangement adapts — no second information architecture to learn                                                                         |
| 2026-12-08 | On laptops 911 moves into the masthead; the strip stays on phones and tablets                                            | A fixed bottom strip is a phone pattern; on a wide screen the masthead is always in view                                                          |
| 2026-12-08 | Desktop home shows center space and hotline numbers directly                                                             | A wide screen has room for the answers, not just links to them                                                                                    |
| 2026-12-08 | "About this app" page, linked from the footer                                                                            | Context for LGUs and portfolio visitors without adding to the emergency screens                                                                   |
| 2026-12-08 | End-to-end tests with Playwright against the production build and a real API (in-memory Postgres)                        | Only a real browser on the real build proves the offline path and the full resident → responder loop                                              |
| 2026-12-08 | E2E uses the installed Chrome locally, Playwright's Chromium in CI                                                       | No browser download on the development laptop; CI machines have no Chrome                                                                         |
| 2026-12-08 | Oxlint instead of ESLint + typescript-eslint                                                                             | typescript-eslint supports TypeScript < 6.1 only and the project is on 7.0; Oxlint needs no type-aware setup                                      |
| 2026-12-08 | Public demo: `DEMO_MODE` with fictional data, one-click staff sign-in, daily reset at 3:00 AM Manila                     | Visitors can try the staff side without accounts; whatever they change is gone the next day                                                       |
| 2026-12-08 | Demo data is created through the real API endpoints, not inserted directly                                               | The demo then shows what the code really does; a broken endpoint breaks the demo reset and its test                                               |
| 2026-12-08 | After creating it, the demo sets server receive times to the phone times (and the incident start 7 h back)               | Otherwise every request arrives in the same second and the dashboard shows 0-minute waits                                                         |
| 2026-12-08 | The demo reset lifts the audit log's TRUNCATE guard inside its own transaction                                           | The demo must start clean daily; the guard is back before the transaction ends, a test checks it, and the reset refuses any non-demo organization |
| 2026-12-08 | Demo locks staff accounts and organization settings (`403 demo_locked`)                                                  | A visitor must not lock others out or rename the municipality for everyone until the next reset                                                   |
| 2026-12-08 | When the server is unreachable but the phone is online, retry after 10 s, doubling to 2 min                              | Free hosts sleep; a 2-minute wait after it wakes looked broken. Still backs off for real outages                                                  |
| 2026-12-08 | Demo on free plans: Cloudflare Pages + Render (Singapore) + Neon                                                         | Free and close to the Philippines; it sleeps when idle, which is fine for a demo and not for a pilot                                              |
| 2026-12-08 | Staff list cursor = time + the person's area; a cursor for another area gets the full list again (`reset`)               | Changing a responder's barangays must show the new ones and drop the old ones without a sign-out                                                  |
| 2026-12-08 | Full staff list = every open request + 500 recent closed; changes come oldest first in pages of 500                      | The cut used to drop the longest-waiting requests — the ones that matter most                                                                     |
| 2026-12-08 | SMS CANCEL acts only on the sender's own report; merged reports return to the list when their main request is cancelled  | DESIGN §6: a number controls only its own requests. Two reports merged as one emergency may turn out to be two                                    |
| 2026-12-08 | Erase keeps household member ids (names blanked); a profile update after an erase is refused                             | Counts stay right; an in-flight save can't bring personal data back                                                                               |
| 2026-12-08 | Demo: no IP addresses in the audit log, own sign-in rate limit, 503 during the nightly rebuild                           | Visitors share one admin account; a class on one Wi-Fi network shares an address                                                                  |
| 2026-12-08 | The idle API makes no database queries: SMS worker polls only around real requests; demo reset is one timer              | Neon's free plan sleeps after 5 idle minutes and allows fewer awake hours than a month has                                                        |
| 2026-12-08 | Lost database connections are logged, not fatal; 10 s connection timeout                                                 | A managed database closes idle connections; node-postgres would otherwise crash the API                                                           |
| 2026-12-08 | Rehearse deploys on the `pg` driver via PGlite over the wire protocol, not a local Postgres install                      | No Postgres or Docker on this computer; the driver's type handling is what differs from the tests                                                 |
| 2026-12-09 | Interface redesign direction: "Typhoon Bulletin", laptop first; only the house logo is binding                           | Chosen by the user from seven grounded directions; bolder than the formal navy look, still public-service                                         |
| 2026-12-09 | Demo portfolio page at `/`, residents' Home at `/home`, behind `VITE_SHOWCASE`                                           | Visitors from a portfolio link need the story first; real LGU builds must not carry it                                                            |
| 2026-12-09 | Portfolio page: own i18n namespace, self-hosted Barlow fonts, never precached                                            | Keeps residents' download and the app's key types unchanged; CSP allows only own fonts                                                            |
| 2026-12-09 | Redesign part 2: resident screens move at every screen size; staff keep the navy look (separate frames) until part 4     | One look per screen; phones get their layout in part 3; staff screens never mix the two                                                           |
| 2026-12-09 | Resident screens: Barlow Condensed 700 for headings/labels/figures only (15 KB, precached); body stays the system font   | Keeps the bulletin voice within the 2G budget (user's choice)                                                                                     |
| 2026-12-09 | Home leads with the LGU's alerts as a dated track (start, alerts, "now") on a sea band                                   | User's pick of three layouts; shows how fresh the phone's copy is and what the LGU said, in the bulletin's own form                               |
| 2026-12-09 | Resident notices never use amber; amber marks only the chosen point, a FULL center and the DEMO flag                     | Design review: amber means "this one"; the demo flag is PRODUCT.md's commitment                                                                   |
| 2026-12-10 | Portfolio first: favour visible interface over full functionality; previews are labelled, never passed off as real       | User's priority: the project is first a portfolio piece. README's "nothing on screen is mocked" stays true or is reworded                         |
| 2026-12-10 | The redesign push runs straight through (No signal switch, then parts 2–4 with new screens); merge to `main` at the end  | User asked for the work done without a check after every page; the merge redeploys the live demo, so it waits for the user                        |
| 2026-12-10 | Demo "No signal" switch fails every API call before it leaves the phone (sessionStorage, demo only)                      | Shows the real outbox and resend path in one click; a browser offline mode can't be switched from inside a page                                   |
| 2026-12-10 | Relief supplies as levels (plenty, low, out) per item, not counts; a `jsonb` list on facilities                          | Quick to keep current at a busy desk; readable at a glance; no new table for seven fixed items                                                    |
| 2026-12-10 | Photos: one per help request, made small on the phone, sent after the request, kept in Postgres (`bytea`)                | The request matters most; ~100 KB is affordable on 2G; a few dozen photos an incident need no separate file store                                 |
| 2026-12-10 | Photos are deleted by "remove my information" (not blanked) and never kept on a responder's phone                        | A photo can show people or a home; nothing to keep for counts                                                                                     |
| 2026-12-05 | **UI restyled: formal public-service look** (DESIGN §9)                                                                  | User found the first version too childish (emoji, bright blocks)                                                                                  |
| 2026-12-05 | Lucide line icons instead of emoji                                                                                       | Formal, consistent across Android versions; ~3 KB gzip for all icons                                                                              |
| 2026-12-05 | Only Request Help is a solid red block; I'm Safe outlined; info as a list                                                | Clear priority under stress without everything shouting                                                                                           |
| 2026-12-05 | Language switch shows EN/TL on phones, full names on wider screens                                                       | Full names cut off the app name at 375 px; screen readers still hear names                                                                        |
| 2026-12-05 | New navy logo; no red cross anywhere                                                                                     | Matches header; red cross is a legally protected emblem (RA 10072)                                                                                |

## Follow-ups noted (not urgent)

- [x] ~~Redesign part 3 (phones): the first-visit "Saved on this phone" notice sits above the bulletin band and
      pushes Request Help below the fold on small phones (360 px, and 390 px in Tagalog). Move it below the
      actions on phones or shrink it to one line.~~ Done in part 3 (actions first on phones). The new `bulletin` strings in `tl.json` also need the
      native-speaker check ("Hanggang {{time}}" for "As of" especially).
- [ ] Native-speaker review of Tagalog strings — `apps/web/src/i18n/tl.json` and `staff.tl.json`
      (the Step 7 dashboard and settings text is new and unreviewed), **and the SMS replies in
      `apps/api/src/sms/replies.ts`** — these go to residents' phones.
- [ ] Bundle size: resident JS is **210.2 KB gzipped** after photos on help requests (index 208.0 + workbox-window 2.2), 207.9 KB after the 2026-12-10 interface push (index 205.7 + workbox-window 2.2; the 9 redesigned screens, the phone menu, supply levels, the No signal switch, the wind signal), 199.0 KB after redesign part 2's first round (plus a 15 KB font), 196.1 KB before it, 195.1 KB after the demo mode, 194.9 KB after the desktop layout, 190.7 KB after Step 10, 189.5 KB after Step 9, 188.6 KB after Step 8, 188 KB after Step 7 (staff screens, their text and the map are
      separate `staff-*` files, not precached); 189 KB after Step 6, 184 KB after Step 5, 169 KB after Step 3
      (Dexie is most of that increase). Consider `zod/mini` in the browser if Zod turns out to be a big share.
- [ ] Deploy for a pilot (Cloudflare Pages + API host + Neon, sections 1–9) — needs the LGU's own accounts and
      a paid API plan that doesn't sleep. Every step is in [DEPLOYMENT.md](DEPLOYMENT.md), with the pilot
      checklist. (The public demo is already live on free plans: see "Where we are".)
- [ ] `npm audit`: 4 moderate findings, all in build-only tooling (workbox-build → glob/minimatch).
      Production dependencies: 0. Re-check when upgrading.
- [x] ~~Add ESLint~~ — Oxlint instead (typescript-eslint doesn't support TypeScript 7 yet), in CI.
- [ ] Replace placeholder app name and logo.
- [ ] **Privacy notice text needs review by the LGU's Data Protection Officer** before any pilot
      (`apps/web/src/i18n/*.json` → `privacy.*`, now version `2026-12-v2`). Changing its meaning = bump
      `PRIVACY_NOTICE_VERSION`; people who agreed to an older version are then asked again.
- [ ] Tagalog for the Step 4–5 screens also needs a native-speaker check (incl. the "While you wait" safety tips —
      ideally checked by the MDRRMO too).
- [x] ~~Before production: point `DATABASE_URL` at a managed Postgres and set real admin credentials~~ —
      Step 10: `npm run db:setup` creates the organization and first admin (DEPLOYMENT.md §2).

- [ ] Not built yet (Step 6 scope cut): admin "reopen" of a closed request, un-merge, responder location
      sharing, push notifications to responders for new requests (they poll every 30 s while the list is open).
- [x] ~~Staff session token in IndexedDB needs a strict Content-Security-Policy~~ — Step 10: `_headers` from
      the build, no `'unsafe-inline'`, tile host from `VITE_MAP_TILE_URL`.
- [ ] Data retention job (delete or anonymize texts, help requests and households N days after an incident
      closes) — not built; N is the DPO's decision. The notice already promises it, so until it exists an
      admin must do it by hand.
- [ ] The API trusts exactly one proxy (`trust proxy = 1`, for rate limits by IP). Change it if another proxy
      layer (e.g. Cloudflare in front of the API host) is added.
- [ ] Map tiles: OpenStreetMap's public servers are fine for a pilot's few admins, not for wide use. Before
      scaling, set `VITE_MAP_TILE_URL` / `VITE_MAP_ATTRIBUTION` to a provider or self-hosted tiles.
- [ ] Not built (Step 7 scope cut): export to CSV/PDF for situation reports, per-incident history charts,
      self-service password change for staff (admins set a new one).

- [ ] **SMS gateway before the pilot (Q6):** spare Android phone + prepaid SIM with an unlimited-text
      promo, _SMS Gateway for Android_ installed, cloud or local mode. Set `SMS_PROVIDER=android-gateway`,
      `SMS_GATEWAY_LOGIN/PASSWORD` (and `SMS_GATEWAY_URL` for local mode), register webhooks for
      `sms:received`, `sms:failed` to `https://<api>/api/v1/webhooks/sms/inbound`, and copy the app's
      signing key into `SMS_WEBHOOK_SIGNING_KEY` (preferred over `?token=`, which can end up in proxy logs).
      Keep the phone charging, on Wi-Fi + mobile data, with battery optimisation off for the app. Put the
      number in Settings → Organization so residents see it.
- [ ] **Semaphore:** parameters and response format (single and bulk, up to 1,000 numbers per call) are
      taken from their public docs, not tested against a real account. Verify with a test key and a few
      staff numbers before an alert goes to residents. Then set `SMS_BULK_PROVIDER=semaphore`,
      `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME` (registered with Semaphore) and `SMS_COST_PER_SEGMENT`.
- [ ] Bisaya SMS keywords (LUWAS, TABANG) are read, but replies go out in English until a native speaker
      writes Bisaya replies (Q4).
- [ ] **DPO review:** texting SAFE from an unknown number creates a minimal SMS-only resident (number, name
      and barangay as texted, no consent record); REG records consent as `sms:<notice version>`. The full
      text of every SMS is kept in `sms_messages`. Decide a retention period (e.g. delete texts N days after an
      incident closes) — not built yet.
- [ ] Not built (Step 8 scope cut): staff replying to a text by SMS from the inbox (they call instead),
      showing the SMS conversation on a request's page, Bisaya replies.
- [ ] Not built (Step 9 scope cut): alert templates, scheduled alerts, a Bisaya alert version, alerts by
      SMS to numbers that only texted SAFE/HELP (they never asked for alerts — REG is the opt-in).
- [ ] Dev data left in the local database from browser checks: help requests #1166, #1167, #1199
      (a "TULONG REG …" test text was read as HELP), a few SMS-only test residents (0917 000 0101–0104)
      and one withdrawn alert; from Step 10 a "Privacy Test" resident (Poblacion) and a sample DPO contact.
      Delete `apps/api/.data/pglite` and re-run the seed for a clean start.

## Versions at setup (2026-12-05)

Node 24.15 · npm 11.12 · TypeScript 7.0 · Vite 8.4 · React 19.3 · React Router 8.5 · Tailwind CSS 4.3 ·
vite-plugin-pwa 2.0 · i18next 27 / react-i18next 18 · Express 5.3 · Zod 4.6 · tsdown 0.23 · tsx 4.23
