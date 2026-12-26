# Product

<!-- impeccable:product-schema 1 -->

The full product design (roles, schema, API, SMS, offline sync) is `../../docs/DESIGN.md`; progress is
in `../../docs/PROGRESS.md` and decisions in `../../docs/DECISIONS.md`. This file is the short product record for interface work.

## Platform

web

## Users

- **Residents** of Philippine barangays during a typhoon or flood. Often on a low-end Android phone with weak,
  slow (2G) or no signal, a low battery, and under stress; many are elderly. English or Tagalog. They mark
  themselves and their household safe, ask for help (rescue, medical, food or water, shelter), and find open
  evacuation centers and hotlines. No account and no password.
- **Barangay responders and volunteers**, mostly on phones in the field: see the help requests in their
  barangays, claim them, move them forward (acknowledged → on the way → resolved), log requests received by
  radio, phone or in person, and read texts the system could not understand.
- **LGU / NGO administrators** (municipal disaster office), mostly on a laptop in an operations center: the
  dashboard and map, incidents, evacuation centers and relief points, hotlines, staff accounts, alerts to
  residents by app and SMS, and the activity log.
- **Portfolio visitors (recruiters and employers)** evaluating the developer through the public demo: they
  want to understand quickly what was built and why it is hard, and try it with one click.

## Product Purpose

A disaster-response service for barangays and municipalities that keeps working when the internet doesn't.
Residents can always reach their barangay (by app, or by plain text message from any phone), and responders
see every request in one place so nobody is left waiting unseen. Success: every request reaches a human and
its sender can see that it did; residents find an open evacuation center with space.

## Positioning

- **Offline-first:** a request is saved on the phone first and sent automatically when there is signal;
  reference data (centers, hotlines) is on the phone before the storm.
- **SMS fallback:** residents with no data text a normal 09xx number (`HELP`, `SAFE`, `STATUS`, `EVAC`);
  texts the system cannot read still reach a person.
- **Hyper-local and operational:** alerts like "Covered court full, go to San Isidro ES", not a copy of the
  national NDRRMC/telco cell broadcasts.

## Operating Context

- Residents use it in the worst conditions: rain, darkness, power cuts, crowded evacuation centers, one hand.
- Staff work from a laptop in the municipal operations center and from phones in the field.
- The public demo (https://barangay.pages.dev) shows a fictional "Demo Municipality" a few hours into
  a typhoon; its data resets daily at 3:00 AM Manila. "Try as admin" / "Try as responder" sign in with one
  click; "Try a text" runs a text message through the real SMS handling. Every screen carries a dark
  "Demo" strip that says the data is fictional. The free API sleeps when idle and takes about a minute to wake.

## Capabilities and Constraints

- Resident screens: Home, Request help (four questions, and its status page), I'm safe, Evacuation centers, Hotlines, My
  information, About this app, Privacy notice, first-time setup. Staff screens: Requests (list and detail),
  Dashboard (counts, timeline, map), Centers, Alerts, Settings (incident, barangays, hotlines, staff,
  organization, texts, activity log), Texts to read, new request from radio/phone.
- Stack: React 19, Tailwind 4, Vite PWA with a service worker, Dexie (IndexedDB), i18next; API on Express.
- Every UI string lives in `src/i18n/en.json` (source of truth) and `tl.json`; staff screens use
  `staff.en.json` / `staff.tl.json`, loaded only with the staff code.
- Content Security Policy forbids inline styles and inline scripts (`vite.config.ts` writes `dist/_headers`).
- Small payloads for 2G: resident JavaScript is about 210 KB gzipped; staff code and the map load separately
  and are not precached.
- Never reload the page automatically (a resident may be filling in a help request).
- A help request's status only moves forward. Domain strings (roles, statuses, types) come from
  `packages/shared`.
- Red is reserved for emergencies: Request help and 911 only. Never use a red cross (a protected emblem,
  RA 10072).
- Text sent by SMS must stay plain GSM-7 (no emoji or curly quotes).
- Undecided: whether the product keeps the name "Project Barangay" (a placeholder until
  a pilot barangay picks one). Bisaya UI comes later (keys ready).

## Brand Commitments

- **The house logo stays:** a house mark with a red base line (`public/` icons and the masthead). Never a
  red cross.
- The look is the "Covered court" (chosen on 2026-12-26): modern, simple, filling the whole screen, for ordinary
  people. `apps/web/DESIGN.md` records it. The navy portal and the "Typhoon Bulletin" before it are gone.

## Evidence on Hand

- Live demo: https://barangay.pages.dev (API on Render, database on Neon, Singapore).
- Code: https://github.com/MightyLjay/Barangay (public).
- Tests: 258 API tests and 210 web tests (Vitest); 48 end-to-end tests (Playwright), the resident and offline
  ones run again at phone size (76 runs).
- Load test (development laptop, weakest setup): 5,000 phones reconnecting within 60 s, no errors, p95
  12 / 18 / 11 ms (reference data / push / pull); clean limit about 110 phones per second.
- Screenshots: `../../docs/screenshots/` (home on phone and laptop, help form and status, offline, SMS
  simulator, staff requests, request detail, dashboard).
- **Absent, never to be invented:** no real LGU deployment or pilot, no real users, no partners,
  testimonials, awards, press or usage numbers. The portfolio page shows no personal details about the
  developer (no name or contact), only the project and its GitHub repository.

## Product Principles

1. **Works when the network doesn't.** Nothing a resident needs in an emergency depends on mobile data.
2. **One unmistakable action under stress.** The way to ask for help is obvious at a glance; red always
   means emergency.
3. **Nobody waits unseen.** Every request shows whether it was sent and seen; every text reaches a person.
4. **Honest state.** The screen says what is saved, sent, stale or fictional; nothing pretends to be live.
5. **Privacy by default.** Minimal personal data, no public search by name, sharing started by the resident.

## Accessibility & Inclusion

- Elderly and low-literacy users on small, low-end phones: 18 px base text, touch targets of at least 44 px,
  pinch-zoom allowed, high contrast (WCAG AA for every color pair), meaning never carried by color alone.
- English and Tagalog everywhere; layouts must survive longer Tagalog strings.
- Lucide line icons, never emoji (emoji look playful and render differently across Android versions).
- No bouncy or decorative motion; respect reduced-motion settings.
