# Audit, 22–23 December 2026

A full check of the project on the branch `audit`, made from `demo-ready` at `804ba89`. Nothing was pushed, merged or
deployed during the audit, and the live demo and its data were not touched. The result went live on 23 December.

## Result

- **154 findings, 139 fixed**, 15 small ones listed with a reason. All 6 critical and all 24 high ones are fixed.
- The fixed bugs that a test can show have one, written first and seen failing.
- The checks before and after:

| Check                                         | Before (`804ba89`)                               | After                  |
| --------------------------------------------- | ------------------------------------------------ | ---------------------- |
| Clean install, formatting, lint, types, build | pass                                             | pass                   |
| API tests                                     | 131 pass                                         | 219 pass               |
| Web unit tests                                | 46 pass                                          | 179 pass               |
| End-to-end tests in a browser                 | 17 tests, 21 runs pass                           | 44 tests, 71 runs pass |
| Known holes in packages (`npm audit`)         | 0 in production, 8 moderate in development tools | the same               |

## What was checked

1. **Every main flow, by hand and by script,** on a local copy with fictional data, at laptop and phone size:
   - Residents: first visit and consent, household, I'm Safe, request help (with and without a photo, a location, a
     profile), follow it, cancel it, centers, hotlines, alerts, language, no signal, server asleep.
   - Responders: sign in, list, claim, on the way, resolve, close, log a phone call, text back, merge, notes, no
     signal, only their own barangays.
   - Admins: dashboard, report, centers and supplies, wind signal, alerts, accounts, hotlines, barangays, text
     inbox, try a text, activity log.
   - SMS: every keyword in three languages, unreadable texts, retries, limits. The app's own texts were built and read
     back 8,820 ways, all right.
   - Each with empty, invalid and error cases.
2. **The code, one area at a time:** security and data access; requests, sync and figures; SMS; the offline app; the
   staff screens; speed, unused code, setup and documents.
3. **Three fresh reviews** of the whole difference, by reviewers who hadn't written it, then a last full run.

**Severity:** _Critical_ loses or leaks data, or stops a request for help. _High_ breaks a main flow or gives a wrong
answer that matters. _Medium_ is wrong in a less common case. _Low_ is small or cosmetic. "Critical" and "High" describe
the harm when it happens; several need an uncommon trigger.

## Findings

### Critical (6)

| #   | What was wrong                                                                                                                | Where, before the fix                                                                   | Fixed in |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------- |
| C1  | A HELP text from an 08 number (0895–0898, 0817), or written `0063…`, was thrown away: no request, no trace for staff          | `packages/shared/src/api/common.ts:12`, `apps/api/src/sms/inbound.ts:56`                | a242c9f  |
| C2  | "Ligtas na kami pero naiwan si nanay sa bubong, tulong" marked the family safe; nobody saw the call for help                  | `packages/shared/src/sms.ts:356`                                                        | baff320  |
| C3  | Typing someone else's number in the app gave control of what that number texted: see it, cancel it, erase its callback number | `apps/api/src/sync/help-ops.ts:149`, `routes/sync.ts:109`, `routes/residents.ts:65,111` | 52f3722  |
| C4  | Merging an open request into a closed one closed a live emergency, with no reason asked                                       | `apps/api/src/help/merge.ts:39`                                                         | 58a3eda  |
| C5  | A phoned-in request the server refused disappeared next to the words "Request saved."                                         | `apps/web/src/staff/StaffRequests.tsx:304`                                              | 274ed52  |
| C6  | A very rough phone position got the whole request for help refused, for good                                                  | `packages/shared/src/api/help.ts:22`, `apps/web/src/lib/location.ts:19`                 | c2b0943  |

### High (18)

| #   | What was wrong                                                                                                   | Where, before the fix                                                                     | Fixed in |
| --- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------- |
| H1  | Any failed database write printed names, numbers, health notes and password hashes in the server log             | `apps/api/src/middleware/errors.ts:23`                                                    | afc49ab  |
| H2  | A flood of requests pushed the one waiting longest off the staff list                                            | `apps/api/src/help/staff.ts:176`                                                          | afc49ab  |
| H3  | With storage full or blocked, Send did nothing and said nothing                                                  | `apps/web/src/pages/RequestHelp.tsx:103`, `Safe.tsx:105`, `components/ProfileForm.tsx:52` | 66a50df  |
| H4  | After "Remove my information" lost its answer, every later request from that phone was refused                   | `apps/web/src/lib/resident.ts:204`, `lib/help.ts:91`                                      | 609f18a  |
| H5  | A refused request vanished from Home, so it looked delivered                                                     | `apps/web/src/hooks/useHelpRequests.ts:10`                                                | 46391af  |
| H6  | "Add my location" replaced the barangay the person had just chosen                                               | `apps/web/src/pages/RequestHelp.tsx:65`                                                   | e37554c  |
| H7  | "SAFE 2" from a family of five marked all five safe                                                              | `apps/api/src/sms/commands/safe.ts:76`                                                    | bb12d5a  |
| H8  | "Mabini St, Brgy San Isidro" was sent to Barangay Mabini; "Purok 3 Brgy 12" to Barangay 3                        | `packages/shared/src/sms.ts:241`                                                          | 5f7053a  |
| H9  | "Tulungan nyo po kami", "TULONGGG", "nalulunod na kami", 🆘 were not marked as calls for help in the staff inbox | `packages/shared/src/sms.ts:149`                                                          | baff320  |
| H10 | With more than 200 texts waiting, the oldest calls for help dropped off the inbox                                | `apps/api/src/sms/staff.ts:76`                                                            | 5f48b52  |
| H11 | A new phone's overlapping first sends: one request was lost, or shown as not accepted                            | `apps/api/src/sync/help-ops.ts:27`, `sync/resident-ops.ts:29`                             | b0eab94  |
| H12 | Removing a household member turned their check-in into the resident's own status                                 | `apps/api/src/dashboard/summary.ts:103`                                                   | 2d4866a  |
| H13 | A changed role or barangay never reached a phone that was already signed in                                      | `apps/web/src/lib/staff.ts:60`                                                            | 0c3a1f5  |
| H14 | After a second emergency was declared, the dashboard said "Nobody waiting" while requests were open              | `apps/api/src/dashboard/summary.ts:62`                                                    | bec2081  |
| H15 | The situation report mixed live totals with the phone's own partial list ("12 resolved, 0 people helped")        | `apps/web/src/staff/report/StaffReport.tsx:36`                                            | 72e442f  |
| H16 | A double tap on "Acknowledge" also pressed "On the way"; a third tap closed the request                          | `apps/web/src/staff/StaffRequestDetail.tsx:110`                                           | 80cf392  |
| H17 | A double tap on "Close this emergency" skipped its confirmation                                                  | `apps/web/src/staff/manage/ManageIncident.tsx:279`                                        | 80cf392  |
| H18 | An alert sent again after a lost answer went out twice, texts included                                           | `apps/web/src/staff/alerts/StaffAlerts.tsx:200`, `apps/api/src/routes/broadcasts.ts:33`   | 3b3a70b  |

### Medium (43)

| #   | What was wrong                                                                                                     | Where, before the fix                                                                 | Fixed in                              |
| --- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------- |
| M1  | One value the database can't store blocked a phone's whole queue, a request for help included                      | `apps/api/src/routes/sync.ts:84`                                                      | afc49ab                               |
| M2  | 20 correct sign-ins from one address locked the next staff member out for up to 15 minutes                         | `apps/api/src/routes/auth.ts:57`                                                      | afc49ab                               |
| M3  | A real LGU could be named `demo`, and demo mode would then wipe it                                                 | `apps/api/src/db/setup.ts:12`                                                         | afc49ab                               |
| M4  | Two people merging the same pair in opposite directions hid both requests                                          | `apps/api/src/help/merge.ts:31`                                                       | 58a3eda                               |
| M5  | A request merged earlier never got the new main request's status                                                   | `apps/api/src/help/merge.ts:57`                                                       | 58a3eda                               |
| M6  | What an offline responder did on a request merged meanwhile never showed on the main one                           | `apps/api/src/help/actions.ts:52`                                                     | 58a3eda                               |
| M7  | A request that got its barangay later stayed "open" on other responders' phones                                    | `apps/api/src/help/staff.ts:143`                                                      | f5a053c                               |
| M8  | Requests without a barangay were missing from a responder's dashboard                                              | `apps/api/src/dashboard/summary.ts:58`                                                | bec2081                               |
| M9  | A phone whose clock was years behind: its newer check-in was ignored                                               | `apps/api/src/dashboard/summary.ts:117`                                               | bec2081                               |
| M10 | Five newer alerts for other barangays pushed out the one meant for yours                                           | `apps/api/src/broadcasts/broadcasts.ts:189`                                           | ef94f3c                               |
| M11 | One unusable text refused the whole batch from the gateway, HELP texts included                                    | `apps/api/src/routes/sms.ts:99`                                                       | 5f48b52                               |
| M12 | "5-6 tao" was read as 56 people, "2.5 km" as 25, and a count at the end was missed                                 | `packages/shared/src/sms.ts:163`                                                      | 5f7053a                               |
| M13 | An emoji or dash before TULONG: no request was made                                                                | `packages/shared/src/sms.ts:315`                                                      | baff320                               |
| M14 | A second family's text from the same phone was lost                                                                | `apps/api/src/sms/commands/safe.ts:20`, `help.ts:44`                                  | bb12d5a, 5f48b52                      |
| M15 | STOP was confirmed but not kept for a number without a profile, or after a change of number                        | `apps/api/src/sms/commands/register.ts:58`                                            | 11c58d1                               |
| M16 | REG confirmed one barangay while alerts went to another                                                            | `apps/api/src/sms/commands/register.ts:15`                                            | 11c58d1                               |
| M17 | Ten texts from a family stopped staff from texting them back for an hour                                           | `apps/api/src/routes/help-requests.ts:145`                                            | 5f48b52                               |
| M18 | A slow answer from the bulk provider sent, and billed, an alert up to five times                                   | `apps/api/src/sms/providers.ts:134`, `sms/queue.ts:84`                                | 11c58d1                               |
| M19 | "Cancel na po ba ang klase bukas?" cancelled an open rescue; "Stop na po ang ulan" ended alerts                    | `packages/shared/src/sms.ts:303`                                                      | bb12d5a                               |
| M20 | Answers to our own questions never showed on the request                                                           | `apps/api/src/sms/inbound.ts:143`                                                     | 5f48b52                               |
| M21 | "Upper Poblacion" was read as Poblacion for SAFE and REG                                                           | `packages/shared/src/sms.ts:241`                                                      | 5f7053a                               |
| M22 | Texts waiting for a provider that was switched off kept the database awake for good                                | `apps/api/src/sms/queue.ts:130`                                                       | 11c58d1 (they still wait: question 7) |
| M23 | A double tap on Send made two requests on a slower phone                                                           | `apps/web/src/pages/RequestHelp.tsx:121`                                              | 0fcc85d                               |
| M24 | Signal back, app online, and a waiting request still waited for minutes                                            | `apps/web/src/lib/sync.ts:60`                                                         | 8d1d90c                               |
| M25 | "Remove my information" deleted a request for help that was never sent                                             | `apps/web/src/lib/resident.ts:203`                                                    | 8f9eee5                               |
| M26 | "Responders are already on the way" was shown when nobody was                                                      | `apps/web/src/lib/help.ts:104`                                                        | 0b6e7b8                               |
| M27 | Cancelling a request that had not gone out showed no sign of it                                                    | `apps/web/src/pages/HelpStatus.tsx:345`                                               | 0b6e7b8                               |
| M28 | My information said "Saved and sent" when the server had refused it                                                | `apps/web/src/pages/MyInfo.tsx:28`                                                    | f616469                               |
| M29 | Someone who only asked for help could not remove their information                                                 | `apps/web/src/pages/MyInfo.tsx:39`                                                    | 7871e58                               |
| M30 | A corrected phone clock left a request waiting for hours                                                           | `apps/web/src/lib/outbox.ts:112`                                                      | 5fd0059                               |
| M31 | A wrong name or number on the registration form showed no visible reason on a phone                                | `apps/web/src/components/ProfileForm.tsx:49`                                          | f70acdc                               |
| M32 | The demo: yesterday's request stayed open for ever on a visitor's phone after the nightly reset                    | `apps/web/src/lib/help.ts:160`                                                        | 37820fd                               |
| M33 | A text, note or reason typed on one request followed to the next one opened                                        | `apps/web/src/staff/StaffRequestDetail.tsx:304`                                       | 1043b51                               |
| M34 | The dashboard said "No emergency declared" while its numbers were still loading                                    | `apps/web/src/staff/dashboard/StaffDashboard.tsx:105`                                 | 64b4b60                               |
| M35 | Staff screens opened without signal never recovered                                                                | `apps/web/src/staff/ui.tsx:135`                                                       | 64b4b60                               |
| M36 | On a phone, Save seemed to do nothing when a field was wrong                                                       | `apps/web/src/staff/StaffNewRequest.tsx:51`, `centers/StaffCenterEdit.tsx:183`        | b2e500a                               |
| M37 | "Edit" far down a Settings list opened a form off the screen                                                       | `apps/web/src/staff/manage/ManageHotlines.tsx:59`                                     | b2e500a                               |
| M38 | Two people editing: the older form silently undid the newer change                                                 | `apps/web/src/staff/manage/ManageIncident.tsx:235`, `centers/StaffCenterEdit.tsx:229` | 7885b8c, 7bf6bdc                      |
| M39 | The report of the only emergency couldn't be opened once it was closed                                             | `apps/web/src/staff/report/StaffReport.tsx:72`                                        | 7ee4ac6                               |
| M40 | Pins that arrived after the map was drawn could be off the map                                                     | `apps/web/src/staff/dashboard/DashboardMap.tsx:146`                                   | d0527f8                               |
| M41 | Refused updates showed code words ("out_of_scope") and never went away                                             | `apps/web/src/staff/StaffRequests.tsx:216`                                            | d9cddfa                               |
| M42 | The staff list froze for up to a second with hundreds of open requests                                             | `apps/web/src/staff/StaffRequests.tsx:328`                                            | d9483e8                               |
| M43 | With the phone's storage full, a responder's status buttons, notes and "Save request" did nothing and said nothing | `apps/web/src/staff/StaffRequestDetail.tsx:111`, `StaffNewRequest.tsx:63`             | 7ed28ce                               |

### Low (56)

| #   | What was wrong                                                                                    | Where, before the fix                                                | Fixed in                                    |
| --- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| L1  | The SMS webhook was open if `NODE_ENV=production` was forgotten                                   | `apps/api/src/env.ts:103`                                            | afc49ab                                     |
| L2  | Impossible ids and cursors answered 500 instead of 400 or 404                                     | `apps/api/src/http.ts`, `help/staff.ts:109`                          | afc49ab                                     |
| L3  | A responder could attach a text to a request outside their barangays                              | `apps/api/src/routes/sms.ts:204`                                     | 5f48b52                                     |
| L4  | A photo on a merged report gave no sign on the main request                                       | `packages/shared/src/api/staff-help.ts:85`                           | d639c93                                     |
| L5  | A responder's update sent twice at once answered 500                                              | `apps/api/src/help/actions.ts:103`                                   | b0eab94                                     |
| L6  | Demo: a nightly rebuild that failed reopened an empty demo, which refused phones for good         | `apps/api/src/server.ts:106`                                         | afc49ab                                     |
| L7  | "May be the same as #A" when #A was merged since: Merge failed with a general message             | `apps/web/src/staff/request/PossibleDuplicate.tsx:44`                | 35c3223                                     |
| L8  | Archiving a barangay leaves its centers listed without a barangay name                            | `apps/api/src/routes/reference.ts`                                   | Listed                                      |
| L9  | STATUS answered about a closed request while an older rescue was open                             | `apps/api/src/sms/commands/requests.ts:23`                           | 52f3722                                     |
| L10 | The peso sign in a text became "?"                                                                | `packages/shared/src/gsm.ts:19`                                      | 11c58d1                                     |
| L11 | "Santa Rita" was read as Santa Rosa when only Santa Rosa is on the list                           | `packages/shared/src/sms.ts:200`                                     | 5f7053a                                     |
| L12 | After a merge, STATUS answers with the main request's number, which then "isn't from this number" | `apps/api/src/sms/commands/requests.ts:9`                            | Listed                                      |
| L13 | EVAC with an unknown barangay lists other barangays' centers without saying so                    | `apps/api/src/sms/commands/evac.ts:26`                               | Listed                                      |
| L14 | Alerts through the gateway phone skip its sending limits, like emergency replies                  | `apps/api/src/sms/providers.ts:99`                                   | Listed                                      |
| L15 | A "failed" report that arrives before our send is recorded is lost                                | `apps/api/src/sms/queue.ts:294`                                      | Listed                                      |
| L16 | Withdrawing an alert still sends the texts already claimed (19 at most)                           | `apps/api/src/sms/queue.ts:205`                                      | Listed                                      |
| L17 | Two copies of the API at once can both send a slow batch                                          | `apps/api/src/sms/queue.ts:21`                                       | Listed                                      |
| L18 | The count of text parts is one too low when €, [ or ] falls on a part border                      | `packages/shared/src/gsm.ts:79`                                      | Listed                                      |
| L19 | Any "200 OK" was believed, even a Wi-Fi login page                                                | `apps/web/src/lib/api.ts:70`                                         | 292527e                                     |
| L20 | A connection cut while reading an error refused a photo for good                                  | `apps/web/src/lib/api.ts:73`                                         | 292527e                                     |
| L21 | A second photo could wait up to 5 minutes                                                         | `apps/web/src/lib/photos.ts:91`                                      | 7cab2f8                                     |
| L22 | Tagalog plural texts dropped the count ("May bukas ka pang request" for three)                    | `apps/web/src/i18n/tl.json`                                          | 6c3576a                                     |
| L23 | "Could not update" stayed after a later update worked                                             | `apps/web/src/components/DataFreshness.tsx:36`                       | d2159c3                                     |
| L24 | Demo: the "No signal" switch could show online                                                    | `apps/web/src/lib/connectivity.ts:108`                               | 292527e                                     |
| L25 | The centers page was empty when none are listed                                                   | `apps/web/src/pages/Centers.tsx`                                     | 5e904a2                                     |
| L26 | A pasted map link made the status page wider than the phone                                       | `apps/web/src/pages/HelpStatus.tsx:229`                              | 02635b6                                     |
| L27 | A profile's archived barangay was sent although the field read "Choose your barangay"             | `apps/web/src/pages/RequestHelp.tsx:59`                              | 7b594d6                                     |
| L28 | Changing the app's language doesn't change the language of text alerts until the profile is saved | `apps/web/src/i18n/index.ts:40`                                      | Listed                                      |
| L29 | After a deploy, an old tab can keep a web page in place of the staff script                       | `apps/web/vite.config.ts:131`                                        | Listed                                      |
| L30 | Escape in the phone menu lost the focus; every screen had the same title                          | `apps/web/src/components/PhoneMenu.tsx:69`                           | ee2f4ff                                     |
| L31 | An ended session offered no way to sign in on five staff screens                                  | `apps/web/src/staff/ui.tsx:106`                                      | 64b4b60                                     |
| L32 | Closing without a reason showed no message                                                        | `apps/web/src/staff/request/CloseAndNotes.tsx:16`                    | 2e84efd                                     |
| L33 | "Close the current emergency first" with none on the screen                                       | `apps/web/src/staff/manage/ManageIncident.tsx:161`                   | 7885b8c                                     |
| L34 | Waiting times are wrong when the phone's clock is wrong                                           | `apps/web/src/lib/format.ts:15`                                      | Listed                                      |
| L35 | Times followed the computer's time zone, not the Philippines'                                     | `apps/web/src/lib/format.ts:58`                                      | 7ee4ac6, fb1875c                            |
| L36 | The report hid people in a center without a capacity                                              | `apps/web/src/staff/report/tables.tsx:157`                           | 7ee4ac6                                     |
| L37 | "Supplies: none low or out" also when nothing was ever recorded                                   | `apps/web/src/staff/report/tables.tsx:145`                           | 7ee4ac6                                     |
| L38 | "One page to print": the demo's report prints on two pages                                        | `apps/web/src/staff/report/StaffReport.tsx`                          | Listed                                      |
| L39 | An archived barangay's open requests said "Barangay unknown"                                      | `apps/web/src/staff/StaffRequests.tsx:105`                           | d9483e8                                     |
| L40 | Number boxes accepted "120-" as empty and "1e3" as 1                                              | `apps/web/src/staff/centers/StaffCenterEdit.tsx:154`                 | 7bf6bdc                                     |
| L41 | The text counter guessed instead of counting                                                      | `apps/web/src/staff/TextThread.tsx:67`                               | 35c3223                                     |
| L42 | A double tap on "Save note" saved it twice                                                        | `apps/web/src/staff/request/CloseAndNotes.tsx:24`                    | 2e84efd                                     |
| L43 | "Request saved." came back after a reload                                                         | `apps/web/src/staff/StaffRequests.tsx:211`                           | 274ed52                                     |
| L44 | Back from a request clears the list's filters                                                     | `apps/web/src/staff/StaffRequests.tsx`                               | Listed                                      |
| L45 | A center that doesn't exist shows an empty "add" form                                             | `apps/web/src/staff/centers/StaffCenterEdit.tsx:133`                 | Listed                                      |
| L46 | A hotline number of "---" was accepted                                                            | `apps/web/src/staff/manage/ManageHotlines.tsx:20`                    | facff82                                     |
| L47 | A photo that fails to load had no "Try again"                                                     | `apps/web/src/staff/StaffPhoto.tsx:24`                               | 35c3223                                     |
| L48 | The text log looked up a request number for every text ever stored                                | `apps/api/src/sms/staff.ts:50`                                       | cb7b772 (its index: Listed)                 |
| L49 | Opening a request reads the whole texts table (about 45 ms with 50,000 texts)                     | `apps/api/src/sms/staff.ts:122`                                      | Listed (index)                              |
| L50 | `.env.example` gave the wrong proxy count for Render                                              | `apps/api/.env.example:10`                                           | cb7b772                                     |
| L51 | Browser tests ran in the wrong projects when the folder's path holds "demo"                       | `playwright.config.ts:33`                                            | cb7b772                                     |
| L52 | "Organization does not exist" named only the development command                                  | `apps/api/src/server.ts:62`                                          | afc49ab                                     |
| L53 | About 30 wrong statements in the design, deployment and status documents                          | `docs/DESIGN.md`, `docs/DEPLOYMENT.md:208`, `apps/web/PRODUCT.md:62` | e31c826                                     |
| L54 | Outdated test counts and download size on the portfolio and About pages                           | `apps/web/src/i18n/showcase.en.json:95`, `en.json:411`               | 503e887                                     |
| L55 | Unused code: seven exports, six texts, the older look's branches in six shared parts              | `packages/shared/src/api/common.ts:44`, `apps/web/src/components`    | cb7b772 (the older look's branches: Listed) |
| L56 | No tests for the code that sends real texts                                                       | `apps/api/src/sms/providers.ts`                                      | b823621                                     |

### Found by the fresh review (31)

Three reviewers read the whole difference and tried to break it. "New in this audit" means one of the fixes caused it.

| #   | Severity | What was wrong                                                                                                                      | Where                                                             | Fixed in         |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------- |
| R1  | High     | "SAFE 5 San Isidro pahingi po pagkain at tubig" still counted as five people safe; so did a call for help at the end of a long text | `packages/shared/src/sms.ts`                                      | 7c61355          |
| R2  | High     | A call for help behind EVAC, STATUS or REG ("EVAC tulong po nalulunod na kami") only got the usual reply                            | `packages/shared/src/sms.ts`                                      | 7c61355          |
| R3  | High     | "SAFE kami 3" and "SAFE ako" still marked a whole family of five safe                                                               | `packages/shared/src/sms.ts`, `apps/api/src/sms/commands/safe.ts` | 7c61355          |
| R4  | High     | A bulk alert could still go out twice when its answer was cut off half-way                                                          | `apps/api/src/sms/providers.ts`                                   | 0eb823f          |
| R5  | High     | New in this audit: "STOP ALERTO" and other plain STOP texts no longer worked                                                        | `packages/shared/src/sms.ts`                                      | 7c61355          |
| R6  | High     | A request for help sent while "Remove my information" was still running was deleted                                                 | `apps/web/src/lib/resident.ts`                                    | d1141dd          |
| R7  | Medium   | New in this audit: a plain SAFE was called a repeat although only part of the family was marked                                     | `apps/api/src/sms/commands/safe.ts`                               | 43c615d          |
| R8  | Medium   | A second family texting from the same phone replaced the first in the count                                                         | `apps/api/src/dashboard/summary.ts`                               | 43c615d          |
| R9  | Medium   | New in this audit: with hundreds of changes at once, a request that left the area stayed on a phone                                 | `apps/api/src/help/staff.ts`                                      | 8763197          |
| R10 | Medium   | A responder on the way lost the request when the family texted a place in another area                                              | `apps/api/src/help/scope.ts`                                      | 8763197          |
| R11 | Medium   | New in this audit: with more than five alerts, the alert line on Home fell apart                                                    | `apps/web/src/components/AlertTrack.tsx`                          | fb1875c          |
| R12 | Medium   | New in this audit: "Possible duplicate" appeared three times and stayed after merging (found by the browser tests)                  | `apps/web/src/staff/StaffRequestDetail.tsx`                       | d639c93          |
| R13 | Medium   | A request the server had forgotten could still show as waiting for ever                                                             | `apps/web/src/lib/help.ts`                                        | 89e34a8          |
| R14 | Medium   | A refused request could go past Home without ever being shown                                                                       | `apps/web/src/lib/help.ts`                                        | f1449bf          |
| R15 | Medium   | After a removal whose answer was lost, a family could no longer check in                                                            | `apps/web/src/lib/help.ts`                                        | 8273de1          |
| R16 | Low      | After such a removal, a request cancelled without signal was sent as open                                                           | `apps/web/src/lib/help.ts`                                        | b2f0e7a          |
| R17 | Low      | The app in two tabs could show a delivered request as refused                                                                       | `apps/web/src/lib/help.ts`                                        | 26814ec          |
| R18 | Low      | With storage full, "Cancel this request" did nothing and said nothing                                                               | `apps/web/src/pages/HelpStatus.tsx`                               | f16d5e9          |
| R19 | Low      | A Wi-Fi login page with an error status lost a photo for good                                                                       | `apps/web/src/lib/api.ts`                                         | 86a83f4          |
| R20 | Low      | A refused value left nothing in the log, and a pasted note could still reach it                                                     | `apps/api/src/middleware/errors.ts`, `apps/api/src/db/errors.ts`  | 8d7b5e9          |
| R21 | Low      | Two changes to merged reports at the same moment could block each other                                                             | `apps/api/src/help/actions.ts`                                    | 8d7b5e9          |
| R22 | Medium   | New in this audit: one person who texted "SAFE JUAN CRUZ" and later "SAFE" counted twice                                            | `apps/api/src/dashboard/summary.ts`                               | d259fe1          |
| R23 | Medium   | "On the way" pressed without signal was refused when the family meanwhile texted a place in another area                            | `apps/api/src/help/actions.ts`                                    | d259fe1          |
| R24 | Medium   | New in this audit: a request a colleague took over stayed "Acknowledged" on the first responder's phone                             | `apps/api/src/help/staff.ts`                                      | d259fe1          |
| R25 | Medium   | "Change the message" after a lost answer, with nothing changed, sent and billed the same alert again                                | `apps/web/src/staff/alerts/StaffAlerts.tsx`                       | e17f541          |
| R26 | Low      | New in this audit: a refused update no longer said which request it was for, once that request left the area                        | `apps/web/src/lib/staff.ts`                                       | 8db809d          |
| R27 | Low      | A responder's dashboard and list could disagree by the requests they took elsewhere                                                 | `apps/api/src/dashboard/summary.ts`                               | d259fe1          |
| R28 | Low      | New in this audit: with more than 100 new requests, a responder's own task was behind "Show more"                                   | `apps/web/src/staff/StaffRequests.tsx`                            | 04b58cd          |
| R29 | Low      | "Alert sent" for an alert that had been withdrawn                                                                                   | `apps/api/src/broadcasts/broadcasts.ts`                           | d259fe1          |
| R30 | Low      | The emergency form said "Saved." while showing an old wind signal                                                                   | `apps/web/src/staff/manage/ManageIncident.tsx`                    | eac5fdd          |
| R31 | Low      | Leaving the form while a request was being saved could pull the person back                                                         | `apps/web/src/staff/StaffNewRequest.tsx`                          | a1d1f51, 5a9262e |

## Questions for you

These are product decisions, so nothing was changed. The first six matter most.

1. **How many open requests may one phone have?** One script could send 750 in 15 seconds. The oldest now stays on the
   list whatever happens, and since 25 December a phone gets 10 through in ten minutes and new phones at one address
   60 a minute. A limit on _open_ requests is still yours to decide. Suggestion: 5 per phone.
2. **Which first words make a request by text?** `TULUNGAN`, `PATULONG`, `SAGIP`, `RESCUE`, `ILIGTAS`, or a help word
   anywhere ("Good pm po, tulong…"), wait in the staff inbox, marked. Suggestion: let the first five make a request.
3. **When an emergency closes with requests still open,** should they move to the next one? Now they only count on the
   dashboard. Moving them changes the old emergency's report.
4. **Merging into a request nobody has answered, when a responder is already driving to the other one:** should the main
   request become "On the way" too? Now it gets a note.
5. **Should a wrong status be undoable for a minute, and a closed emergency be reopened by an admin?** Neither exists.
6. **A deactivated responder's phone keeps its saved list** (names, numbers, notes) until someone signs out. Wipe it?
7. After a change of SMS provider, should waiting texts move to the new one, or fail visibly? Now they wait.
8. A family that texts SAFE and later registers in the app with the same number counts twice. The number may be shared
   by two families, so counting it once can miss people. Which is better?
9. Should a SAFE text from a number with an open request tell the responders?
10. Sending a text gives up after about 7.5 minutes. Longer for a typhoon outage? A "Send again" button?
11. Some phones turn a long text or one with a photo into an MMS, which is not stored today. Put it in the inbox?
12. Should `REGISTER` and `EVACUATION` work like `REG` and `EVAC`?
13. The help form is lost when a phone closes the browser (likely while the camera is open). Keep a draft?
14. Pressing Send while the location is still being searched sends without it. Wait a few seconds?
15. After an update, a responder must open the staff screens online once before they work offline. Download them at once?
16. A past emergency's report shows today's headcounts and supplies. Hide them, or label them "now"?
17. In the demo, visitors see each other's photos and locations until 3 AM. Add a line next to those buttons?
18. The only admin who forgets their password can't get back in. Add a command, and who may run it?
19. The activity log shows names such as `broadcast.send`. Good enough for an LGU?
20. If "Remove my information" went through but its answer got lost, a request for help still gets out, but I'm Safe is
    refused (the app says so). Letting it through would register someone again who asked to be removed. Which is right?

**On GitHub:** the automatic checks (GitHub Actions) had never run, because they were switched off in the repository. They
have been on since 24 December, and every step of the first run passed.

## Left alone, and why

- **New database indexes** for the text log and for a request's conversation. They need a migration, which would run on
  the live database at the next release. Worth it from about 50,000 texts.
- **The rows marked "Listed" above:** small, rare, or tied to a question.
- **An alert without an answer, typed again after leaving the Alerts screen,** is a new alert. The app remembers the
  first only while that screen is open; it does warn to look at the sent alerts first.
- **The older look's branches in six shared parts.** They never show, but one of them covers the notice on a page that is
  still loading, so taking them out deserves its own change.

## Could not be checked here

- **The live site**, on purpose: its headers, the number of proxies, what its logs already hold.
- **Real texts:** the gateway phone, Semaphore's real answers, phone number prefixes against an official list.
- **Real phones:** whether an iPhone fills in the text from "Send by SMS", screen readers, a real full disk.
- **Real network and database speed.** Every timing is from one laptop with an in-memory PostgreSQL.
- **The wording in Tagalog and Bisaya,** which a native speaker should read.
- **A browser tab left open across a real deployment.**
