# Build log

What was built in each step, oldest first: what it does, what was checked and what was found on the way. Test
counts and sizes are the ones on that day. The short version is [PROGRESS.md](PROGRESS.md); the reasons behind
choices are in [DECISIONS.md](DECISIONS.md).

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

## After Phase 1 — desktop layout and About page (2026-12-08)

**Why:** on a laptop every resident screen was a 36 rem phone column in the middle of a grey page — it
looked like a phone app, not a website (it is also a portfolio piece, and LGU staff and relatives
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

## After Phase 1 — full code review and fixes (2026-12-08)

**Why:** before the project goes in a portfolio, the whole codebase was read again in five
passes from different angles (line by line, removed behaviour, callers across files, language
pitfalls, caches and wrappers) plus the project conventions. Each finding was then checked in a second
pass, most by running the real API against PGlite, and a final sweep looked for gaps. Hands-on checks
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

## Interface redesign, part 1 — the demo's portfolio page (2026-12-09)

**Why:** the public demo opened straight onto the residents' Home. Someone arriving from a portfolio or CV
link (recruiters, employers) saw a phone app with no explanation of what is special about it: the request
that survives no signal, plain SMS from any phone, the responders' board, the engineering behind it.

**Direction.** A bolder redesign, laptop first, keeping only the house logo as binding (not
the navy or the formal tone). Of seven directions, **"Typhoon Bulletin"** was picked: the
project told the way a PAGASA bulletin tells a storm. The product context for the design work is in
`apps/web/PRODUCT.md`.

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

**Design review.** A review against the chosen direction found small things to fix: label the points
with their stages, move the live stamp to the chart's top left, let the next section's heading show above a
laptop's fold, state the end-to-end count truthfully (10 tests, 14 runs), stop the phone legend promising
counts it hides, 44 px touch targets, and carry the bulletin look below the fold (the dark live card became
a ruled table). All done except section numbers, which would read as the same numbering as "Signal No.
1–3" beside them. A second look found nothing more.

**Recorded:** `apps/web/DESIGN.md` now describes the Typhoon
Bulletin look as built: colors, type, tables, the track chart, motion and the rules (red only in the logo,
Request Help and 911; amber marks "this one"). It covers the visual design only; this file's companion
`docs/DESIGN.md` stays the product design. Only the portfolio page uses the new look so far.

**Checked:** typecheck, lint, prettier, 14/14 end-to-end runs, a regular build (no `showcase-` files), the
demo's production build under the real CSP (fonts load, no console errors or violations). A script checked
every pair of chart labels, centers, points, point labels, title box and moment panel for overlap, with each
point chosen in turn, at 14 widths from 360 to 1920 px in English and Tagalog: none, and no sideways
scrolling. The next section's heading starts above the fold at 1440×900 and 1280×800. Every link and button
is at least 44×44 px. Keyboard: one tab stop for the track, arrow keys and Home/End move along it.

## Interface redesign, part 2 (first round) — residents' frame and Home (2026-12-09)

**Decided first:** the new look at every screen size now (laptop designed properly, phones keep their
one-column layout until part 3); Barlow Condensed for headings only, body text in the phone's own font;
frame and Home first, then the other pages; staff keep the navy look until part 4. Of three Home layouts
**"Alerts as a track"** was chosen.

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
- **Recorded:** `apps/web/DESIGN.md` now covers the resident frame and Home beside the portfolio page.

**Design review.** Six things came out of it, all addressed:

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
was unlayered, so it beat the residents' amber. That rule moved into the base layer too.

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

## Interface push: the demo's "No signal" switch (2026-12-10)

**Why:** the project is first a portfolio piece (decided 2026-12-10), and its best feature, a help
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

## Interface push: PAGASA wind signal on the incident (2026-12-10)

**Why:** the screens had the bulletin's signal tags in the design system but nothing real to put in
them; a typhoon's wind signal is what every resident checks first. A drawn storm track would have been
invented data, so the LGU relays PAGASA's signal instead (a real PAGASA feed stays on the Phase 3 list).

**What was built:** `WIND_SIGNALS` (1–5) in `packages/shared`; `windSignal` on incidents (migration
`0006_incident_wind_signal.sql`, a 1–5 check), set by the admin on a typhoon (Settings → Incident) and
sent to residents in `/bootstrap`. `components/WindSignal.tsx` draws it as the bulletin's signal tag
(one-hue ramp, white ring on the sea) on Home's band and the dashboard's band. The demo typhoon is
Signal No. 2. One API test (set, sent, 6 refused, cleared): **121 API tests**.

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

## Check before release (2026-12-22)

**Why:** a last look at everything a visitor, or someone reading the code, meets first.

**Fixed**

- **Sign-in limits were shared by all visitors on the live demo.** Render puts three proxies in front of the
  API, not one, so everyone counted as the same address. `TRUST_PROXY` is now 3 there, and a test sends the
  headers Render sends.
- **First visit while the server sleeps:** it said "no internet". Now it says the server is starting, and the
  demo shows a labelled copy of its data at once. A request made meanwhile waits on the phone and goes out
  when the server answers; the one-click staff sign-in keeps asking instead of failing. Only the demo's own
  build has the copy (`apps/web/demo-build.ts`).
- **Situation report:** the table by need counted resolved requests as open.
- **Texts:** `STATUS` after `TULONG` was answered in English. It now follows the number's last keyword.
- **Small phones:** the app's name was cut off at 375 px, "Matutuluyan" ran out of its tile, and the demo strip
  squeezed its sentence into a narrow column. Checked at 320, 360, 375 and 412 px in both languages.
- **"Send by SMS instead" never showed in the demo,** which has no number to text. The request's screen now
  shows the text itself, labelled as a preview.

**Tests added:** 46 unit tests for the web app (they had been missing), five API tests, among them a database that
hangs up on idle connections, and three end-to-end tests of the demo's own build. To check the unit tests, 14 lines
of the app were broken on purpose, one at a time: each time a test failed.

**Tidied:** the five files over 600 lines were split without changing what they do.

**Checked:** 131 API tests, 46 web unit tests, 17 end-to-end tests (21 runs), lint, types, Prettier, build.

## Full audit (2026-12-22 to 23)

**Why:** to use the whole project the way a resident, a responder, an admin and an attacker would, before showing it.

**How:** every main flow with normal, empty, invalid and error cases at laptop and phone size; then the code, one area
at a time; then a fresh review of all the changes. Each bug got a test that failed first. The findings, by severity
and with file and line, the open questions and what could not be checked are in [AUDIT.md](../AUDIT.md).

**The ones that mattered most:** a text such as "SAFE 5, need food" no longer marks people safe; a lost answer no
longer sends an alert twice; a request for help survives a full phone, a Wi-Fi login page and a removal that goes
wrong; a responder's phone no longer shows or loses requests that changed hands.

**Checked:** 219 API tests, 179 web tests, 44 end-to-end tests (71 runs), lint, types, Prettier, build. The
residents' JavaScript is still about 210 KB gzipped.

## New requests: heard, sorted, and safe from floods (2026-12-25)

**Why:** a review of the whole design found that nothing told a responder about a new request, that a new rescue
could sit under hours-old food requests, and that a script could fill the list by making up a new phone each time.

- **Floods:** 120 requests sent with a new phone id each were all saved. The old limit counted the id the phone
  gave itself. Now only an id the server has checked gets its own limit, and new phones share one per address
  (`apps/api/src/sync/limits.ts`). The same attack gets 60 a minute through. The rest are not refused but left
  unanswered: the outbox already kept anything the server didn't answer, so phones needed no change.
- **Order:** nobody on it yet, then the most urgent need, then the longest wait (`apps/web/src/staff/order.ts`).
- **Announced:** a band on every staff screen, a count on the browser's tab, and a sound to turn on
  (`apps/web/src/staff/request/newRequests.ts`, `apps/web/src/lib/sound.ts`).

**Found on the way:** Tagalog counts 2, 3 and 5 with the same form as 1, so "3 new requests" would have read as one;
a test that compares both languages caught it. And the app never checks for signal while hidden, so an alert that
waited for "online" would have gone quiet for good after one dropped connection.

**Checked:** 229 API tests, 196 web tests, 45 end-to-end tests (72 runs), lint, types, Prettier, build.

## Notifications with the app closed (2026-12-25)

**Why:** the band, the count and the sound need an open page. At three in the morning nobody has one.

- **Server** (`apps/api/src/push`): one place that is told about every new request, whether from the app, a text or a
  colleague. It answers the resident first, then picks the phones and sends, with the `web-push` library.
- **App** (`apps/web/src/lib/push.ts`, `public/push-sw.js`): a switch above the request list. A tap on the notification
  opens the request in the staff tab that is already open, or in a new one. An open list refreshes at once.

**Checked for real:** a visible Chrome with an empty profile, the app's tab closed, a request sent as from a phone:
the notification was there 0.1 to 0.7 seconds later, in every run whose arrival was timed, through Google's push service. The very first one,
right after turning it on, took up to 9 seconds.

**Found on the way:**

- A sign-in ends after 14 unused days, and the notifications would have stopped without a word. Now the phone gets a last
  one that says so.
- Windows can switch off all notifications, and then the browser says "shown" while nobody sees anything. The app can't know,
  so it says where to look if the first one doesn't appear.
- In the public demo a visitor would have received other visitors' made-up rescues all day. Those now start with "Demo"
  and stop after an hour.
- A wide button squeezed a notice to one word per line on phones in Tagalog. The button now goes below.

**Checked:** 258 API tests, 210 web tests, 47 end-to-end tests (74 runs), lint, types, Prettier, build.

## A new look: the covered court (2026-12-26)

**Why:** the app worked, but it looked like a formal bulletin: small headings, lists and cards in the middle of a
laptop screen. The people it is for are ordinary, and in a hurry.

- **Home** is two painted halves, red for help and green for safe, with the wind signal in the circle between them.
  Tapping the red half makes it grow into the first question.
- **Request help** went from one long form to four questions, each filling the screen. The answers stay when someone goes
  back, and after sending, Back leads Home instead of into the questions again.
- **Responders** get a side menu on laptops and a bottom one on phones, open requests in three lanes, a painted zone per
  request with one large next step, and a scoreboard on the dashboard. The situation report still prints on one page.
- **The demo's front page** draws one request across the map like a play on a court.

**Found on the way:**

- After a request was sent, the phone's Back button led into the finished questions. The app now steps back over them
  first (`rewind` in `apps/web/src/pages/RequestHelp.tsx`).
- The report lost its colors on paper and ran onto a second page. Print styles now keep both.
- In Tagalog several rows stuck out sideways on a 320 px phone. Every screen was measured at five widths in both languages.
- A review of the finished screens found what their maker no longer saw. "I'm safe" on a new phone opened a privacy page
  three screens long: now it is three sentences, with the whole notice one tap away. A responder's phone showed no request
  without scrolling. A request nobody had seen yet had "Seen" in bold, and an alert was cut off before its instruction.
- GitHub's slower computer failed tests that pass here. Two were small faults in the app: while someone new registered,
  the menu showed no current place, and a request saved in the few milliseconds of the app's last look at the queue left
  a second late (`doFlush` in `apps/web/src/lib/outbox.ts`). In three others the test acted before the screen was ready.
  The web tests then passed 20 times out of 20 with four runs at once; before, 4 of 12 failed.

**Checked:** 258 API tests, 211 web tests, 48 end-to-end tests (76 runs), lint, types, Prettier, build. The residents'
JavaScript is still about 210 KB gzipped, and a first visit about 245 KB with the typeface.

## The seconds after a release (2026-12-27)

Checking the live site right after a release showed a script that would not load. A page can reach a phone before the
files it asks for reach the host. Cloudflare Pages then answered with the app's own page and "200 OK", and our own
rule told the browser to keep that for a year. The service worker kept it too.

Recreated with a small server that behaves like the host: when the main file was the late one, the app **stayed blank**,
after a reload and without signal, although the file was there by then.

- `apps/web/hosting.ts` (new, out of `vite.config.ts`): the build writes `assets/404.html`, so Pages answers "not found"
  with `no-store`, and the service worker keeps only real files. The year-long rule for `/assets/` is gone, because the
  host adds a rule to every answer, also to "not found". Saving the app on a first visit takes a second or so longer, in
  the background; after that the service worker answers.
- Checked on a real Pages preview: 404 and `no-store` for a missing script, the app itself for `/centers`.
- **Found on the way:** when the staff area does not download (also: opened with no signal), "Try again" lay under the
  header on phones and could not be pressed. The header now floats only over a painted zone (`components/Layout.tsx`).

**Checked:** 258 API tests, 213 web tests, 49 end-to-end tests (77 runs), lint, types, Prettier, build.

## Everything fits on a small phone (2026-12-27)

A test at phone size (375 px) found two faults; measuring every screen from 320 to 1,920 px in both languages found
more of the same kind.

- **Send was off the screen** on the last question of Request Help, which says "You can send now". On small phones
  "Next" was too, and on a 1280 × 720 laptop Send was cut off. The button now stays in view (`InView` in
  `pages/RequestHelp.tsx`), except on a phone held sideways, where it would leave no room for the answers.
  - A field someone types in moves clear of the button. Browsers count a field behind a pinned button as visible.
  - "Your request was not saved" scrolls into view, because Send can now be pressed far from where it appears.
  - The first version still lost Send behind the 911 bar when "Can't reach the server yet" showed on a 320 × 568 phone
    in Tagalog (and at 360 × 560 in both languages): a pinned element can't leave the box it is in, and the strips above
    had pushed that box down. The button can now rise past the first answer, the strips are slimmer on low phone
    screens, and "A new version is available" waits until the questions are done.
- **The staff header said "Respond…"**, and "Mga responder" was cut on every phone. The title now takes two lines when it
  has to; below 360 px the logo gives it its place.
- **Pages slid sideways** on laptops: the header in Tagalog at 1280 px, and the filters of Centers from 1536 px, in both
  languages. The header now has more than 50 px to spare at every laptop width.
- **The row of centers on Home** let a long word push the page wider. "Puno na" ended exactly at the edge at 1280 px on
  Windows; GitHub's Linux browser draws letters a hair wider and found the page 1 px too wide. The columns are now equal
  whatever is in them, the status words are smaller, and a long name breaks instead of running into the next one. On
  Centers the same words had no room to spare on a 320 px phone. The width tests now draw letters 3% wider, so they find
  this on any computer.
- The circle on Home animated every change of its place, not only its growth under a mouse. When the window went from
  laptop to phone width it crossed the edge for a moment, and the new width test saw it. It now moves at once.

The new tests fail on the code from before.

**Checked:** 214 web tests, 57 end-to-end tests (89 runs), lint, types, Prettier, build. The API did not change.

## Words that ran off their buttons (2026-12-28)

Going through the app by hand at phone size, staff screens included, showed what the width tests could not: words can
run over each other inside a page that is exactly as wide as the phone.

- **"Bukas" and "Sarado" lay on top of each other** above the list of requests, from 360 to 393 px in Tagalog; "Closed"
  ran off its button at 360 px in English. The two lists shared a row with Options, and a column that may shrink to
  nothing (`minmax(0, 1fr)`) gives way instead of wrapping. They now have the full width; Options sits under them, next
  to the time of the last update.
- **"Dashboard" was wider than its fifth of the staff's menu** on phones up to 375 px. Each word now gets the room it
  needs.
- **The barangay filter on Centers** read "Lahat ng b…". The filter is never narrower than its longest choice, and the
  button beside it goes to a row of its own when both don't fit. Tagalog says "Lahat ng brgy." there.

`e2e/phone-width.spec.ts` checks that every word stays inside its button or link and that a closed list shows its
choice in full: the resident's and the staff's main screens, seven widths from 320 to 430 px, both languages, letters
3% wider. It fails on the code from before.

**Checked:** 214 web tests, 61 end-to-end tests (93 runs), lint, types, Prettier, build. The API did not change.

## A first visit in the seconds after a release (2026-12-28)

Checking the live site about a minute after a release, one of eight first visits measured as a page without its
stylesheet. That fits a file that was not on the host yet; the "not found" itself was not seen. Since the change of 27
December nothing wrong is kept, but a browser asks only once: without the stylesheet the app stays bare text, and
without its script it stays blank, until someone reloads.

`apps/web/public/first-files.js`, loaded before those files, asks again after 1, 2, 4, 8 and 15 seconds, then stops:

- **The stylesheet** is asked for next to what is on the screen, so nothing typed is lost.
- **The script:** the page opens again, because the app had not started. The count is kept in `sessionStorage`; where
  that is blocked it doesn't reload, because without a count it could go on forever.

It also helps when a weak signal drops one of the files. `e2e/first-files.spec.ts` fails without it.

**Checked:** 214 web tests, 64 end-to-end tests (96 runs), lint, types, Prettier, build. The API did not change.

## Versions at setup (2026-12-05)

Node 24.15 · npm 11.12 · TypeScript 7.0 · Vite 8.4 · React 19.3 · React Router 8.5 · Tailwind CSS 4.3 ·
vite-plugin-pwa 2.0 · i18next 27 / react-i18next 18 · Express 5.3 · Zod 4.6 · tsdown 0.23 · tsx 4.23
