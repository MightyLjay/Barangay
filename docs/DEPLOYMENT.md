# Deployment and pilot checklist

How to put Project Barangay online for a pilot, check it, and what must be done before real
residents use it. Development setup is in the [README](../README.md); the design is in
[DESIGN.md](DESIGN.md).

## What runs where

| Part     | What it is                                                                  | Suggested host                                 |
| -------- | --------------------------------------------------------------------------- | ---------------------------------------------- |
| Web app  | Static files (`apps/web/dist`): the PWA for residents and staff             | Cloudflare Pages (free; CDN close to PH users) |
| API      | One long-running Node 22+ process (`apps/api/dist/server.mjs`)              | Any host that keeps a Node process running     |
| Database | PostgreSQL                                                                  | Neon (managed Postgres, Singapore region)      |
| SMS      | Replies: an Android phone with _SMS Gateway for Android_. Alerts: Semaphore | The LGU's phone + a Semaphore account          |

Put the API and the database in the **same region, as close to the Philippines as possible**
(Singapore is the usual choice). Every request from a phone crosses that distance.

**The API must not sleep.** It sends queued texts in the background and must answer the gateway
phone's webhook at any time. Free plans that stop the server after some idle minutes are not
suitable; serverless functions aren't either (the send queue and the `/bootstrap` cache live in
the process). One small always-on instance is enough for a municipality (see the load test below).

## Public demo (portfolio, free plans)

A live copy anyone can try: a **fictional** municipality a few hours into a typhoon, one-click
staff sign-in, and texts that never leave the server. It rebuilds itself every day at 3:00 AM
(Philippine time). How it works: DESIGN §10. **Never** point it at a real LGU's database; it
refuses to start if the database holds any other organization.

You need accounts on GitHub, Neon, Render and Cloudflare (create them yourself). Their free plans
cover this demo.

1. **GitHub.** Push the repository (public, so visitors can read the code and CI runs free).
2. **Neon.** New project, region _Asia Pacific (Singapore)_. Copy the **direct** connection
   string. It goes only into Render in the next step, never into a file in the repository.
   Optional: change `sslmode=require` to `sslmode=verify-full` in it. The driver already checks the
   certificate fully, so this changes nothing except removing a startup warning from the log.
3. **Render** (the API). _New → Blueprint_, pick the repository: Render reads `render.yaml` and
   asks for two values:
   - `DATABASE_URL`: the Neon string.
   - `CORS_ORIGINS`: the web app's address. You get it in step 4; put
     `https://example.pages.dev` for now and correct it after step 4 (Render restarts the API).

   When it is live, `https://<name>.onrender.com/api/v1/health` answers `{"ok":true,…}`. The
   first start builds the demo data (a few seconds).

4. **Cloudflare Pages** (the web app). _Workers & Pages → Create application_ opens the **Workers**
   setup (it has a "Deploy command: `npx wrangler deploy`" field): don't use it. Follow the small
   _"Looking to deploy Pages? Get started"_ link at the bottom instead, then _Import an existing Git
   repository_:
   - Framework preset **None**, build command `npm run build -w @barangay/web`, output directory
     `apps/web/dist`, root directory empty.
   - Variables: `NODE_VERSION` = `24`, `VITE_API_URL` = `https://<name>.onrender.com`,
     `VITE_SHOWCASE` = `true` (the portfolio page at `/`, residents' Home at `/home`; DESIGN §10).
     Variables apply at build time: after adding one, _Deployments → Retry deployment_.
   - After the first deploy, copy the `https://<project>.pages.dev` address into Render's
     `CORS_ORIGINS` (step 3).
5. **Check** in a private window: the dark "Demo" strip shows; Request help gets a reference
   number; _Staff sign-in → Try as admin_ opens the dashboard; Settings → Text messages →
   _Try a text_ answers `EVAC Poblacion`.

**Free-plan behaviour.** Render's free API sleeps after about 15 minutes without visitors and takes
up to a minute to wake. Meanwhile a first visitor sees a built-in copy of the demo's data, labelled as
a copy, and the one-click staff sign-in waits for the server. The copy goes into builds that talk to the
public demo's API (`PUBLIC_DEMO_API` in `apps/web/demo-build.ts`; change it with the service's name) or
have the portfolio page, never into a real deployment. Before showing the demo to someone, open it a
few minutes early.

Optional, off by default: `DEMO_KEEP_AWAKE=true` makes a demo that a visitor has woken call
`/api/v1/health` at its own public address every 10 minutes from 7 AM to 11 PM Manila time
(`apps/api/src/demo/keep-awake.ts`). Never at night, because all free services in a Render workspace
share 750 hours a month and stop when they are used up; 16 hours a day is at most 496. Render's docs
don't say whether a service's own visits count as traffic, so read its rules for free services and
try it before relying on it. An uptime monitor on the same address is how a real deployment is
watched (section 8).

Neon's free database sleeps after 5 idle minutes and wakes in about a second. Its free plan has a
monthly compute allowance (100 CU-hours at the time of writing; the smallest size uses 0.25 an
hour, so about 400 awake hours, fewer than the 730 hours in a month). If the database never
slept, the allowance would run out mid-month and the demo would stop until the next one. So the
API leaves the database alone when nobody is using it: `/health` doesn't touch it, the SMS queue
only checks for texts for a minute after the last real request (or while texts are waiting), and
the nightly rebuild is a single timer for 3:00 AM. Point the uptime monitor at `/api/v1/health`
and nothing else. Neon's dashboard shows how much of the allowance is used.

When Neon sleeps it closes the API's open connections; the log then shows
`Database connection lost (a new one opens on the next query)`. That is expected, not an error.

**Try the demo mode locally:** `npm run demo` (API on :3200 with a throwaway in-memory database,
web on :5174). It runs next to `npm run dev` without touching its data.

## 1. Database (Neon)

1. Create a Neon project in the Singapore region.
2. Copy the **direct** connection string (`postgresql://…?sslmode=require`). The API is one
   long-running process with its own pool of at most 10 connections, so it doesn't need Neon's
   pooled endpoint.
3. Keep the string secret: it goes only into the API host's settings and, once, into your own
   terminal for step 2. Never into a file in the repository.

The API applies database migrations itself every time it starts (`apps/api/drizzle/`), so there is
no separate migration step.

## 2. Create the organization and its first admin (once)

The API refuses to start until its organization exists. Run this **from your own computer**, in
PowerShell at the repo root, with the database string set for this terminal only:

```powershell
$env:DATABASE_URL = "<the Neon connection string>"
```

```powershell
npm run db:setup -w @barangay/api -- --slug san-isidro --name "Municipality of San Isidro MDRRMO" --admin-name "Juan dela Cruz" --admin-email mdrrmo@sanisidro.gov.ph
```

```powershell
Remove-Item Env:DATABASE_URL
```

- `--slug`: short name, lowercase letters, digits and dashes (not `demo`: that is the public demo). It never changes; the API's
  `DEFAULT_ORG_SLUG` must be the same.
- `--type ngo` for an NGO (default `lgu`).
- It prints a generated password **once**. Store it in a password manager. The admin can add
  more staff in the app (Settings → Staff accounts).
- It refuses to run twice for the same slug or email, so it can't overwrite anything.

Everything else (barangays, evacuation centers, hotlines, staff, the current incident, the SMS
number, the Data Protection Officer contact) is entered by the admin in **Settings** after signing in.

## 3. API

**Build command** (from the repo root): `npm ci && npm run build -w @barangay/api`
**Start command:** `npm run start -w @barangay/api` (it must run inside `apps/api`, where the
migrations are; the npm script does that)
**Health check:** `GET /api/v1/health` → `{"ok":true,…}`
**Node version:** 22.22 or newer (developed on 24)

Settings (environment variables). `apps/api/.env.example` describes each one.

| Variable                                                       | Value                                                                                         |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                     | `production` (the API then refuses to start without `DATABASE_URL`)                           |
| `PORT`                                                         | Usually set by the host                                                                       |
| `DATABASE_URL`                                                 | The Neon connection string                                                                    |
| `DEFAULT_ORG_SLUG`                                             | The slug from step 2                                                                          |
| `CORS_ORIGINS`                                                 | The web app's address, e.g. `https://barangay.sanisidro.gov.ph` (a `/` at the end is ignored) |
| `TRUST_PROXY`                                                  | How many proxies are in front of the API (default `1`; see "Proxies" below)                   |
| `SESSION_TTL_DAYS`                                             | How long staff stay signed in (default 14)                                                    |
| `SMS_PROVIDER`                                                 | `android-gateway` once the phone is set up (section 6); `console` until then                  |
| `SMS_BULK_PROVIDER`                                            | `semaphore` once verified (section 6); `console` until then                                   |
| `SMS_WEBHOOK_SIGNING_KEY` (or `SMS_WEBHOOK_TOKEN`)             | Required with a real SMS provider                                                             |
| `SMS_GATEWAY_LOGIN`, `SMS_GATEWAY_PASSWORD`, `SMS_GATEWAY_URL` | From the gateway app                                                                          |
| `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME`                   | From Semaphore (the sender name must be registered with them)                                 |
| `SMS_REPLY_LIMIT_PER_HOUR`                                     | Most automatic replies to one number in an hour (default 10), so a loop can't use up the load |
| `SMS_COST_PER_SEGMENT`                                         | Your price per text segment, for the cost shown before an alert is sent                       |

Do **not** set the `SEED_*` variables in production; they are for demo data only.

**Proxies.** The API trusts `TRUST_PROXY` proxies in front of it (default 1) to learn each phone's
IP address for rate limiting. One is right for the usual host with one load balancer. If you add
another layer (for example Cloudflare's proxy in front of the API host), set `TRUST_PROXY=2`:
otherwise every phone appears to come from that proxy's addresses and they all share one rate
limit. The sign of a wrong value: many people get "Too many attempts" at the same moment. Never set
it higher than the real number of proxies, or a phone could fake its address to dodge the limits.

**Render needs `TRUST_PROXY=3`** (Cloudflare, Render's edge, Render's internal network), which
`render.yaml` sets for the demo. To check any host: send a wrong sign-in twice, the second time with
a made-up `X-Forwarded-For` header. The `pk` value in the `RateLimit-Policy` response header (a short
hash of the address the API counted) must be the same both times, and different from another network.

## 4. Web app (Cloudflare Pages)

1. Create a Pages project from the Git repository.
2. **Build command:** `npm run build -w @barangay/web` (Pages runs `npm ci` itself first).
   **Output directory:** `apps/web/dist`.
3. Environment variables (used **at build time**: change one, then build again):
   - `NODE_VERSION` = `24` (or `22`)
   - `VITE_API_URL` = the API's address without a path, e.g. `https://api.barangay.sanisidro.gov.ph`
     (a `/` at the end is ignored)
   - `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION` (optional) for a map tile provider other than
     OpenStreetMap's public servers (fine for a few admins, not for wide use).
4. Add the LGU's own domain. HTTPS is required: without it there is no offline mode (service
   worker) and no location sharing.

The build writes `dist/_headers`, which Pages applies to every response: a strict
Content-Security-Policy whose `connect-src` and `img-src` come from `VITE_API_URL` and the map
tile address, plus `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options` and HSTS.
There is no `404.html` at the top, so Pages answers unknown paths with `index.html`, which is what a
single-page app needs. There is one in `/assets/`: a script that is not there yet, in the seconds after a
release, must be answered with "not found", or phones keep the wrong file. For the same reason no rule
caches `/assets/` for long (`apps/web/hosting.ts`). To check a deployment:

```sh
curl -sI https://<your-address>/assets/nothing-here.js   # 404, Cache-Control: no-store
```

(On Netlify instead, also add a `_redirects` file: `/assets/* /assets/404.html 404`, then
`/* /index.html 200`.)

To try the same headers locally before deploying: `npm run build`, then
`npm run preview -w @barangay/web` → http://localhost:4173. Give the preview the same
`VITE_API_URL` as the build: it computes its headers when it starts, so without it the policy
blocks calls to the API.

**Web app and API on different hosts.** Browsers then ask the API for permission (an `OPTIONS`
request) before calls that carry the app's headers. The API lets them remember the answer for two
hours, but requests whose address changes each time (`/sync/pull?since=…`) still pay one extra
round trip, which is slow on 2G. For a real deployment, consider serving the API under the web
app's own domain (for example `https://barangay.example.gov.ph/api` routed to the API host); that
removes these checks entirely. Mind `TRUST_PROXY` if that adds a proxy.

## 5. Check the deployment

- [ ] `https://<api>/api/v1/health` answers `{"ok":true,…}`.
- [ ] The web app opens; after a few seconds it says "Saved on this phone. The app now works without internet.".
- [ ] Phone in airplane mode → reload: the app still opens; I'm Safe and Request Help are saved
      and sent when the signal returns.
- [ ] Admin signs in at `/staff`, fills in Settings (organization, SMS number, Data Protection
      Officer contact, barangays, centers, hotlines, staff accounts, incident).
- [ ] Browser console shows no "Content-Security-Policy" errors on the dashboard map, alerts and
      settings screens.
- [ ] A resident registered on one phone appears in the dashboard counts; a help request appears
      for a responder assigned to that barangay and not for others.

## 6. SMS

**Replies and SAFE/HELP by text: the gateway phone**

1. A spare Android phone and a prepaid SIM with an unlimited-text promo. Install _SMS Gateway
   for Android_ (cloud mode is simplest; local mode needs the API to reach the phone).
2. In the app, register webhooks for `sms:received` and `sms:failed` to
   `https://<api>/api/v1/webhooks/sms/inbound`. Copy its signing key into
   `SMS_WEBHOOK_SIGNING_KEY` (preferred over `?token=`, which can end up in proxy logs).
3. Set `SMS_PROVIDER=android-gateway` with the gateway login and password.
4. Keep the phone charging, on Wi-Fi and mobile data, with battery optimisation off for the app.
5. Put its number in Settings → Organization so residents see it.
6. Test from a staff phone: text `SAFE`, then `HELP`, then `REG <name> <barangay>`, then `STOP`,
   then something the system can't read. Each gets a reply and is listed in Settings → Text
   messages; the HELP becomes a help request; the unreadable one waits in "Texts to read".

**Alerts to many numbers: Semaphore**

The Semaphore integration follows their public documentation but has **not been tried with a
real account**. Before any alert reaches residents:

1. Create the account, register the sender name, buy a small amount of credit.
2. Set `SMS_BULK_PROVIDER=semaphore`, `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME`,
   `SMS_COST_PER_SEGMENT`.
3. Register two or three **staff** numbers for alerts (texting `REG`), send an alert to their
   barangay only, and check that each phone receives it once, that the shown cost matches the
   Semaphore dashboard, and that the alert's "sent" count is right.

## 7. Load test (on staging, never on production)

The test copies the hard case: a typhoon passes, signal returns, and thousands of phones reconnect
in the same minute. Each fake phone downloads the reference data (most already have a copy and get
`304 Not Modified`), 70 % send "I'm Safe", 10 % a help request, then they ask for updates.

It creates fake residents and help requests, so run it **only against a staging copy**: a
separate Neon branch or database with its own API instance, deleted afterwards. Set
`LIMIT_PER_ADDRESS=false` on that instance: one computer plays every phone, and new phones at one
address otherwise share a limit. Never set it in production.

With k6 (install it from k6.io; it can push far more traffic than a laptop running Node):

```powershell
k6 run -e API=https://<staging-api>/api/v1 -e PHONES=5000 -e DURATION=60 loadtest/reconnect-storm.js
```

Or without installing anything (a quick check, limited by the laptop):

```powershell
$env:API = "https://<staging-api>/api/v1"; $env:PHONES = "5000"; $env:DURATION = "60"; node loadtest/run.mjs
```

It passes when fewer than 1 % of requests fail and p95 times stay under 500 ms (reference data),
2 s (sending) and 1 s (updates).

**Results on the development laptop** (API and PGlite in one Node process, the weakest setup):

| Load                          | Requests       | p95: data / send / updates   | Result                              |
| ----------------------------- | -------------- | ---------------------------- | ----------------------------------- |
| 5,000 phones in 60 s (target) | 9,480 (158/s)  | 12 / 18 / 11 ms              | Pass                                |
| 7,000 phones in 60 s          | 13,315 (222/s) | 501 / 412 / 412 ms           | Just over the 500 ms bar, no errors |
| 5,000 phones in 15 s          | overloaded     | seconds; connections refused | Fail                                |

So the clean limit there is about **110 phones per second**, 30 % above the target. 79 % of the
reference-data requests were answered with `304` from memory, without touching the database.
In production, Postgres runs on its own server and the CDN can answer `/bootstrap`, so the limit
should be higher. Measure it on staging before the pilot.

## 8. Backups and monitoring

- Notifications for responders need no setup: the server makes its key pair on the first start and keeps it in the
  database (`push_keys`), so it is part of every backup. If that row is lost, everyone has to turn notifications on again.
- Check how far back the Neon plan can restore, and take a weekly `pg_dump` as well during the
  pilot. Try one restore into a scratch database, so you know it works.
- An uptime monitor that calls `/api/v1/health` every few minutes and alerts the developer and the
  MDRRMO duty officer. `/health` answers without touching the database, so it never keeps a
  sleeping database awake.
- Watch the gateway phone: if it is off, texted SAFE/HELP never arrive. Settings → Text messages
  lists every text received, newest first; during an incident, a long silence means: check the phone.

## 9. Pilot checklist

**Privacy (Data Privacy Act)**

- [ ] The LGU's Data Protection Officer reviews the privacy notice (`apps/web/src/i18n/en.json`
      and `tl.json` → `privacy.*`). If the meaning changes, bump `PRIVACY_NOTICE_VERSION` in
      `packages/shared/src/constants.ts`: people who agreed to the old text are asked again.
- [ ] The DPO's contact is entered in Settings → Organization (it appears in the notice).
- [ ] Agreements with the companies that process the data for the LGU: API host, Neon, Semaphore
      (and the gateway service in cloud mode). Many offer a standard data processing agreement.
- [ ] The DPO decides how long data is kept after an incident closes (texts, help requests,
      household lists). The automatic deletion job is not built yet; until it is, delete by hand.
- [ ] The DPO confirms whether the system must be registered with the National Privacy Commission.
- [ ] The DPO reviews the SMS-only path: texting SAFE from an unknown number creates a minimal
      record without a consent record (life-and-health basis); `REG` records consent.

**Language**

- [ ] A native speaker reviews the Tagalog text (`tl.json`, `staff.tl.json`) and the SMS replies
      in `apps/api/src/sms/replies.ts`; the MDRRMO checks the "While you wait" safety tips.
- [ ] Bisaya replies, if the pilot area needs them (keywords are already understood).

**Phones and people**

- [ ] Install and offline check on real phones: a low-end Android (Chrome), an iPhone (Safari),
      on mobile data, not only Wi-Fi.
- [ ] Brief the responders: sign in once with signal; updates made offline are sent later;
      "Sign out" on a shared phone.
- [ ] Brief the barangay officials on what residents should text and to which number.
- [ ] Replace the placeholder app name and logo if the LGU wants its own.

**Data**

- [ ] The production database starts empty apart from step 2. Never copy the development
      database (`apps/api/.data/pglite`): it holds test residents and requests.
- [ ] One test alert to staff numbers only, before the first real one.
