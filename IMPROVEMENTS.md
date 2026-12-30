# Improvements

Small rounds of fixes on the branch `improvements`, from 31 December 2026: use the app, pick the one thing that matters
most, fix it, test it. Nothing here is on the live site until the branch is merged into `main`.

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

## For you to decide

Ideas that are bigger, change what the product promises, or need a setting. Nothing was started.

- The open questions in [AUDIT.md](AUDIT.md#questions-for-you) still stand. The ones people would notice first: keep a
  draft of the help form when the phone closes the browser (13), and "Undo" for a wrong status (5).
- **An accessibility check in the tests** (`axe-core`, free): this round's scan used a copy from another project. Adding
  it to this one is one more development tool to download.

## Stuck or left

- Nothing yet.
