# Audit, 22 December 2026

A full check of the project on the branch `audit`, made from `demo-ready` at `804ba89`. Nothing was pushed, merged or
deployed, and the live demo and its data were not touched.

## Plan

1. **Baseline.** Clean install, formatting, lint, types, unit tests, API tests, build, end-to-end tests.
2. **Every main flow, by hand and by script,** on a local copy with fictional data:
   - Residents: first visit and consent, household, I'm Safe, request help (with and without a photo, a pin, a
     profile), follow it, cancel it, centers, hotlines, alerts, language, no signal, server asleep.
   - Responders: sign in, list, claim, on the way, resolve, close, log a phone call, text back, merge, notes, no
     signal, only their own barangays.
   - Admins: dashboard, report, centers and supplies, wind signal, alerts, accounts, hotlines, barangays, text
     inbox, try a text, audit log.
   - SMS: every keyword in three languages, unreadable texts, retries, limits.
   - Each with empty, invalid and error cases.
3. **Reading the code, one area at a time, in parallel:** security and data access; requests, sync and figures; SMS;
   the offline web app; the staff screens; speed, dead code, setup and docs.
4. **Fixing.** Findings ranked below. Clear bugs: a failing test first, then the fix, then the full suite, one small
   commit each. Product decisions are listed as questions and not made.
5. **A fresh review** of the whole difference, then a last full run.

**Severity:** _Critical_ loses or leaks data, or stops a request for help. _High_ breaks a main flow or gives a wrong
answer that matters. _Medium_ is wrong in a less common case. _Low_ is small or cosmetic.
