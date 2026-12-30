# Project Barangay — Design

> Living design doc. Written 2026-12-04 from the initial design review.
> When a decision changes, update this file **and** add a line to the [decision log](DECISIONS.md).

A disaster-ready community app for the Philippines that keeps working during typhoons and floods when
internet is weak or gone. Residents mark themselves safe, request help, and find evacuation centers and
relief points. Barangay/LGU/NGO staff coordinate the response from a dashboard. LGUs and NGOs are the
future paying customers.

---

## 1. Roles

| Role                                           | Can do                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Resident**                                   | Mark self/household safe, send help requests, find evacuation centers + relief points, view hotlines. No password — identified by a device token (and optionally a phone number).                                                                                                                                                                                            |
| **Responder** (barangay responder / volunteer) | See help requests in their assigned barangays (and any with no barangay yet, e.g. an SMS that named no place), read the inbox of unreadable texts, claim them, move status forward (acknowledged → en route → resolved), log requests received by radio/phone/walk-in. See the dashboard for their barangays; update headcount, status, schedule and items of centers there. |
| **Admin** (LGU / NGO)                          | Everything a responder can, plus: dashboard, manage incidents, evacuation centers, relief points, hotlines, staff users, send broadcasts, read audit logs.                                                                                                                                                                                                                   |

---

## 2. Risks and how the design answers them

### The three big ones

1. **A help request nobody is watching is worse than no button.** People wait instead of calling.
   - Do not launch to real residents without at least one barangay/MDRRMO committed to monitoring.
   - Hotlines are always shown next to the Help button.
   - Every request shows "Seen by responder ✓" vs "Not yet seen" so people know when to escalate.
2. **Install-before-disaster.** Offline only works if the app was opened while online. Adoption is a
   barangay onboarding problem (pre-season drives, QR posters at barangay hall) — and what LGUs judge you on.
3. **Inbound SMS is harder than outbound.** Semaphore's API documents sending only (regular, priority, OTP) —
   no inbound/webhook found. Short codes need telco deals.
   - **Inbound + replies:** Android phone with a local SIM running an open-source SMS gateway app
     (e.g. _SMS Gateway for Android_ by capcom6) that POSTs incoming texts to our webhook.
     Residents text a normal 09xx number (works with unli-text promos).
   - **Bulk outbound alerts:** Semaphore.
   - Both live behind one `SmsProvider` interface so providers can be swapped.

### Technical gotchas

- **Free tiers that sleep are the wrong shape for disaster traffic** (idle for weeks, then a spike).
  Render free spins down when idle; Supabase free pauses inactive projects. OK for dev; pay for always-on before a pilot.
- **Offline maps:** OSM's public tile servers forbid bulk prefetching. Use our own PMTiles extract of the pilot
  municipality (static file). **List-first UI** (sorted by distance) — a map is the enhancement, not the core.
- **Background Sync is Chromium-only.** Also sync on app open, on `online`, on visibility change, on a timer.
  `navigator.onLine` lies (true on Wi-Fi without internet) — only a successful request proves connectivity.
- **Storage eviction** on low-storage phones → call `navigator.storage.persist()`.
- **CGNAT:** PH mobile carriers share IPs across many subscribers → rate-limit by device token / phone, not IP.
- **No Bluetooth mesh from a PWA** (Web Bluetooth can't advertise; no Wi-Fi Direct). Mesh = native Android
  (Phase 3). PWA-possible alternative: **QR store-and-forward relay**.
- **SMS cost/encoding:** cost = recipients × segments. One emoji or curly quote switches to UCS-2
  (160 → 70 chars/segment). Templates must use plain GSM-7 characters only.
- **Don't duplicate NDRRMC/telco cell broadcasts** (RA 10639 free mobile disaster alerts). Our broadcasts are
  hyper-local and operational: "Covered court FULL — go to San Isidro ES", "Relief at 2 PM, bring ID".

### Privacy (Data Privacy Act) — not legal advice; have the LGU's DPO review

- Processing to protect life and health is allowed, but still required: privacy notice, minimal data,
  retention limits, role-based access, audit logs. Medical requests = sensitive personal information.
- **No public search-by-name** for check-ins (stalking/trafficking risk). Sharing is resident-initiated
  (share sheet / SMS / private link).
- LGU = Personal Information Controller, we = Personal Information Processor → data processing agreement per LGU.
- Retention policy target: anonymize household/medical data N days after an incident closes (N decided with LGU).
- **Privacy notice** (plain language, EN/TL): what is collected, why, who sees it (incl. the companies that
  host the app and send texts), text alerts and how to stop them, data kept on the phone, retention, rights,
  and the DPO's contact (an organization setting, since each LGU has its own DPO). It has a version
  (`PRIVACY_NOTICE_VERSION`) stored with each consent; when the meaning changes the version is bumped and
  people who agreed to an older one see "The privacy notice has changed" on the home screen, **below**
  Request Help and I'm Safe, and agree again on the notice page. Nothing is ever blocked while they haven't.

### Features added during review

- **Incidents** — everything operational belongs to an incident (e.g. "Typhoon X, Nov 2026").
- **Staff-entered requests** (radio, phone call, walk-in) with `source = staff`.
- **Short reference codes** (#4821) for humans, never used twice; UUIDs for machines.
- **Assignment** — responder claims a request so two teams don't go to the same house.
- **Unparsed SMS inbox** — every text that isn't understood still reaches a human.
- **Offline hotlines page.**
- **"Send by SMS instead"** — if a request is stuck in the outbox, open the SMS app pre-filled via an `sms:` link.
- **"I'm Safe" sharing** via share sheet / SMS (no backend, works without data).
- Later: DSWD/DROMIC-style exports, vulnerable-persons registry (sensitive — Phase 2 with care).

---

## 3. Roadmap

### Phase 1 — "One barangay, one typhoon" (~10–12 weeks at ~15 h/week; adjust to real hours)

| Wk   | Step | Feature                                                                       |
| ---- | ---- | ----------------------------------------------------------------------------- |
| 1    | 1    | Monorepo, PWA shell, EN + Tagalog, (deploy pipeline once accounts exist)      |
| 2    | 2    | Database, staff auth + roles, audit log                                       |
| 3    | 3    | Facilities (evac centers + relief points): admin CRUD + offline resident list |
| 4    | 4    | Resident onboarding (consent, barangay, household) + I'm Safe + sharing       |
| 5–6  | 5    | **Help request + outbox/sync** (the hard part)                                |
| 7    | 6    | Responder view: claim, status updates, offline-capable                        |
| 8    | 7    | Admin dashboard: table, filters, counts, basic map                            |
| 9–10 | 8    | SMS inbound (SAFE/HELP/STATUS/EVAC) + replies + unparsed inbox                |
| 11   | 9    | SMS broadcast to registered numbers (preview → confirm)                       |
| 12   | 10   | k6 load test, privacy notice, pilot prep                                      |

**Deliberately not in Phase 1:** photos, notifications, offline map tiles, relief inventory
(free-text "available items" instead), Bisaya UI (keys ready; Bisaya **SMS keywords** are included).
Added after Phase 1 (2026-12-10): **relief supply levels**, a first step towards inventory: each center or
relief point lists the supplies it gives out (water, food packs, rice, hygiene kits, medicine, blankets,
baby supplies) with a level (plenty, low, out), not a count, so a busy desk can keep it current.
Also added after Phase 1 (2026-12-10): **one photo with a help request** (§7 "Payload budget"), taken or
chosen on the phone, made small there and sent after the request itself.
And (2026-12-25): **notifications for responders** about new requests, also with the app closed (§7 "How responders
hear about a request").

### Phase 2 — "Multiple barangays, real operations"

More photo uses (several per request, photos from responders) · offline map pack (PMTiles) · relief inventory · Bisaya UI ·
phone verification (OTP) · vulnerable-persons registry · DSWD-style CSV exports ·
retention/anonymization jobs · live family-status links · PostGIS.

### Phase 3 — "Product"

Multi-tenant self-onboarding for LGUs/NGOs (`org_id` exists from day 1) · billing · analytics (response times,
heatmaps, after-action reports) · QR store-and-forward relay · native Android wrapper (Capacitor) for mesh ·
PAGASA/NDRRMC feed integration.

---

## 4. Database schema (PostgreSQL)

Principles:

- **Client-generated UUIDs** for anything a phone creates → retries are idempotent.
- **Every operational row has `org_id`.** Check-ins, help requests and alerts also have `incident_id`, which is
  empty when no emergency was declared yet.
- **Minimal PII.** Residents never need email/password; phone is optional.

```
organizations       id, slug, name, type(lgu|ngo), sms_number?, privacy_contact? (DPO, shown in the notice)
barangays           id, org_id→, name, psgc_code, center_lat, center_lng
users  (staff)      id, org_id→, name, email, password_hash, role(admin|responder), is_active
user_barangays      user_id→, barangay_id→                    -- responder coverage
staff_sessions      id, user_id→, token_hash, expires_at      -- signed-in staff; the token itself is not stored
push_subscriptions  endpoint, session→ (unique, gone with the session), p256dh, auth, language,
                    last_opened_at                            -- phones to notify
push_keys           one row: the server's own key pair for notifications, made on the first start and never replaced
incidents           id, org_id→, name, type, status(active|closed), wind_signal?(1–5, PAGASA, relayed
                    by the LGU), started_at, closed_at

residents           id(uuid), org_id→, barangay_id→, display_name, phone?, language,
                    device_token_hash?, consent_version?, consent_at?, sms_alerts, sms_opt_out
household_members   id(uuid), resident_id→, name, age_group(child|adult|senior)

check_ins           id(uuid), org_id→, incident_id?→, resident_id→, member_id?→ (null = self),
                    person_name?, barangay_id?→, status(safe|evacuated), facility_id?→, source(app|sms|staff),
                    people_count (1 from the app; "LIGTAS 4 …" by SMS = one row for 4),
                    client_created_at, received_at                -- append-only
help_requests       id(uuid), org_id→, incident_id?→, ref_code UNIQUE, resident_id?→, reporter_name?, reporter_phone?,
                    type(rescue|medical|food_water|shelter|other), people_count,
                    barangay_id→, landmark, lat?, lng?, accuracy_m?, notes,
                    status(new|acknowledged|en_route|resolved|cancelled),
                    assigned_to?→users, duplicate_of?→help_requests, possible_duplicate_of?→,
                    source(app|sms|staff), verified, created_by_user_id?→, client_created_at, received_at,
                    acknowledged_at?, resolved_at?, updated_at
help_request_events id, help_request_id→, actor_user_id?, actor_resident_id?, kind,
                    from_status?, to_status?, note?, client_created_at, received_at
help_request_photos help_request_id→ (primary key; deleted with the request), mime, bytes (bytea),
                    byte_size, created_at          -- one photo per request, ≤ 200 KB

facilities          id, org_id→, barangay_id→, kind(evacuation_center|relief_point), name,
                    landmark, lat, lng, capacity?, headcount?, status(open|full|closed),
                    schedule_text, available_items_text, supplies(jsonb: [{item, level}]),
                    contact_phone, updated_at, version
hotlines            id, org_id→, barangay_id?, label, number, sort_order
broadcasts          id, org_id→, incident_id?, created_by→users, body_en, body_tl?,
                    target_barangay_ids[] (empty = everyone), send_sms, recipient_count,
                    segment_count, withdrawn_at?, created_at
                    -- each text is a row in sms_messages (broadcast_id→); delivery counts come from there
sms_messages        id, org_id, direction(in|out), phone, body, provider, provider_msg_id UNIQUE,
                    status(received|queued|sent|delivered|failed), parsed_command?, parse_status?(ok|failed|ignored),
                    handled_at?, handled_by?→, related_type?, related_id?, broadcast_id?→,
                    attempts, next_attempt_at?, sent_at?, error?, created_at
audit_logs          id, org_id, actor_user_id, action, entity_type, entity_id,
                    before jsonb, after jsonb, ip, created_at     -- triggers refuse UPDATE, DELETE and TRUNCATE
```

Relationships: organization 1→N barangays, users, incidents, facilities, hotlines · incident 1→N check_ins,
help_requests · resident 1→N household_members, check_ins, help_requests · help_request 1→N help_request_events, 1→0..1 help_request_photos.

Notes:

- **Plain `lat/lng` in Phase 1**, PostGIS in Phase 2. LGUs think in barangays; per-barangay data is small;
  distance sorting can happen on the phone.
- **`help_request_events`** = auditable status history + conflict trail.
- **`sms_messages.provider_msg_id UNIQUE`** — gateway apps retry webhooks; this blocks duplicates.
- **`ref_code`** is unique across the whole database: one sequence, never restarted.
- **`check_ins`** append-only; current status = latest row per person per incident.
- Barangays use **PSGC codes** (PSA's Philippine Standard Geographic Code).

---

## 5. API (REST, `/api/v1`, JSON, gzip)

Auth: **device token** for residents (random secret created on first launch, stored hashed);
**staff session token** (opaque random token, stored hashed in `staff_sessions`, 14-day sliding expiry —
chosen over JWT in Step 2 because deactivating a user or logging out must end access immediately).
Residents send `X-Device-Token: <residentUuid>.<secret>`; staff send `Authorization: Bearer <token>`.

| Endpoint                                                   | Who           | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                                              | public        | Liveness + connectivity check (tiny response)                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `resident.upsert` op via `/sync/push`                      | device        | Register (first time: `X-Device-Token` id must match; server stores SHA-256 of the secret) or replace profile + household. Goes through the outbox so it works offline                                                                                                                                                                                                                                                                                                                             |
| `DELETE /residents/me`                                     | device        | "Remove my information": names/phone erased everywhere, device token retired, anonymous counts kept — household member ids stay, without names, so a family still counts as its people (online only). A profile update that arrives after the erase is refused (`erased`). Photos are deleted outright                                                                                                                                                                                             |
| `PUT /residents/me/help-requests/:id/photo`                | device        | The photo for one of this phone's own requests, sent after the request: the JPEG itself (`Content-Type: image/jpeg`, ≤ 200 KB, must start like a JPEG). Sending again replaces it; moves the request's `updated_at` so responders' lists pick it up. 404 for another phone's request, 413 if too big. Online only (the phone retries with backoff)                                                                                                                                                 |
| `GET /bootstrap?org=`                                      | public        | Barangays, facilities, hotlines, active incident, alerts (last 72 h, not withdrawn, the newest 5 per barangay and for everyone — no counts or names). **CDN-cached 60 s** + 30 s in-memory cache + ETag/304 — spike absorber. `org` defaults to the server's default org                                                                                                                                                                                                                           |
| `GET /sync/pull?since=`                                    | device        | This phone's own help requests changed since the cursor (ref, status, when it was seen, left for and closed — no staff names or notes). Cursor = server time − 2 min overlap; `no-store`; polled only while a request is open                                                                                                                                                                                                                                                                      |
| `POST /sync/push`                                          | device/staff  | Batch of outbox ops → per-op result                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `help_request.create` op via `/sync/push`                  | device        | Request Help. **No registration needed**: an unknown phone is registered quietly by its device token. Returns `ref`. Flags `possible_duplicate_of`, never merges                                                                                                                                                                                                                                                                                                                                   |
| `help_request.cancel` op via `/sync/push`                  | device        | Requester only, while `new`/`acknowledged`. Later → `cannot_cancel` + a `cancel_requested` event for the responder                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /auth/login` · `/auth/logout` · `GET /auth/me`       | staff         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /auth/demo`                                          | public (demo) | **Public demo only** (404 otherwise): `{ role }` → a session as the demo admin or responder, no password (§10)                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /help-requests?since=`                                | staff         | Responders scoped to their barangays. No `since`: every open request + closed in the last 7 days; with `since` (the previous `cursor`, opaque: time + the person's area): everything changed, oldest first, in pages of 500 (`more: true` = ask again at once). A cursor made for another area (barangays or role changed) gets the full list with `reset: true`. Includes contact details, assignee, possible-duplicate ref, cancel-requested and has-photo flags                                 |
| `GET /help-requests/:id`                                   | staff         | Request + timeline (staff names; residents anonymous) + requests merged into it                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /help-requests/:id/photo`                             | staff         | The resident's photo (`image/jpeg`, `Cache-Control: private, no-store`); 404 outside the person's barangays. Shown on the request's page, never kept on the responder's phone                                                                                                                                                                                                                                                                                                                      |
| `POST /help-requests` · op `help_request.log`              | staff         | Radio/phone/walk-in requests (`source=staff`, verified); responders only in their barangays                                                                                                                                                                                                                                                                                                                                                                                                        |
| `POST /help-requests/:id/events` · op `help_request.event` | staff         | Status change or note. Forward-only; a late change is kept as `status_superseded` and answered `duplicate`. Closing without help needs a reason                                                                                                                                                                                                                                                                                                                                                    |
| `POST /help-requests/:id/merge` · `/not-duplicate`         | staff         | Merge (`duplicate_of`; the duplicate then follows the main request's status, and what a responder still does on it is noted there) or clear the possible-duplicate flag. An open request can't be merged into a closed one (`target_closed`). Online only                                                                                                                                                                                                                                          |
| `GET/POST /help-requests/:id/texts`                        | staff         | The text conversation behind a request, oldest first (its texts, the system's replies, staff replies) and the number to text back. POST `{ body }` (≤ 300 chars) queues a reply through `SMS_PROVIDER`, audited; 10 texts per number per hour; 404 outside the person's barangays. Online only                                                                                                                                                                                                     |
| `GET /dashboard/summary?incidentId=`                       | staff         | Active incident by default (or a past one; none → last 7 days + all open). Counts by status / need / barangay, people waiting, longest wait, median minutes to acknowledge, possible duplicates, unverified; check-ins as people by latest status; evacuation-center totals. Responders: their barangays. Merged duplicates counted once. `no-store`                                                                                                                                               |
| `GET/POST/PATCH /facilities`                               | admin         | PATCH carries `version` (optimistic concurrency → 409 `version_conflict` + `current`). Responders may PATCH headcount/status/schedule/items/supplies in their barangays                                                                                                                                                                                                                                                                                                                            |
| `POST /facilities/:id/headcount`                           | staff         | `{ delta }` applied atomically (registration desks counting at once)                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET/POST/PATCH /barangays` · `GET/POST/PATCH /hotlines`   | admin         | Staff can read; `archived: true` hides from residents (never hard-deleted)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PATCH /organization`                                      | admin         | Name, the SMS number residents text, and the Data Protection Officer contact shown in the privacy notice                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET/POST/PATCH /incidents` · `POST /incidents/:id/close`  | admin         | One active at a time. Declaring one adopts requests still open with no incident and the last 24 h of check-ins with none (help is asked for before anyone declares the emergency). `GET` is open to all staff.                                                                                                                                                                                                                                                                                     |
| `POST /broadcasts/preview` → `POST /broadcasts`            | admin         | Preview first: who gets it, the exact text per language (`<org name>: …`, GSM-7), SMS count and cost (`SMS_COST_PER_SEGMENT`). Send recounts recipients inside the transaction, queues one text per number through `SMS_BULK_PROVIDER`, audits without numbers                                                                                                                                                                                                                                     |
| `GET /broadcasts` · `POST /broadcasts/:id/withdraw`        | staff · admin | List (latest 50) with delivery counts. Withdraw hides it from `/bootstrap` and cancels texts not yet sent; sent texts can't be recalled                                                                                                                                                                                                                                                                                                                                                            |
| `GET/POST/PATCH /users`                                    | admin         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /audit-logs?limit=&before=`                           | admin         | Newest first. In the public demo the IP address is always empty: visitors share one admin account                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET /push/key` · `PUT/DELETE /push/subscription`          | staff         | Notifications on this phone. `PUT` saves the browser's address for the current sign-in; a new one is sent a first notification and refused (409 `push_not_delivered`) if that fails. Only known push services (400 otherwise)                                                                                                                                                                                                                                                                      |
| `GET /sms/inbox` · `POST /sms/:id/handled`                 | staff         | Texts no command could be read from, help words first ("pls po tulong baha"). Staff call back, make a request from it (linked), or mark it done                                                                                                                                                                                                                                                                                                                                                    |
| `GET /sms/messages?before=&phone=`                         | admin         | Every text in and out, newest first, 50 a page; `before` = the id of the last text shown (one alert's texts share a timestamp)                                                                                                                                                                                                                                                                                                                                                                     |
| `POST /sms/simulate`                                       | admin         | **Development and the public demo only** (404 otherwise): handle a typed text as if a phone sent it; replies never leave the server in the demo                                                                                                                                                                                                                                                                                                                                                    |
| `POST /webhooks/sms/inbound` · `/webhooks/sms/status`      | gateway       | `?token=` / `X-Webhook-Token` (`SMS_WEBHOOK_TOKEN`) **or** the gateway's HMAC signature (`X-Signature` over raw body + `X-Timestamp`, ±5 min; `SMS_WEBHOOK_SIGNING_KEY`). Accepts SMS Gateway for Android events (`sms:received`, `sms:batch:received`, `sms:sent/delivered/failed`) or a plain `{ from, message, id? }`. Same `provider_msg_id` twice → handled once. Each text is stored, handled and its reply queued in **one transaction**, so a failure lets the gateway's retry start clean |

Push batch shape:

```json
POST /api/v1/sync/push
{ "ops": [{ "opId": "6f1c…", "type": "help_request.create",
            "data": { "id": "9a2e…", "type": "rescue", "peopleCount": 5, "barangayId": 12,
                      "landmark": "tabi ng kapilya", "lat": 14.61, "lng": 121.02, "accuracyM": 25,
                      "notes": null, "reporterName": null, "reporterPhone": null,
                      "at": "2026-12-04T09:12:00Z" } }] }
→ { "results": [{ "opId": "6f1c…", "status": "applied", "ref": 4821 }],
    "serverTime": "2026-12-04T09:15:02Z" }
```

Per-op `status`: `applied` | `duplicate` (already had it — treat as success) | `rejected` (with reason).

---

## 6. SMS command format

| Command | Aliases        | Format                                    | Example                                     |
| ------- | -------------- | ----------------------------------------- | ------------------------------------------- |
| SAFE    | LIGTAS, LUWAS  | `SAFE [count] [name] [barangay]`          | `LIGTAS 4 Juan Cruz San Isidro`             |
| HELP    | TULONG, TABANG | `HELP <type> [count] <barangay/landmark>` | `TULONG SAGIP 5 San Isidro tabi ng kapilya` |
| STATUS  |                | `STATUS [ref]`                            | `STATUS 4821`                               |
| CANCEL  |                | `CANCEL [ref]`                            | `CANCEL 4821`                               |
| EVAC    |                | `EVAC <barangay>`                         | replies with open centers + free space      |
| REG     |                | `REG <name> <barangay>`                   | register number for alerts                  |
| STOP    |                | `STOP`                                    | opt out of alerts                           |

Help type keywords: `RESCUE/SAGIP`, `MEDICAL/MEDIKAL`, `FOOD/PAGKAIN`, `WATER/TUBIG`, `SHELTER/TIRAHAN`.
`SOS` and `SAKLOLO` also count as HELP (what people text in a panic). Type and count may come in either
order (`HELP 5 RESCUE …`); "5 tao", "5 katao", "5 ka tawo" are read as a count.
Bisaya type keywords: **get from a native speaker** — keyword table lives in config, not code.

Parser rules:

- **Never drop an emergency.** Anything starting with a HELP keyword creates a request even if the rest fails
  (`type = other`, flagged for review). Messages matching no command → unparsed inbox.
- **Never mark someone safe by mistake.** A text that starts with SAFE/LIGTAS but is a question, has a "not"
  or a "but", or mentions someone missing or a need ("Ligtas kami pero naiwan si lola") is not a check-in: it
  waits in the staff inbox, marked. Command words are matched exactly, except that a help word may be stretched
  ("TULOOONG") or come after an emoji or a dash.
- In the inbox, texts that ask for help in other words ("Tulungan nyo kami", "binabaha", "SAVE US") are marked
  and shown first.
- Case-insensitive, extra spaces ignored. Barangay fuzzy-matched against the org's barangay list
  ("sn isidro" works); the remainder is name/landmark. The place called a barangay ("Brgy San Isidro") wins
  over a street or purok of the same name ("Mabini St", "Purok 3"), and a numbered barangay must be called
  one ("Brgy 12"). When unsure, no barangay is better than a wrong one: every responder sees those.
- The number of people is read right after the need, or anywhere as "5 tao" / "5 kami". If the text gives none,
  the reply doesn't state one.
- Registered numbers can send just `SAFE` or `HELP RESCUE` (profile fills the rest).
- Same number + same command within 15 min → reply "Natanggap na ang #4821" instead of a new request.
  For HELP the new text is added to the request's timeline and fills what it was missing (barangay, type,
  landmark) — so "HELP" then "HELP RESCUE 5 San Isidro" is one request. A **different** need or place is a
  new request, flagged `possible_duplicate_of` for a person to judge (a rescue must not hide inside a food request). So is another number of people at an unrelated landmark: one phone, two families.
- Reply in the language of the keyword used, GSM-7 characters only, always include the ref code.
  Neutral words (STATUS, EVAC…) → the resident's language; unknown number → Tagalog if the text has Tagalog
  words (po, tulong, mga…), else English. Bisaya keywords get English until Bisaya replies are written (Q4).
- Cap replies per number per hour (`SMS_REPLY_LIMIT_PER_HOUR`, default 10) so a stuck phone can't drain credits. What staff write back has its own cap, so the family's texts never use it up. Over the cap the command is still carried out — a HELP is still created — only the reply is skipped.
- STATUS / CANCEL only ever answer about requests from that number (or its registered resident); someone
  else's ref gets "no request #… from this number". CANCEL with no ref cancels the latest **open** one,
  texted ones first; STATUS with no ref prefers an open one too.
- **A number typed in the app is not proof of owning it** (that needs a code by text, Phase 2). So a phone
  can only see, cancel or add photos to requests it made in the app — never to one texted from the number in
  its profile — and removing its information leaves the callback number on a texted request still open.
- SAFE from an unknown number creates a minimal SMS-only resident (number, the name and barangay texted) so
  the check-in can be counted. From a registered household, `SAFE` alone (or with the household's full number)
  marks everyone on it; `SAFE 2 …` or "SAFE kami 2" is one record of two people and "SAFE ako" of one, never the
  whole family. Another name from the same phone is a second family, counted beside the first;
  "Ana", "ANA SANTOS" and "Ana Santos" are one person.
- CANCEL is carried out only when the text says nothing else than that ("Cancel na po", "CANCEL 4821 ligtas na
  kami"), STOP when it is short or speaks of the alerts ("STOP ALERTO"). A longer text that starts with them
  ("Cancel na po ba ang klase?") goes to the staff inbox. So does a call for help behind any command word
  ("EVAC tulong po nalulunod na kami"), marked.
- REG records consent (`consent_version = sms:<notice version>`) and turns alerts on; it needs a barangay.
  STOP sets `sms_opt_out` (alerts only — replies to the person's own texts still go out).
- REG from a number lifts its STOP for **every** profile on that number (STOP covered the whole number). A STOP from a number never seen before is kept too (the number and nothing else), and when someone changes number in the app the STOP stays with the old one.
- **Alerts (broadcasts) by SMS** go to numbers with `sms_alerts` on, in the chosen barangays, **one text
  per number** (a family phone shared by several profiles gets one, in the language of the profile updated
  last), and never to a number where any profile has `sms_opt_out` — STOP came from the phone itself, so it
  beats a ticked app checkbox. Tagalog profiles get the Tagalog text when the admin wrote one.
- Alert texts are sent in batches (Semaphore: up to 500 numbers per call, 1,000 allowed). A batch whose answer came too late or got lost is marked failed, not sent again: it may have gone out, and would be billed twice; replies to people
  who texted us are always sent before queued alerts.
- Texts from non-mobile senders (network promos, short codes) are stored as `ignored` and never answered.
  A full number from another country is not answered either, but its text waits in the staff inbox.
- Unreadable texts get one short reply ("Our staff will read this…") and wait in the staff inbox, calls for help first (the longest waiting on top). If the number has an open request, the text is also added to it as a note.

Example reply:
`Natanggap ang TULONG #4821 (SAGIP, 5 tao, San Isidro). Reply STATUS 4821 para sa update. Kung lumala, tumawag sa 911.`

---

## 7. Offline sync strategy

Two kinds of data, opposite strategies:

|               | Reference data                         | User actions                                  |
| ------------- | -------------------------------------- | --------------------------------------------- |
| Examples      | facilities, hotlines, alerts, incident | check-ins, help requests, status changes      |
| Who writes    | server/admin                           | the phone                                     |
| Direction     | **pull** (delta by cursor, ETag/304)   | **push** (outbox)                             |
| Conflict rule | server always wins; phone never edits  | idempotent by UUID; status moves forward only |

### Outbox

1. User taps Send → write to IndexedDB `outbox` with a fresh UUID; show it immediately, labeled honestly:
   **"Saved on phone — not yet sent."**
2. Flush on: app open, `online` event, visibility change, retry timer, and right after any new action. App open
   and a new action make every queued op due at once (ops go in order, so a new help request must never wait
   behind an older op's backoff). Background Sync (Chrome) is not used yet.
3. Exponential backoff **with random jitter** (thousands of phones reconnect at once after a storm).
4. Server returns per-op result → remove from outbox, store `ref_code`, label flips to "Sent ✓ #4821".
5. Offline, or still unsent after 1 min → offer **"Send by SMS instead"** with pre-filled text
   (`packages/shared/src/sms.ts` builds it, the same table the SMS parser reads).
6. Status comes back via `GET /sync/pull` — every 30 s while the status screen is open, and in each sync pass,
   only while the phone has an open request. When the app opens, every hour after, and when a
   cancellation is refused, it asks for all of them instead of the changes: a change list can't mention a request
   the server no longer has. An open one missing from the answer is shown as no longer followed.
7. Only the API's own answer counts: a Wi-Fi login page (whatever its status code) or a cut-off answer is treated
   as no signal, so nothing is shown as sent, or as removed, that wasn't.
8. Nothing ends in silence. If the phone's storage is full or blocked, the screen says so and offers 911. A
   request the server refused stays on Home for a day, or until one made after that got through, with other ways
   to get help. If the server retired this
   phone's identity ("Remove my information" went through but its answer was lost), the phone takes a new one
   and sends the request once more, with its cancellation if there is one. The household moves along, so the
   family can still check in. A request made while the removal is under way is kept and sent as from a new phone.
9. A location rougher than 5 km is left out: it is a guess from the internet address, and would point
   responders the wrong way.

### How responders hear about a request

- The list puts the requests nobody has taken first, and among those the most urgent need: rescue, medical, other,
  shelter, food or water; then the longest wait. "Other" comes third because it holds texts nobody could read.
- While a staff screen is open, the phone asks for changes every 30 s, also behind another tab, and whatever it
  believes about the signal (it doesn't check for signal while hidden). In the public demo a hidden tab stops
  after 15 minutes, so the free server and database can sleep.
- A request that arrives meanwhile is announced on every staff screen: a band with its need and barangay, the
  number of untaken requests on the browser's tab, and a sound if the person turned it on. Browsers keep a page
  silent until it is touched, also after a reload; the list says so while that is the case.
- **With the app closed: a notification** (Web Push), if the person turned it on for that phone. The browser makes an
  address at its maker's push service (Google, Mozilla, Apple, Microsoft); the server sends to it and
  `apps/web/public/push-sw.js` shows it. It costs nothing and needs no account there.
  - **Who:** whoever may see the request (admins; responders of that barangay; everyone if the barangay is
    unknown), except the person who logged it. It belongs to the sign-in: signing out ends it.
  - **What it says:** need, barangay, number of people, reference. Never a name, phone number, landmark or note,
    because it shows on a locked screen. What is sent is encrypted for that phone.
  - **When:** the first request at once, after it is saved and answered; what arrives in the next 10 seconds goes
    together as one ("3 new requests. Most urgent: Rescue"). A request that somebody took meanwhile is left out.
  - **Never silently off:** turning it on sends a first notification, and it counts as on only if the push service took
    it. A phone whose sign-in ran out gets one last message that says so.
  - **In the public demo** each one starts with "Demo" and they stop an hour after the app was last opened: visitors see
    each other's made-up requests.
  - **Addresses:** only the four push services are ever called, whatever the phone says (`push/services.ts`).

### Duplicate submissions — three layers

| Cause                                                      | Defense                                                                                                                                         |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Server saved it but the response was lost → client retries | Client UUID is the PK → `INSERT … ON CONFLICT (id) DO NOTHING`, return existing row                                                             |
| Double-tap / panic resend                                  | Disable button after tap; if this device has an open request of the same type, warn (with a link to it) before sending another                  |
| Same emergency via app + SMS, or two family members        | Flag `possible_duplicate_of` (same resident/phone, or same type within ~100 m and 30 min). **Never auto-merge** — responder merges in one click |

### Conflicts — designed away

- **Help request status is a forward-only state machine:** `new → acknowledged → en_route → resolved`.
  Colliding offline updates → furthest-along wins regardless of arrival order. Every update is also stored as an
  event. A closed request can't be reopened: log a new one.
- Resident cancels while responder is en route → keep `en_route`, record a `cancel_requested` event (the
  responder sees it), tell the resident to call instead.
- **Check-ins** are append-only; latest wins for display.
- **Facility headcount:** last-write-wins guarded by `version`; stale edit rejected with
  "Updated to 140 by Maria at 3:02 — re-enter?"
- **Clock skew:** store `client_created_at` + `received_at`; `client_created_at` is never later than the server's
  clock; waiting times and dashboards use `received_at`. Every answer with `serverTime` tells the app how far off its
  own clock is: how long a request has waited and how old an alert is are counted by the server's clock (`lib/clock.ts`).

### Payload budget

Help request ≈ 300 bytes JSON; typical outbox flush < 2 KB; gzip on. Photos: made small on the phone
(longest side 1,024 px, JPEG, about 100 KB; drawing it again also drops the file's hidden details such as
where it was taken), kept in IndexedDB (`photos`) and sent with `PUT` only _after_ the request has arrived:
the request is what matters. A photo waits for signal with the outbox's backoff; the server refuses more
than 200 KB. Shown as `data:` images, which the CSP already allows.

### Caching layers

Service worker (Workbox via `vite-plugin-pwa`) precaches the app shell · IndexedDB (Dexie) for data + outbox ·
`navigator.storage.persist()`.

### Traffic spikes

- App shell and `/bootstrap` served from the CDN.
- Writes are tiny; one small Postgres with connection pooling handles a city's typhoon load.
- SMS sending through a queue that lives in the `sms_messages` table (status `queued` → `sending` → `sent`/`failed`,
  with `attempts`/`next_attempt_at`) and one in-process worker — no Redis, no extra library. The worker
  claims 20 rows at a time with `FOR UPDATE SKIP LOCKED` and a 2-minute lease (a crashed send is retried);
  temporary failures back off 30 s → 1 → 2 → 4 min, 5 attempts; a refused number (4xx) fails at once.
  It polls every 2 s only while there may be work: for a minute after the last request (every text is
  queued by one; `/health` doesn't count), while texts wait or retry, and when woken after the nightly demo
  rebuild. An idle API makes no database queries, so a managed database can scale to zero.
- A dropped database connection (a managed database sleeping or restarting) is logged and replaced on the
  next query; it never stops the API.
- Jittered client retries; rate-limit by device/phone, not IP. A phone makes up its own id, so only an id the
  server has checked gets its own limit. Phones it has never seen share a wide one per address.
- New help requests: 10 in ten minutes per phone, and 60 a minute from new phones at one address. A request
  over a limit is never refused: the server leaves it unanswered, and the phone keeps it and sends it again.
- `/bootstrap` keeps the serialized response and its ETag in memory; a phone that already has the data gets
  `304 Not Modified` with no database query and no hashing. Browsers revalidate after 60 s and may show a
  stale copy for 10 minutes while they fetch (`stale-while-revalidate`).
- **Load test** (`loadtest/`: k6 script + a plain-Node runner, same scenario): 5,000 phones reconnecting
  within 60 s, each fetching reference data, 70 % sending I'm Safe, 10 % a help request, then pulling
  updates. On the development laptop (API + PGlite in one process) it passes with p95 under 20 ms and no
  errors; the clean limit there is ~110 phones/s. Run it on staging before the pilot (docs/DEPLOYMENT.md).

### Security headers

The web build writes `_headers` (Cloudflare Pages / Netlify) and `vite preview` sends the same:
a strict **Content-Security-Policy** with no `'unsafe-inline'` (`script-src 'self'`, `style-src 'self'`,
`connect-src 'self'` + the API host, `img-src` + the map tile host, `frame-ancestors 'none'`), `nosniff`,
`Referrer-Policy`, `Permissions-Policy` (location only), `X-Frame-Options: DENY`, HSTS. The hosts come from
the same `VITE_*` variables the app uses. Why it matters: the staff session token is kept in IndexedDB so
responders work offline, and a strict CSP is what stops an injected script from reading it. Consequences
in code: the map's CSS is a normal stylesheet and its markers are built with the DOM (no inline styles).

---

## 8. Stack

| Layer        | Choice                                                              | Why                                                                          |
| ------------ | ------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Frontend     | React + Vite + TypeScript + `vite-plugin-pwa` (Workbox) + Tailwind  | Mature PWA tooling; shell downloads once on good signal                      |
| Routing      | React Router                                                        | Familiar, standard                                                           |
| Icons        | lucide-react (line icons, tree-shaken)                              | Formal look; ~0.5 KB per icon used                                           |
| i18n         | i18next + react-i18next                                             | Plurals/interpolation ("5 tao")                                              |
| Offline data | Dexie (IndexedDB)                                                   | Simplest IndexedDB API                                                       |
| Maps         | Leaflet + OpenStreetMap tiles (dashboard only, online, lazy-loaded) | Light; tiles never cached (OSM policy). Set `VITE_MAP_TILE_URL` for wide use |
| Backend      | Node + Express + TypeScript + Zod                                   | Zod schemas shared with frontend + SMS parser                                |
| DB           | PostgreSQL + Drizzle ORM; PGlite (Postgres in WASM) for dev/tests   | Close to SQL; no Docker/cloud account needed to develop                      |
| Jobs         | `sms_messages` table as the queue + in-process worker               | Queue inside Postgres, nothing extra to run                                  |
| Repo         | npm workspaces: `apps/web`, `apps/api`, `packages/shared`           | One install, shared types                                                    |
| Hosting      | Cloudflare Pages (web), Neon (Postgres), Render/Railway/Fly (API)   | Free for dev; always-on API before pilot. Steps: docs/DEPLOYMENT.md          |
| SMS          | Android gateway phone (inbound + replies) + Semaphore (bulk alerts) | See §2                                                                       |

### References

- Semaphore API docs: https://api.semaphore.co/docs
- SMS Gateway for Android (capcom6): https://dev.to/capcom6/sms-gateway-for-android-a-simple-and-private-sms-gateway-for-your-projects-1c0m
- Incoming SMS → webhook forwarder: https://github.com/bogkonstantin/android_income_sms_gateway_webhook

---

## 9. Visual style

One look for every screen, resident and staff: the "Covered court", recorded with its colors, type and components in
`apps/web/DESIGN.md`. A barangay's covered court is where people go in a flood, so the app is one: flat painted zones
with white lines that fill the screen. The rules that decide arguments:

- **Red only for Request help and 911.** Never in charts, never for ordinary errors.
- **Green is safe and the way forward; yellow needs attention** (a wind signal, a new request, a full center).
- **One question on the screen at a time** when someone asks for help. Only two answers are required: the need and the
  barangay.
- **Never a red cross**: it is a protected emblem (Geneva Conventions; RA 10072 in the Philippines).
- **Lucide line icons, never emoji** (emoji look playful and differ between Android versions).
- **18 px base, touch targets of 44 px or more, pinch-zoom allowed**, no bouncy animations, and the page
  never reloads by itself.
- **911 on every screen**: raised in the middle of the bottom menu on phones and tablets, a button in the header on
  laptops (1,024 px and wider).
- **Every screen fills the screen, in the same order everywhere.** Zones are stacked on a phone and stand side by side
  from 1,024 px.
- **Color is never the only sign**: a status always has its label, a chart mark its count.

---

## 10. Public demo

A copy of the system anyone can try from a portfolio link, with no account and no risk to real data.
Turned on with `DEMO_MODE=true`; a real LGU deployment never sets it.

- **Fictional data only.** The organization is always `demo` ("Demo Municipality", five barangays). The
  server refuses to start in demo mode with a real SMS provider or another organization slug, and the
  reset refuses a database that holds any other organization.
- **Believable, and made by the real code.** After the seed, the demo creates a few hours of a typhoon:
  residents with households who checked in, help requests in every status (one a possible duplicate),
  responders acknowledging and resolving, texts (including one nobody can read) and an alert in English and
  Tagalog. All of it goes through the real endpoints (sync push, staff status changes, `/sms/simulate`,
  `/broadcasts`) on a private copy of the API bound to a random local port. Afterwards the server receive
  times are set to the times the phones recorded, and the incident starts 7 hours earlier, so the dashboard
  shows real waits instead of everything arriving in the same second.
- **Resets daily at 3:00 AM Manila** (19:00 UTC), checked when the server starts and by a timer set for
  the next 3:00 AM (a failed rebuild retries in 10 minutes). The
  reset empties every table in one transaction (lifting the audit log's TRUNCATE guard only inside it) and
  rebuilds everything. While it runs (a few seconds) the API answers `503 resetting`, which phones treat as
  "server unreachable" and retry. A rebuild that fails half-way is marked as not done, so the retry
  builds it again. A phone the server forgot registers itself again the first time a check-in is refused.
  Visitors share the admin account, so the audit log never shows IP addresses in the demo, and the
  one-click sign-in has its own rate limit (a class on one Wi-Fi network shares an address).
- **One-click staff sign-in.** `POST /auth/demo` gives a session as the demo admin or responder; the staff
  sign-in page shows "Try as admin" and "Try as responder" next to the normal form, which still works.
  Creating or changing staff accounts and changing the organization's details answer `403 demo_locked`,
  so one visitor can't lock out the others.
- **Texts are simulated.** The "Try a text" box runs the real parser and command handlers and shows the
  reply; the console SMS provider keeps every text on the server.
- **Clearly labelled.** `/bootstrap` carries `demo: true`, and every screen shows a dark strip: "Demo ·
  Fictional data for trying the app. It resets every day. In a real emergency, call 911."
- **Portfolio page at `/` (demo build only).** Built with `VITE_SHOWCASE=true` (a Cloudflare Pages
  variable), `/` is a one-page explanation for people judging the project, in the app's own look:
  the fictional municipality on a green court with one help request drawn across it along the storm's track, five
  timed points from "saved on the phone" to "resolved", each showing that moment's screen; then the three
  connectivity "signals" (installable app, offline outbox, SMS), the responders' board with live numbers
  from the demo, and the test results. Residents' Home moves to `/home` (also the installed app's start
  page), and every link inside the app follows (`lib/showcase.ts`). The page's code, text (i18n namespace
  `showcase`, English and Tagalog) and styles are a separate `showcase-` download, never precached; any other
  build leaves them out entirely. No red on the page: the app's red stays in the app.
- **Hosting:** free plans (Cloudflare Pages, Render, Neon); see [DEPLOYMENT.md → Public demo](DEPLOYMENT.md#public-demo-portfolio-free-plans).
  The free API sleeps when idle and takes about a minute to wake: the staff sign-in says so, and phones that
  are online but can't reach the server retry after 10 s, doubling up to 2 minutes.
