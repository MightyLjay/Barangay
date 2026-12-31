# Improvements

Small rounds of fixes on the branch `improvements`, from 31 December 2026: use the app, pick the one thing that matters
most, fix it, test it. Released to the live site the same day.

## Done

- **Numbers that were out of sight** (31 Dec): the tables by barangay and by need on the Dashboard and in the Situation
  report hid up to a third of their columns on phones and on laptops under 1,536 px; in Tagalog the printed report was cut
  at the paper's edge and ran onto a second page. Tables now get the width they need, and on a phone each barangay is
  listed with every number under it. _Tested:_ `e2e/tables.spec.ts` (12 widths, both languages, print), which finds 5 to
  15 hidden numbers per table in the old version; looked at on both sizes and as a PDF.
- **Staff screens that looked empty while loading** (31 Dec): with a slow server (the free one sleeps, and takes up to a
  minute to wake) nine screens showed nothing at all, as if there were no centers, texts or accounts, and a request said
  "History is shown when you are online" to someone online. They now say "Loading…", also while trying again, and why when
  it fails. _Tested:_ 14 new tests in `staff-loading.test.ts`; every staff screen read with a server that takes 6 seconds
  and with one that fails.
- **"I'm safe" at an evacuation center** (31 Dec): Send without choosing the center put a message at the bottom, away from
  the list to fix, and it stayed after choosing. It now goes to the list and marks it. When the phone has no list of
  centers, "At an evacuation center" could never be sent; now it can. _Tested:_ 2 new tests in
  `resident-screens.test.ts` (both fail on the old screen); looked at 320, 375 and 1280 wide, English and Tagalog.
- **Fields hidden behind the bars that stay in view** (31 Dec): when the page went to a field by itself (a mistake in a
  form, the next field with the keyboard), it could stop behind the header on laptops or the menu on phones. One rule
  for all screens now keeps that room free. _Tested:_ new `bars.spec.ts` walks 3 screens at 2 sizes with the keyboard,
  forwards and backwards; 10 screens walked by hand at 2 sizes.
- **Tests that failed only because the computer was busy** (31 Dec): the longest lists and the test servers get more
  time. What they check is the same.
- **The report's chart of requests per hour** (31 Dec): its numbers shrank with the picture, to about 5 px on a phone.
  They now keep the size of the text around them, on phones and on paper; there are fewer times under a narrow chart; an
  emergency of several days shows the day too. _Tested:_ new `report-chart.spec.ts` (four lengths of emergency, 8 widths
  and paper, both languages: none too small, over another or cut off).
- **Cancelling, and putting a mistake right** (31 Dec): after "Yes, cancel the request" the question only disappeared;
  "Cancelled" stood at the top, out of sight. The page now goes there. An error under a field goes away as soon as it is
  corrected, not only at the next press of the button, and the reason for a wrong mobile number no longer hides behind
  Send on a phone. _Tested:_ 1 new and 2 longer tests in `resident.spec.ts`, on desktop and phone.
- **Icons squeezed beside long words, and two staff screens on a phone** (31 Dec): on phones, mostly in Tagalog, 31 icons
  on 9 screens were pressed thin or, on "+ Dumating", gone. Icons now keep their shape and the words wrap. "Log a request"
  without a kind of help jumped to the top without a word, because the message stood below the list; it is on top now.
  The headcount's Arrived and Left stand side by side, and each relief supply has its list under its name instead of
  sometimes beside it. _Tested:_ `phone-width.spec.ts` now also looks at icons, on 13
  screens at 7 widths in both languages; 1 new test in `staff-work.spec.ts`.
- **Lists that cut off their words on laptops and tablets** (31 Dec): the center form cut both its lists at 1,280 and
  1,366 px ("Evacuation cen…"), and in Tagalog the filters above the requests and on the centers page were a few pixels short.
  _Tested:_ `laptop-width.spec.ts` now also looks for cut words, on 8 screens at 10 widths in both languages.
- **The activity log in words** (31 Dec): it showed codes ("auth.login · user 938d9909-…") and, on a phone, what changed
  was out of sight to the right. Each entry now says what was done, to what, and every value before and after ("Capacity:
  200 → 250"), under its day; the full record is one tap away. Nothing about what is recorded changed. _Tested:_ 5 new
  tests in `staff-log.test.ts`, one of which fails when the server records something the log has no words for; real
  changes made in the local demo and read back at 320, 375, 768 and 1,366 wide, in both languages.
- **"Alert sent" where the admin can see it** (31 Dec): after Send on a phone the page stood in the middle of older alerts,
  with the message out of sight at the top; it was easy to send twice. "Saved." did the same under the emergency and the
  organization. Six screens now share one notice that the page goes to, and a withdrawn alert shows its stamp. _Tested:_
  1 new test in `staff-work.spec.ts` on a small phone; the alert, emergency and hotline forms used by hand at 375 px.
- **Small things on a responder's screens** (31 Dec): "On the way" was the only step of a request without its time; a
  closed request still asked whether it was a double; a dot hung at the end of a line on the dashboard; one Tagalog word
  broke in the middle at 320 px. _Tested:_ 1 new test in `staff-request.test.ts`; `phone-width.spec.ts` now also looks for
  words broken in the middle, on 14 screens at 7 widths in both languages. A test that failed on a busy computer because
  it waited a fixed second now waits for the button itself.
- **Easier to hear, say and tap** (31 Dec): the EN and TL buttons were called "English" and "Tagalog", so saying "EN" to
  the phone pressed nothing; a center on the dashboard's map was an 18 px square to tap, now 32; the stamp on a withdrawn
  alert was a little too pale; asking for help on a phone had no main heading, and two strips had no name of their own.
  _Tested:_ an accessibility scan of every screen in both languages; `phone-width.spec.ts` now also compares names with
  the words in sight (it fails on the live version); 1 new test in `staff-map.test.ts`.
- **An answer from before the news no longer counts as the latest** (31 Dec): when a notification came in, or someone
  pressed "Refresh" or "Check for updates", while the app was already asking the server, it took that older answer and
  the news waited up to 30 seconds. It now asks once more.
  A map link pasted as the landmark, or a very long name or note, also pushed the whole page of a request off the side of
  a phone; it now wraps. _Tested:_ 2 new tests (`push.test.ts`, `help.test.ts`) that fail on the old way; the pasted
  link test in `resident.spec.ts` now also opens the request as a responder, at four widths.
- **Staff forms stop saying "Fill this in" about a field that is filled in** (31 Dec): the message now goes when the field
  changes, and comes back on Save if it is still wrong. Without signal, the request list says how old it is ("List
  updated 45 min ago"); before, that was missing just when it matters, and on a phone the note was a strip six lines
  tall. _Tested:_ 2 new tests (`staff-manage.test.ts`, `staff-list.test.ts`); walked the demo with the signal off, as a
  resident and as an admin, on a phone in Tagalog and on a desktop in English: nothing sent was lost, no errors.
- **The app fits a small phone set to large text** (31 Dec): a 360 px phone with bigger letters lays a page out as if it
  were about 280 px wide, and only 320 was ever checked. There the last letter of "nangangailangan" was cut off, the
  name in the header ran into the EN/TL switch, "Edit" covered "Administrator", two staff screens slid sideways, and
  words were cut in the barangay list. _Tested:_ measured overlapping words on 26 screens in both languages at 277 px;
  `phone-width.spec.ts` now starts at 280 px and also covers the staff accounts.
- **Every staff screen has its own name in the browser tab** (31 Dec): "(2) Dashboard" or "Medical #1042", where all of
  them said "Responders", so the list behind the Back button showed the same words over and over. On every screen, a
  screen reader now says the name of a new one when it opens; before, it said nothing. _Tested:_ 1 new test in
  `new-requests.test.ts`; the tab test in `resident.spec.ts` now also checks what is said aloud.
- **A link to a request this phone doesn't have is no longer a dead end** (31 Dec): it said one sentence and offered
  nothing to press; it now offers to ask for help, say "I'm safe", and see centers and hotlines. A center that is gone is
  no longer titled "Add a center", and the front page's name keeps clear of the EN/TL switch on the smallest phones.
  _Tested:_ 2 new tests (`resident-screens.test.ts`, `staff-centers.test.ts`); opened nine wrong or old links and the
  front page at three sizes: no errors.
- **Four mistakes found by reading all of the changes above again** (31 Dec): the activity log names barangays and
  centers that were archived since, and keeps the number of a resident who removed their information; a screen reader
  says the name of a screen that loads slowly; "Try again" on a request shows that it is trying. _Tested:_ 4 new tests
  (`staff-log.test.ts`, `staff-loading.test.ts`, `screen-name.test.ts`).
- **The request list keeps its filter while a responder looks at a request** (31 Dec): going back used to show
  everything again, so "Medical" had to be picked once per request. Any other screen clears it, so a forgotten filter
  can't hide a new request. _Tested:_ 1 new test in `staff-list.test.ts`; walked it on a phone and a laptop.
- **A first visit on a slow connection is no longer a blank page** (31 Dec): at 30 KB a second it stayed white for 9
  seconds, until the app's script arrived. Now the logo, "Loading…" and a 911 link in both languages are there after 3
  seconds; a phone that loads fast never sees them. Staff screens say "Loading…" too while they are downloaded.
  _Tested:_ 1 new browser test in `first-files.spec.ts`, 1 new web test (`lazy-screen.test.ts`); timed on a slowed
  connection at three sizes.
- **A screen that crashes no longer takes the whole app away** (31 Dec): one damaged saved record left a white page,
  without the 911 button. Now the menu stays, the screen says what happened and offers "Try again" and the other
  screens; staff get a notice with 911 in it. _Tested:_ 3 new tests in `screen-crash.test.ts`; damaged the saved
  centers and requests in a real browser and looked at three sizes in both languages.
- **A responder's request list opens without a signal from the first day** (31 Dec): the staff screens were kept on the
  phone only on a second visit with internet, and after an update they were missing again, though the app said "Saved
  on this phone". Now they are kept as soon as a responder has signed in, and a new version brings its own along.
  Residents still never download them. _Tested:_ 1 new browser test in `offline.spec.ts`, 5 new web tests
  (`staff-files.test.ts`); in a real browser: first visit, then no signal; and a new version arriving, then no signal.
- **Staff screens no longer blame the internet when it is the server that sleeps** (31 Dec): with good Wi-Fi and the free
  server still waking up, they said "Needs internet." Now: "The server is not answering yet. When it does, this screen
  fills in by itself." Without internet the old words stay. _Tested:_ 1 new test and 3 updated ones in
  `staff-loading.test.ts` and `staff-list.test.ts`; opened every staff screen with a server that hangs, answers with
  an error page, or answers with a Wi-Fi sign-in page.
- **A notification about several new requests shows them all** (31 Dec): found on a second look at the changes above. The
  list it opens could still have a filter on, and that would hide the new ones. _Tested:_ 1 new test in
  `push.test.ts`.
- **The app holds together at "Largest" text** (31 Dec): with the phone's letters half as large again, the header, the
  staff menu and the numbers ran into each other, and the front page lost the ends of its lines past the edge. The small
  phone's layout now follows the size of the letters and no longer only the screen, and every screen fits down to 240 px.
  On an ordinary small phone, "Ilang tao ang nangangailangan ng tulong?" no longer touches the edge. _Tested:_ every
  screen at 240 px and with the browser's letters at 24 and 32 px, in English and Tagalog; the width test now includes
  240 px and fails on words over other words or cut at the edge.
- **A phone held sideways shows what to tap** (31 Dec): the strips, the title and the menu filled nearly the whole
  height, and the first question of Request Help showed not one answer. Sideways, a question now stands beside its
  answers, Home shows both halves of the court next to each other, and the bars are lower. _Tested:_ 3 new tests in
  `phone-width.spec.ts` (three phone sizes, in Tagalog); looked at every main screen sideways. The width tests now also
  catch words cut by the part they stand in.
- **High contrast mode shows what is chosen** (31 Dec): Windows' high contrast takes every background away, and that was
  all that told EN from TL, Open from Closed, or where you are in the menu. These now use the color the person set for
  it. _Tested:_ 1 new test in `e2e/high-contrast.spec.ts`; looked at the main screens in that mode. The same round
  found nothing wrong with: the language switched halfway through every form, the printed report, asking for help with
  the keyboard alone, about 3,000 random taps (some with the signal coming and going) and 2,000 odd requests to the
  server.
- **The front page counts its tests right** (31 Dec): it still said 48 browser tests; there are 79. _Tested:_ 1 new
  test in `i18n.test.ts` compares the front page, in both languages, with the README. The same round found nothing
  wrong with two people or two tabs doing things at the same time, and the first download grew by only 2 KB.
- **The Dashboard without an emergency says so once** (31 Dec): the line under the title repeated it, and ended in ". ·".
  It now says only what the numbers cover. _Tested:_ 1 new test in `staff-loading.test.ts`. The same round found nothing
  wrong with a barangay that has no data yet (every main screen), the links in the docs, unused texts, or the packages
  the live app uses (0 known holes; 8 moderate ones in development tools, the same as before).
- **A family sees since when responders are on the way** (31 Dec): the screen of a request showed when it was sent, seen
  and finished, but not when somebody left, though responders saw that time. The server now sends it, also for a report
  that was merged into another. On the responder's side a late press by a second responder no longer changes that time.
  _Tested:_ 1 new web test, more checks in `staff-help.test.ts`, `staff-request.test.ts` and the browser test of the
  whole loop.
- **"I'm safe" no longer asks again who you are after a request for help** (31 Dec): the first-time form starts with the
  name, barangay and number typed in the newest request on that phone, and each can still be changed. _Tested:_ 2 new web
  tests, and by hand on the demo at 375 and 240 px wide, in Tagalog and English.
- **Mobile numbers as people write them** (31 Dec): "0917 123 4567" instead of "+639171234567" on the responder's Call
  button, in the text conversation, in a request's details, and in every form that fills a number in. It is still dialled
  and saved in full. _Tested:_ 1 new web test, more checks in `resident-screens.test.ts` and `staff-manage.test.ts`.
- **Two Tagalog questions cut off on laptops** (31 Dec, also on the live site): in Request Help,
  "nangangailangan" ran past the red half on screens from 1,024 to 1,920 px wide, and "matatawagan?" up to 1,536 px. The
  letters now follow the width of that half. Found by running every browser test again: a check from the round on large
  text caught it. The same run showed that made-up codes from one test could fail another; they are shorter now.
  _Tested:_ the test of every question also runs at 1,024 and 1,920 px; every other screen checked by hand-written script
  at four laptop widths, in both languages, with nothing else cut.
- **On small laptops the main button and the question are in sight** (31 Dec, also on the live site): on a 1366 x 768
  laptop a responder had to scroll almost to the end of a request before "Acknowledge" showed, and a family to the end of
  theirs for its last steps, because the painted half was held by its top. In Request Help the question moved down with
  every step and partly left the screen. Now the button shows at once, the steps after a short scroll, and the question
  keeps its place. _Tested:_ 1 new browser test and two more window sizes in another, which fail on the old layout; every
  main screen also swept at tablet sizes and at laptops set to 125% and 150%, where nothing is cut or overlaps.
- **Two small things on phones** (31 Dec): on a 360 px phone the Tagalog demo strip broke after its dot on every screen,
  and "Texts to read" stacked two wide buttons where the other screens have a round refresh button. _Tested:_ a check of
  the strip in `demo.spec.ts`; the first look of twenty screens by eye on a 1366 x 650 laptop window and a 360 x 600 phone.
- **Waiting times are right on a phone or computer whose clock is wrong** (31 Dec, also on the live site; L34 in the
  audit): with the clock two days ahead every request said "Waiting 2 days", with one a day behind all said "1 min" and a
  new one "Received in 24 hours", so a responder could not see who had waited longest; and a family's phone four days ahead
  hid the LGU's alerts as too old. The app now takes the time from the server's answers. _Tested:_ 5 new web tests, and
  the real app with three wrong clocks side by side: all show the same.
- **The longest phone test gets the time it needs** (31 Dec): ten screens at nine widths ran past its minute when a game
  kept the computer busy (17 seconds otherwise). It checks the same as before. _Tested:_ its file again, 7 of 7.
- **Looked at and found fine** (31 Dec): every state of a request on a small laptop and a phone, about 1,100 random taps
  with and without signal, the accessibility scan, the order of the keyboard's stops, and what the first download holds.
- **Getting this version on a phone that has the live one** (31 Dec, nothing to fix): built the live version, saved a
  request without signal, then put this version online. One tap on "Update" brings it; the waiting request is sent, and
  the staff sign-in, the saved lists and a second open tab carry on. Also fine: the printed report in both languages, and
  a request with a very long link, name and notes on a small laptop.
- **The demo strip keeps to one line in every font** (31 Dec): it fitted a 375 px phone in Tagalog, and a 360 px one in
  English, with nothing left over, so letters drawn a little wider broke it into two lines. "Made-up data" is now shown only
  where it fits. _Tested:_ found by the full test run on GitHub before the release (its computer draws letters wider);
  measured at 18 widths from 240 px in three kinds of letters; the strip's check uses letters 3% wider, at one more width,
  and the width tests wait until the app's own letters are there.

## For you to decide

Ideas that are bigger, change what the product promises, or need a setting. Nothing was started.

- The open questions in [AUDIT.md](AUDIT.md#questions-for-you) still stand. The ones people would notice first: keep a
  draft of the help form when the phone closes the browser (13), and "Undo" for a wrong status (5).
- **"Another center, not in this list"** under I'm safe: someone in a church or school that is not on the list yet has to
  pick a wrong center or "another safe place". The server already takes it; it needs one new line of Tagalog from you.
- **Open a pasted map link**: people paste Google Maps links as their landmark. It is plain text today; a responder could
  tap it if the app made a link of map addresses only (a link to anywhere else, typed by a stranger, should stay text).
- **An accessibility check in the tests** (`axe-core`, free): this round's scan used a copy from another project. Adding
  it to this one is one more development tool to download.
- **Test in Safari and Firefox too** (free): the browser tests run in Chrome only, and iPhones use Safari. It needs a
  download of their test versions (`npx playwright install webkit firefox`, a few hundred MB), so that is your call.

## Stuck or left

- The browser tests' own page server stopped twice partway through a run ("connection refused"). Windows logged "low on
  virtual memory" the second time, with a game and other work running. Run them with little else open; the runs in GitHub
  are not affected.
