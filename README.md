# Project Barangay

**A disaster-response app for Philippine barangays that keeps working when the signal doesn't.**

During a typhoon, residents mark themselves safe, ask for help and find open evacuation centers from a
web app that works offline, or by plain text message from any phone. Barangay responders and the
municipal disaster office see every request on one dashboard, update its status, and send alerts back
by app and SMS. English and Tagalog.

> **Live demo: [barangay.pages.dev](https://barangay.pages.dev)**. Open
> **[Staff sign-in → Try as admin](https://barangay.pages.dev/staff/login)** to see the staff side
> with one click. The data is fictional and rebuilt every day. It runs on free plans (Cloudflare Pages,
> Render, Neon), so after a quiet spell the API needs up to a minute to wake up. Meanwhile the app shows a
> built-in copy of the demo, labelled as one, and sends what you do as soon as the server answers.
> How it is hosted: [docs/DEPLOYMENT.md → Public demo](docs/DEPLOYMENT.md#public-demo-portfolio-free-plans).

<p>
  <img src="docs/screenshots/home-phone.png" width="250" alt="Resident home on a phone: a red half that says Request help, a green half that says I'm safe, and Signal No. 2 in the yellow circle between them">
  <img src="docs/screenshots/help-status-phone.png" width="250" alt="A help request's progress on a phone, step by step: saved, sent with its reference number, waiting to be seen">
  <img src="docs/screenshots/offline-phone.png" width="250" alt="No connection: the help request is saved on the phone, not sent yet, and will be sent automatically when there is signal">
</p>

![Staff dashboard: a green side menu, a scoreboard with four counts, requests by status and need, and a map](docs/screenshots/staff-dashboard.png)

<details>
<summary>More screens</summary>

| Residents on a laptop                                                                                                                                                                                                                       | Responders' request list                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ![Resident home on a laptop](docs/screenshots/home-laptop.png)                                                                                                                                                                              | ![Help requests list for responders](docs/screenshots/staff-requests.png)           |
| **One request that came in by SMS, with its text thread**                                                                                                                                                                                   | **A text handled by the real SMS parser, with its reply**                           |
| ![A help request received by SMS](docs/screenshots/staff-request.png)                                                                                                                                                                       | ![The Try a text box and the reply it produced](docs/screenshots/sms-simulator.png) |
| **Evacuation centers: space and relief supply levels**                                                                                                                                                                                      | **The printable situation report**                                                  |
| ![Evacuation centers on a laptop](docs/screenshots/centers-laptop.png)                                                                                                                                                                      | ![Situation report](docs/screenshots/staff-report.png)                              |
| **Asking for help, one question at a time**                                                                                                                                                                                                 | **The demo's front page: one request, drawn across the map**                        |
| <img src="docs/screenshots/help-need-phone.png" width="190" alt="What do you need? Five large rows that fill the phone"> <img src="docs/screenshots/help-where-phone.png" width="190" alt="Where are you? Location, barangay and landmark"> | ![The demo's front page](docs/screenshots/portfolio-laptop.png)                     |

</details>

## Who uses it

| Role          | What they do                                                                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Resident**  | No account. Marks the household safe, requests help (rescue, medical, food or water, shelter) with an optional photo, follows the request, finds centers and hotlines.                                                                     |
| **Responder** | Barangay staff. Sees open requests for their barangays, the most urgent first, and hears about new ones on any screen. Acknowledges them, marks "on the way" and resolved, logs requests taken by phone, texts people back from a request. |
| **Admin**     | Municipal disaster office. Dashboard and map, a printable situation report, evacuation centers with their space and relief supply levels, PAGASA's wind signal, alerts by app and SMS, staff accounts, text inbox, audit log.              |

## How it works

### It works with no signal

Disasters cut the signal exactly when people need help, so the app is built for that case first.

- The first visit saves the app on the phone (service worker). After that it opens with no internet
  and shows the centers, hotlines and alerts it last downloaded.
- A help request is saved on the phone first and labelled honestly: _"Saved on this phone — not
  sent yet"_. An outbox sends it when the signal returns, with no action from the person.
- Every record a phone creates has an ID made on the phone, so a retry after a lost response never
  creates a second request. A request's status only moves forward, so updates that arrive late or out
  of order can't undo each other.
- After a storm, thousands of phones reconnect at once. They retry with growing, randomized delays,
  and the server answers unchanged data with `304 Not Modified` from memory.
- If a request still can't be sent, the app offers **"Send by SMS instead"** with the text already
  written. (The demo has no number to text, so it shows the text, labelled as a preview.)
- In the public demo, **Try with no signal** at the top of the app switches the signal off for the tab:
  every request then fails before it leaves the phone, exactly as with no network, so you can watch a
  request wait on the phone and go out when you bring the signal back.

### It works by plain text message

Not everyone has a smartphone or data. Any phone can text the barangay's number:

| Text                                        | What happens                                                         |
| ------------------------------------------- | -------------------------------------------------------------------- |
| `TULONG SAGIP 5 San Isidro tabi ng kapilya` | A rescue request for 5 people, with a reference number in the reply. |
| `LIGTAS 4 Juan Cruz San Isidro`             | Four people marked safe.                                             |
| `EVAC Poblacion`                            | The open evacuation centers and their free space.                    |
| `STATUS`                                    | The progress of this number's latest request.                        |

English, Tagalog and Bisaya keywords work (`HELP`/`TULONG`/`TABANG`, `SAFE`/`LIGTAS`/`LUWAS`, and
`SOS`). A text starting with a help keyword always creates a request, even if the rest can't be read.
Responders see the conversation behind a request (the texts, the replies) and can text the person back
from it, through the same queue and limits as every reply.
Texts nobody can read go to an inbox for a person. Incoming texts arrive through an Android phone with a
local SIM running an SMS gateway app. Bulk alerts go out through Semaphore. Both sit behind one interface.

### It is built for 2G and older phones

- The resident app is about **210 KB of JavaScript, gzipped** (about 245 KB for the whole first visit, with
  styles, font and data). The staff screens, their text and the map are separate files that residents
  never download.
- A help request is about 300 bytes. The lists of centers, hotlines and alerts are downloaded again only
  when something in them changed; otherwise the server answers with an empty `304`.
- A photo with a request is made small on the phone (about 100 KB instead of several MB, with hidden
  details such as where it was taken removed) and goes out only after the request itself has arrived.
- The look comes from the place people go in a flood, the barangay's **covered court**: flat painted zones that fill
  the screen, red for _Request help_, green for _I'm safe_, white lines between them. Asking for help is one large
  question at a time. Red is kept for _Request help_ and _911_ only, and 911 is on every screen.

### Responders hear about it, even with the app closed

- A new request reaches the phones of the responders who cover that barangay as a **notification** (Web Push), usually
  within a second. Each person turns it on with a switch above the request list, and a first notification proves it
  works on that phone. On an iPhone the app must be on the Home Screen first.
- It says only the need, the barangay and how many people, in English or Tagalog: anyone may see a locked screen.
- With a staff page open, a band and a count on the browser's tab announce it too, with a sound if they want one.
- Requests nobody has taken come first in the list, the most urgent need on top.

### It treats personal data carefully

Built with the Philippine Data Privacy Act in mind: a privacy notice and consent before any personal
data, data limited to what a response needs, and responders limited to their own barangays. Sign-ins,
alerts, texts to residents, merges and every change to accounts, centers and settings go into an
append-only audit log that the database itself refuses to change; each step of a help request is kept on
that request's own history, with who did it and when. A strict
Content-Security-Policy allows no inline scripts. Sending is rate-limited per device and SMS replies per
number, not per IP, because Philippine carriers share IPs across many subscribers. Phones the server has
never seen share a wide limit per address, so a script can't flood the list by making up a new phone each
time. A call for help over a limit is never refused: it waits on the phone and is sent again.

## What is real in this repository

Everything goes through the real API and a real PostgreSQL database. Two things on screen are stand-ins, and both
say so: the demo's built-in copy of its own data while the server wakes, and the preview of the text message a
stuck request would become.

- **The demo's data** (requests, check-ins, texts, an alert) is created at startup by sending it
  through the same API endpoints a phone and a responder use. It is rebuilt every day at 3:00 AM
  Manila time. The demo refuses to start on a database that holds a real organization.
- **SMS in the demo is simulated.** The _Try a text_ box hands a text to the real parser and command
  handlers, and shows the reply the server wrote, but nothing leaves the server. Real texts need the
  gateway phone and a Semaphore account ([docs/DEPLOYMENT.md → SMS](docs/DEPLOYMENT.md#6-sms)).
- **Notifications in the demo are real,** but each one starts with "Demo", and they stop an hour after you last opened
  the app.
- **The free plan sleeps.** The demo API wakes in up to a minute after being idle. Meanwhile the
  resident app works from what it saved (on a first visit, from the built-in copy), and the one-click staff
  sign-in waits for the server and says so. A real deployment needs an always-on server; the steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests

| What                                           | How                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **258 API tests** (Vitest)                     | The real Express app against an in-memory PostgreSQL (PGlite): sync, floods, notifications, duplicates, status rules, roles, SMS parsing and replies, photo uploads, the demo reset, a database that drops its connections.                                                                                  |
| **248 web tests** (Vitest)                     | The code that decides whether a request arrives: the outbox (order, retries, a lost answer), connectivity, data saved on the phone. Single screens when the server refuses, is slow or doesn't answer. And that both languages have the same texts.                                                          |
| **73 end-to-end tests, 106 runs** (Playwright) | A real browser against the production build: the full help loop from a resident to a responder and back, roles, SMS, alerts, Tagalog, **going offline** on a phone, a photo from phone to responder, the demo's No signal switch, a first visit while the server is asleep, and the public demo's own build. |
| **Load test**                                  | 5,000 phones reconnecting within 60 seconds: p95 under 20 ms on a laptop, no errors ([results](docs/DEPLOYMENT.md#7-load-test-on-staging-never-on-production)).                                                                                                                                              |
| **CI** (GitHub Actions)                        | A workflow for every push and pull request: formatting, lint (Oxlint), type check, both sets of unit and API tests, build and the end-to-end tests.                                                                                                                                                          |

## Architecture

```mermaid
flowchart LR
  subgraph phone["Resident's phone"]
    pwa["Web app (PWA)<br/>service worker + IndexedDB outbox"]
    sms["Any phone<br/>plain text message"]
  end
  pwa -- "HTTPS /api/v1<br/>push outbox · pull changes" --> api
  sms -- "SMS" --> gateway["Android gateway phone<br/>(local SIM)"] -- "webhook" --> api
  staff["Staff dashboard<br/>(same web app)"] -- "HTTPS" --> api
  api["API<br/>Node · Express · Zod"] --> db[("PostgreSQL")]
  api -- "replies" --> gateway
  api -- "bulk alerts" --> semaphore["Semaphore SMS"]
```

| Layer    | Choice                                                                                      |
| -------- | ------------------------------------------------------------------------------------------- |
| Web app  | React 19, Vite, TypeScript, Tailwind CSS, Workbox (`vite-plugin-pwa`), Dexie, i18next       |
| API      | Node.js, Express 5, Zod, Drizzle ORM                                                        |
| Database | PostgreSQL (Neon in production); PGlite, Postgres in WebAssembly, for development and tests |
| Shared   | One package of constants and Zod schemas used by both the app and the API                   |
| Map      | Leaflet with OpenStreetMap tiles, on the dashboard only                                     |
| Quality  | Vitest, Playwright, Oxlint, Prettier, GitHub Actions                                        |
| Hosting  | Cloudflare Pages (web), Render (API), Neon (database)                                       |

## Run it locally

Needs Node.js **22.22 or newer** (developed on 24) and npm 10+. No database or Docker to install:
development uses PGlite.

```bash
npm install
npm run dev        # API on :3000 and web app on :5173, with a development organization
npm run demo       # or: the public demo with its fictional data (web :5174, API :3200)
```

Open http://localhost:5173 (or :5174 for the demo). The web dev server forwards `/api` to the API.
To try a text without a phone, sign in as an admin and open **Settings → Text messages → Try a text**.

| Command (from the repo root)        | What it does                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                       | API (restarts on change) and web app (hot reload) together                                                              |
| `npm run demo`                      | The public demo on this computer, in memory; `npm run demo -- api preview` serves the production build on :4174 instead |
| `npm test -w @barangay/api`         | API tests                                                                                                               |
| `npm test -w @barangay/web`         | Web app unit tests                                                                                                      |
| `npm run test:e2e`                  | End-to-end tests (uses the Chrome installed on this computer)                                                           |
| `npm run lint`                      | Oxlint                                                                                                                  |
| `npm run typecheck`                 | TypeScript check of every workspace and the end-to-end tests                                                            |
| `npm run build`                     | Production build of the web app (`apps/web/dist`) and API (`apps/api/dist`)                                             |
| `npm run format`                    | Prettier                                                                                                                |
| `npm run screenshots`               | Retake the pictures in this README from the demo (start `npm run demo -- api preview` first)                            |
| `npm run preview -w @barangay/web`  | Serve the production web build on :4173                                                                                 |
| `npm run db:setup -w @barangay/api` | Create a real organization and its first admin (once per new database)                                                  |
| `node loadtest/run.mjs`             | The reconnect load test against the local API                                                                           |

### Trying it offline

The service worker only runs in the production build, not in `npm run dev`.

1. `npm run build`, then start the API (`npm run dev -w @barangay/api`) and
   `npm run preview -w @barangay/web`, and open http://localhost:4173.
2. Wait for _"Saved on this phone. The app now works without internet."_
3. In Chrome DevTools → Network, choose **Offline** and reload. The app still opens. Send a help
   request: it waits on the phone, and goes out by itself when you switch back online.

## Repository

```
apps/web/         React PWA for residents and staff        (@barangay/web)
apps/api/         Express API, SMS handling, demo mode     (@barangay/api)
packages/shared/  Constants and Zod schemas used by both    (@barangay/shared)
e2e/              Playwright end-to-end tests
loadtest/         Reconnect-storm load test (k6 and plain Node)
scripts/          Local demo and README screenshots
docs/             Design, decisions, build log and deployment notes
```

- [docs/DESIGN.md](docs/DESIGN.md): the design (roles, risks, database, API, SMS commands, offline sync, visual style)
- [docs/PROGRESS.md](docs/PROGRESS.md): where the project stands, what is not built, what a pilot needs
- [docs/DECISIONS.md](docs/DECISIONS.md): every decision with its reason
- [docs/BUILD-LOG.md](docs/BUILD-LOG.md): what was built in each step and how it was checked
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): hosting, settings, load test and the pilot checklist

## What's next

Phase 1 covers one municipality through one typhoon; since then it has gained relief supply levels, text
threads, a situation report, the wind signal, photos on help requests and notifications for responders. Planned next:
offline map packs, full relief inventory (counts), a Bisaya interface, phone number verification, and CSV
exports in the format DSWD uses ([roadmap](docs/DESIGN.md#3-roadmap)). Before real residents rely on it,
a barangay must commit to watching the requests: a help button nobody answers is worse than none.
