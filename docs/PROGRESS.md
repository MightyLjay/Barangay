# Progress

Where the project stands, what is still open, and what a real barangay would need first. How it was built is in
[BUILD-LOG.md](BUILD-LOG.md), the reasons behind choices are in [DECISIONS.md](DECISIONS.md), and the full design is
in [DESIGN.md](DESIGN.md).

## Where we are

**Phase 1 is complete and the public demo is live:** the web app at <https://barangay.pages.dev> (Cloudflare Pages),
the API on Render and the database on Neon, all on free plans. Both hosts deploy `main` on every push.

| When              | What                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| 5 to 8 December   | Phase 1, Steps 1–10: offline app, help requests, staff screens, dashboard, SMS, alerts, load test       |
| 8 December        | Laptop layout, end-to-end tests, demo mode, a full code review, a go-live rehearsal, then live          |
| 9 to 10 December  | The "Typhoon Bulletin" look on every screen, supply levels, text threads, situation report, wind signal |
| 10 to 13 December | A photo with a help request; clean-up                                                                   |
| 22 December       | A check before release: fixes for small phones, texts and the sleeping server; more tests               |
| 22 to 23 December | A full audit: every main flow, security, SMS, offline; what was found is in [AUDIT.md](../AUDIT.md)     |
| 25 December       | New requests announced with a band, a tab count and a sound; the most urgent first; a limit on floods   |
| 25 December       | Notifications for responders, also with the app closed                                                  |
| 26 December       | The "Covered court" look on every screen; help is asked one question at a time                          |
| 27 December       | A phone that opens the app in the seconds after a release no longer stays blank                         |
| 27 December       | Asking for help: the button that goes on is always in view; no screen slides sideways                   |
| 28 December       | Words stay on their buttons on every phone width, checked by tests in both languages                    |
| 28 December       | A file missing in the seconds after a release is asked for again: nobody has to reload                  |
| 31 December       | 40 rounds of using the app and fixing what was found: [IMPROVEMENTS.md](../IMPROVEMENTS.md)             |

**Tests:** 258 API tests, 271 web tests, 80 end-to-end tests (114 runs).

## Phase 1 checklist

- [x] **Step 1:** Monorepo, installable web app, English and Tagalog
- [x] **Step 2:** Database, staff accounts and roles, audit log
- [x] **Step 3:** Evacuation centers and relief points, hotlines
- [x] **Step 4:** Residents: consent, household, I'm Safe, telling the family
- [x] **Step 5:** Help requests with the outbox (the hard part)
- [x] **Step 6:** Responders: claim, status updates, also offline
- [x] **Step 7:** Dashboard with map, settings screens
- [x] **Step 8:** Texts in (SAFE, HELP, STATUS, EVAC and more), replies, an inbox for the rest
- [x] **Step 9:** Alerts in the app and by SMS, with a preview of text and cost
- [x] **Step 10:** Load test, privacy notice, deployment guide

## Open questions

Numbers stay the same, because code and documents refer to them. Q1, Q2 and Q5 are settled.

| #   | Question                                                                                      | Until answered                                                                                                           |
| --- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Q3  | Which barangay and municipality runs the pilot?                                               | A fictional municipality                                                                                                 |
| Q4  | Is Cebuano/Bisaya the third language, and who checks it?                                      | Its SMS keywords are read; replies and screens wait for a native speaker                                                 |
| Q6  | Which Android phone and SIM become the SMS gateway?                                           | Texts are simulated with "Try a text"                                                                                    |
| Q7  | What is the app's real name?                                                                  | "Project Barangay"                                                                                                       |
| Q8  | Should "Remove my information" also erase texts and an SMS registration from the same number? | Not yet: families often share one phone, so the Data Protection Officer should decide. Today it erases what the app sent |

## Before a real pilot

The steps and the full checklist are in [DEPLOYMENT.md](DEPLOYMENT.md).

- [ ] **Hosting in the LGU's own accounts**, with a paid API plan that doesn't sleep.
- [ ] **SMS gateway (Q6):** a spare Android phone and a SIM with an unlimited-text promo, running _SMS Gateway for
      Android_, with its webhooks pointed at the API. The code has only been tested with the simulator.
- [ ] **Semaphore:** requests and answers follow its public documentation, not a real account. Try a test key and a
      few staff numbers before an alert goes to residents.
- [ ] **Native-speaker review of the Tagalog:** `tl.json`, `staff.tl.json` and above all the SMS replies in
      `apps/api/src/sms/replies.ts`, which go to residents' phones. The safety tips under "While you wait" should
      also be checked by the MDRRMO.
- [ ] **Data Protection Officer review** of the privacy notice (`privacy.*` in `apps/web/src/i18n`; a change of
      meaning needs a new `PRIVACY_NOTICE_VERSION`) and of the SMS-only path, where texting SAFE from an unknown
      number keeps a name and barangay without a consent record.
- [ ] **Deleting old personal data by itself:** the notice promises it, but there is no job for it yet, so an admin
      does it by hand. How long to keep it is the DPO's decision.
- [ ] **Map tiles:** OpenStreetMap's public servers are fine for a few admins, not for wide use. Set
      `VITE_MAP_TILE_URL` to a provider first.

- [ ] **Try notifications on the responders' own phones.** They were checked with Chrome on Windows and Google's push
      service. Android phones with strict battery saving may hold them back, and an iPhone needs the app on its Home
      Screen. A notification is an extra: someone still has to watch the list.

## Not built

- Notifications for residents, and for alerts: only new help requests are announced, to staff.
- Sharing a responder's location.
- Reopening a closed request, undoing a merge.
- CSV exports, charts per incident, staff changing their own password.
- Alert templates, scheduled alerts, alerts and replies in Bisaya.
- Offline map packs, full relief inventory (counts), phone number verification: [Phase 2](DESIGN.md#3-roadmap).

## Worth knowing

- `npm audit`: 8 moderate findings, all in tools used only while developing and building. Production
  dependencies: 0.
- The residents' JavaScript is about 210 KB gzipped. Dexie and Zod are a good part of it; `zod/mini` is the next
  thing to try if it has to shrink.
