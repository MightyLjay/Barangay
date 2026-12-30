# Improvements

Small rounds of fixes on the branch `improvements`, from 31 December 2026: use the app, pick the one thing that matters
most, fix it, test it. Nothing here is on the live site until the branch is merged into `main`.

## Done

- **Numbers that were out of sight** (31 Dec): the tables by barangay and by need on the Dashboard and in the Situation
  report hid up to a third of their columns on phones and on laptops under 1,536 px; in Tagalog the printed report was cut
  at the paper's edge and ran onto a second page. Tables now get the width they need, and on a phone each barangay is
  listed with every number under it. _Tested:_ `e2e/tables.spec.ts` (12 widths, both languages, print), which finds 5 to
  15 hidden numbers per table in the old version; looked at on both sizes and as a PDF.

## For you to decide

Ideas that are bigger, change what the product promises, or need a setting. Nothing was started.

- The open questions in [AUDIT.md](AUDIT.md#questions-for-you) still stand. The ones people would notice first: keep a
  draft of the help form when the phone closes the browser (13), and "Undo" for a wrong status (5).
- **An accessibility check in the tests** (`axe-core`, free): this round's scan used a copy from another project. Adding
  it to this one is one more development tool to download.

## Stuck or left

- Nothing yet.
