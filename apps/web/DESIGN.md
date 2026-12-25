---
name: Project Barangay
description: Offline-first disaster response for Philippine barangays, drawn as a typhoon bulletin.
colors:
  sea: '#1d5fa8'
  sea-ink: '#d6e4f5'
  land: '#dde3d3'
  land-edge: '#a9b49b'
  land-ink: '#46533b'
  boundary: '#7d8a70'
  ink: '#0e1b2c'
  ink-2: '#3a4a5e'
  ink-soft: '#b9c6d6'
  paper: '#f7f8fa'
  white: '#ffffff'
  amber: '#e2a23b'
  rule: '#c9d1db'
  signal-1: '#a9cbee'
  signal-2: '#2e6ab5'
  signal-3: '#0f3466'
  sea-wash: '#eaf1fa'
  help: '#b42318'
  help-dark: '#912018'
typography:
  display:
    fontFamily: "'Showcase Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: 'clamp(2.5rem, 1.25rem + 4.5vw, 4.25rem)'
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: '-0.005em'
  headline:
    fontFamily: "'Showcase Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: 'clamp(1.875rem, 1.1rem + 2.4vw, 3rem)'
    fontWeight: 700
    lineHeight: 1
  title:
    fontFamily: "'Showcase Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: '1.625rem'
    fontWeight: 700
    lineHeight: 1.1
  figure:
    fontFamily: "'Showcase Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: '1.3125rem'
    fontWeight: 600
    lineHeight: 1.2
    fontFeature: 'tnum'
  lead:
    fontFamily: "'Showcase Barlow', system-ui, sans-serif"
    fontSize: '1.125rem'
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "'Showcase Barlow', system-ui, sans-serif"
    fontSize: '1.0625rem'
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "'Showcase Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: '0.875rem'
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: '0.08em'
  place:
    fontFamily: "'Showcase Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: '0.8125rem'
    fontWeight: 600
    lineHeight: 1
    letterSpacing: '0.14em'
  app-display:
    fontFamily: "'Bulletin Condensed', 'Arial Narrow', sans-serif"
    fontSize: '2.5rem'
    fontWeight: 700
    lineHeight: 1
  app-headline:
    fontFamily: "'Bulletin Condensed', 'Arial Narrow', sans-serif"
    fontSize: '1.875rem'
    fontWeight: 700
    lineHeight: 1
  app-figure:
    fontFamily: "'Bulletin Condensed', 'Arial Narrow', sans-serif"
    fontSize: '1.5rem'
    fontWeight: 700
    lineHeight: 1
    fontFeature: 'tnum'
  app-label:
    fontFamily: "'Bulletin Condensed', 'Arial Narrow', sans-serif"
    fontSize: '0.875rem'
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: '0.08em'
  app-body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif"
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.5
rounded:
  chip: '3px'
  tag: '4px'
  control: '6px'
  panel: '8px'
  point: '50%'
  app-control: '0.375rem'
spacing:
  frame-pad: 'clamp(1rem, 4vw, 3rem)'
  frame-max: '90rem'
  section: 'clamp(3.5rem, 7vw, 6rem)'
  cell-block: '1.25rem'
  cell-gap: '1.5rem'
  target: '2.75rem'
  app-max: '72rem'
  app-phone-max: '36rem'
  app-pad: '1rem'
  app-pad-lg: '2rem'
components:
  button-primary:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0 1.25rem'
    height: '3rem'
  button-primary-hover:
    backgroundColor: '{colors.amber}'
    textColor: '{colors.ink}'
  button-quiet:
    textColor: '{colors.white}'
    rounded: '{rounded.control}'
    padding: '0 1.25rem'
    height: '3rem'
  button-ink:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
    rounded: '{rounded.control}'
    padding: '0 1.25rem'
    height: '3rem'
  signal-tag-1:
    backgroundColor: '{colors.signal-1}'
    textColor: '{colors.ink}'
    rounded: '{rounded.tag}'
    padding: '0.4375rem 0.625rem'
  signal-tag-2:
    backgroundColor: '{colors.signal-2}'
    textColor: '{colors.white}'
    rounded: '{rounded.tag}'
    padding: '0.4375rem 0.625rem'
  signal-tag-3:
    backgroundColor: '{colors.signal-3}'
    textColor: '{colors.white}'
    rounded: '{rounded.tag}'
    padding: '0.4375rem 0.625rem'
  track-point:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
    rounded: '{rounded.point}'
    size: '1.625rem'
  track-point-selected:
    backgroundColor: '{colors.amber}'
    textColor: '{colors.ink}'
  point-chip:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.chip}'
    padding: '0.3125rem 0.4375rem 0.375rem'
  point-chip-selected:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
  chart-title-box:
    backgroundColor: '{colors.sea}'
    textColor: '{colors.white}'
    rounded: '{rounded.tag}'
    padding: '0.5rem 0.75rem 0.5625rem'
  moment-inset:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    padding: '0.75rem 0.875rem 0.875rem'
  live-bulletin:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '1.5rem'
  full-flag:
    backgroundColor: '{colors.amber}'
    textColor: '{colors.ink}'
    rounded: '{rounded.chip}'
    padding: '0.1875rem 0.375rem'
  app-masthead:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
    padding: '0.625rem 1rem'
  app-nav-tab:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink-2}'
    typography: '{typography.app-body}'
    height: '3.5rem'
    padding: '0 0.625rem'
  app-nav-tab-active:
    textColor: '{colors.ink}'
  app-nav-tab-help:
    textColor: '{colors.help}'
  app-call-911:
    backgroundColor: '{colors.help}'
    textColor: '{colors.white}'
    rounded: '{rounded.app-control}'
    height: '2.75rem'
    padding: '0 1rem'
  app-call-911-hover:
    backgroundColor: '{colors.help-dark}'
  app-sticky-911:
    backgroundColor: '{colors.white}'
    textColor: '{colors.help}'
    rounded: '{rounded.app-control}'
    height: '3.75rem'
    padding: '0 1rem'
  app-action-help:
    backgroundColor: '{colors.help}'
    textColor: '{colors.white}'
    typography: '{typography.app-headline}'
    rounded: '{rounded.app-control}'
    height: '6rem'
    padding: '1rem'
  app-action-help-hover:
    backgroundColor: '{colors.help-dark}'
  app-action-safe:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    typography: '{typography.app-headline}'
    rounded: '{rounded.app-control}'
    height: '6rem'
    padding: '1rem'
  app-action-safe-hover:
    backgroundColor: '{colors.paper}'
  app-refresh-button:
    textColor: '{colors.white}'
    rounded: '{rounded.app-control}'
    height: '2.75rem'
    padding: '0 1rem'
  app-track-point:
    backgroundColor: '{colors.ink}'
    rounded: '{rounded.point}'
    size: '1.625rem'
  app-track-point-phone:
    size: '1.375rem'
  app-track-point-now:
    backgroundColor: '{colors.white}'
    rounded: '{rounded.point}'
  app-track-point-selected:
    backgroundColor: '{colors.amber}'
  app-track-panel:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.app-control}'
    padding: '1rem'
  app-kind-flag:
    backgroundColor: '{colors.amber}'
    textColor: '{colors.ink}'
    typography: '{typography.app-label}'
    rounded: '{rounded.chip}'
    padding: '0.125rem 0.375rem 0.0625rem'
  app-demo-flag:
    backgroundColor: '{colors.amber}'
    textColor: '{colors.ink}'
    typography: '{typography.app-label}'
    rounded: '{rounded.chip}'
    padding: '0.125rem 0.375rem'
  app-full-flag:
    backgroundColor: '{colors.amber}'
    textColor: '{colors.ink}'
    rounded: '{rounded.chip}'
    padding: '0.125rem 0.375rem 0.0625rem'
  app-notice-info:
    backgroundColor: '{colors.sea-wash}'
    textColor: '{colors.ink}'
    rounded: '{rounded.app-control}'
    padding: '0.75rem 1rem'
  app-notice-warning:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.app-control}'
    padding: '0.75rem 1rem'
  app-service-row:
    textColor: '{colors.ink}'
    height: '5rem'
    padding: '0.75rem 0'
  app-footer:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
    padding: '2rem 1rem'
---

# Design System: Project Barangay

This file covers the **visual design only**. The product and system design (roles, roadmap, database
schema, API, SMS commands, offline sync) is `docs/DESIGN.md` at the repository root, a different document.
Product context for interface work is `apps/web/PRODUCT.md`.

**Where this system applies.** Every screen, in four groups, each with its own files:

- **The portfolio page** (public demo only, at `/` with `VITE_SHOWCASE=true`): `src/showcase/Showcase.tsx`,
  `TrackChart.tsx`, `StageInset.tsx`, styled by `src/showcase/showcase.css` and `src/showcase/fonts.css`
  ("Showcase Barlow" / "Showcase Barlow Condensed", `--sc-*` custom properties). Sections and tokens without
  an `app-` prefix below describe this page.
- **The resident app's frame and Home** (every build): `src/components/Layout.tsx` (`ResidentFrame`),
  `DemoBanner`, `Alert`, `PwaStatus`, `SiteFooter`, `ServiceList`, `PrivacyChanged`, `ActionCard`,
  `AlertTrack`, `HomePanels`, and `src/pages/Home.tsx`, on the `chart` / `sea` / `paper` / `rule` /
  `signal-amber` tokens and `--font-display` ("Bulletin Condensed") in `src/index.css`. Shared helpers live in
  `src/components/bulletin.ts` (`BulletinContext`, `LABEL`, `TABLE_HEAD`). Tokens and components prefixed
  `app-` below describe these screens. The tokens `chart`, `chart-2`, `chart-soft` and `signal-amber` in
  `index.css` carry the same values as `ink`, `ink-2`, `ink-soft` and `amber` here.

- **Every other resident screen** (2026-12-10): Request Help, its status, I'm Safe, centers, hotlines, My
  information, setup, privacy, about and Not found, each opening with a sea title band
  (`src/components/ResidentPage.tsx`) over ruled content on paper; form pieces in `Field.tsx`,
  `HelpFields.tsx` and `ProfileForm.tsx`, center rows in `Facilities.tsx`, the request's progress in
  `RequestTrack.tsx`.

- **The staff and admin screens** (part 4, 2026-12-10): the same frame and tokens (`StaffFrame` in
  `Layout.tsx`, primitives in `src/staff/ui.tsx`), laid out as working screens; see "Staff Screens" below.

The older navy look is gone from every screen. Both frames set `BulletinContext`; shared components still
ask it, because the notice shown while a page loads can appear outside a frame.

## Overview

**Creative North Star: "The Typhoon Bulletin"**

The system reads like a PAGASA tropical cyclone bulletin, the document every Filipino already knows how to
read during a storm: a committed sea-blue chart field with pale land, a dated track, numbered signal tags,
issue-time stamps, and ruled tables with tabular figures, all on bulletin-paper white with near-black navy
ink. Information is presented the way a weather office presents it: plotted, timed, ruled and labelled, never
decorated.

Density is moderate and calm. Big condensed uppercase headlines carry the voice; everything else is plain
Barlow at reading size. Depth is almost absent: the page is flat paper, flat sea and flat ink bands, with one
floating panel (the moment's screen) lifted over the open sea. Motion happens once, when the track plots
itself point by point, and then the page is still.

The resident app wears the same world as a working screen. Home is today's bulletin for the resident's
barangay: an ink masthead, a full-width sea band where the emergency's start, each LGU alert and "now" sit as
dated points on a cased ink track with the chosen point's text in a white panel, then the actions and ruled
tables on paper, then an ink footer. Body text is the phone's own font (the 2G budget); only headings,
labels, stamps and big figures take the condensed face. Nothing moves on load; only state changes animate.

**Key Characteristics:**

- Three flat fields: paper (`paper`), sea (`sea`) with a hairline graticule, and ink bands (`ink`).
- Condensed uppercase display type over a plain sans body (Barlow on the portfolio, the system font in the
  app).
- Every time, count and figure in tabular numerals; every live number carries its own "as of" stamp.
- Tables with a 2px ink head rule and 1px hairline row rules instead of cards.
- Amber means "this one": the chosen point, a full center, hover on the portfolio's primary action, selected
  text, and (in the app) the DEMO flag.
- Red appears only in the house logo on the portfolio; in the app it stays reserved for Request Help, the
  resident's own open help requests, and 911.

## Colors

A cool, committed palette: one saturated sea blue, a near-black navy ink, a pale grey-green land, and a
single warm accent (amber) used sparingly.

### Primary

- **Bulletin Sea** (`sea`): the hero chart field, with a 6rem graticule of white lines at 7% opacity. Also
  the river on the land, outgoing text bubbles in the moment's screen, the live table's bar fill and the
  board list's icons.
- **Chart Ink** (`ink`): text on paper, the masthead and closing band, the track line, track points,
  evacuation-center marks, table head rules, the focus ring.

### Secondary

- **Signal Amber** (`amber`): the selected track point and its number in the readout and inset, the "full"
  flag on a center, the primary button's hover, and text selection. Always with `ink` text on it. In the
  app (`signal-amber`): the selected track point and its panel's kind flag, the FULL flag on a center, text
  selection, and the DEMO flag (a named exception: PRODUCT.md commits every demo screen to an amber "Demo ·
  fictional data" mark). Never a notice wash or a section background.
- **Request Help Red** (`help`, pressed `help-dark`): app only. Request Help (the solid action card and its
  menu tab), the resident's own open help requests (2px red outline rows), and 911 (the masthead's Call
  button, the phone's sticky strip, the 911 row in the hotlines table). Nowhere else.

### Tertiary

- **Signal ramp** (`signal-1`, `signal-2`, `signal-3`): one hue, light to dark, for the three connectivity
  signals. The worse the connection, the darker the tag. `signal-1` takes ink text; 2 and 3 take white.

### Neutral

- **Bulletin Paper** (`paper`): page background and the live bulletin card.
- **White** (`white`): the board section's background, buttons on the sea, point chips, the moment's inset,
  the white casing under the track.
- **Pale Land** (`land`) with **Land Edge** (`land-edge`), **Land Ink** (`land-ink`) for place names, and
  **Boundary** (`boundary`) for barangay borders, dash pattern `7 4 1.5 4`.
- **Sea Ink** (`sea-ink`): secondary text on the sea (lead, fine print, stamp, legend) and the live bar's
  empty track.
- **Ink 2** (`ink-2`): secondary text on paper and white (intros, column heads, quiet cells, notes).
- **Soft Ink** (`ink-soft`): secondary text on ink bands.
- **Rule** (`rule`): 1px hairlines between rows, sections and device frames; in the app also the
  centers table's empty space bar and the menu's and demo strip's bottom borders.
- **Sea Wash** (`sea-wash`): app only. The background of information and confirmation notices and the
  changed-privacy link, always with a 1px `sea` border at 40%.

### Named Rules

**The Red Is Not Ours Rule.** This world has no red of its own. The only red is the house logo's base line
(in `public/logo.svg`). In the app, red stays reserved for Request Help and 911 and never appears elsewhere,
and a red cross never appears anywhere.

**The Amber Means This One Rule.** Amber marks the one selected or exceptional item on screen (the chosen
point, a full center). It is never a background for a section, a notice wash, or a general accent color.
The app's DEMO flag is the one named exception.

**The Ramp Not Rainbow Rule.** Severity is shown with one blue hue stepping darker, never with a traffic-light
set of hues, and never by color alone: the tag text always says "Signal No. 1/2/3".

## Typography

**Display Font:** Barlow Condensed 600/700 (with Arial Narrow, sans-serif), self-hosted as "Showcase Barlow
Condensed".
**Body Font:** Barlow 400/500/600 (with system-ui, sans-serif), self-hosted as "Showcase Barlow".

**App Display Font:** Barlow Condensed 700 only, latin subset (~15 KB), self-hosted as "Bulletin
Condensed" (`src/fonts/fonts.css`, precached by the service worker), with Arial Narrow, sans-serif.
**App Body Font:** the phone's own font (`system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans',
sans-serif`) on an 18px root (`html { font-size: 112.5% }`, so the phone's font setting still scales it).

**Character:** A weather-office pairing. The condensed face does the bulletin's shouting in uppercase; the
regular Barlow keeps body text plain and readable in English and in longer Tagalog. The app keeps the
shouting face and hands the reading to the phone, so a resident on 2G downloads one small font file once.

### Hierarchy

- **Display** (700, `clamp(2.5rem, 1.25rem + 4.5vw, 4.25rem)`, 3.25rem at ≥80rem, 4rem at ≥90rem, line-height
  0.95, uppercase, balanced wrap): the hero headline only.
- **Headline** (700, `clamp(1.875rem, 1.1rem + 2.4vw, 3rem)`, line-height 1, uppercase, max 26ch): section
  titles.
- **Title** (700, 1.625rem, uppercase): the live bulletin's title. The chart's title box uses 700 at
  0.9375rem with 0.08em tracking.
- **Figure** (condensed 600, 1.3125rem, tabular): engineering readings in the readings table.
- **Lead** (400, 1.125rem, line-height 1.55, max 40rem): the hero lead and section intros.
- **Body** (400, 1.0625rem, line-height 1.6): everything else. Small text never goes below 0.75rem.
- **Label** (condensed 600, 0.875rem, 0.08em tracking, uppercase): table column heads, phone data labels,
  stamps, the stack line's label.
- **Place** (condensed 600, 0.8125rem, 0.14em tracking, uppercase, `land-ink`): place names on the land;
  0.6875rem and 0.08em on phones.

### App hierarchy (resident frame and Home)

- **App Display** (`app-display`; condensed 700, 1.5rem phones, 1.875rem from 40rem, 2.5rem from 64rem,
  line-height 1, uppercase, balanced wrap): the incident title in the sea band.
- **App Headline** (`app-headline`; condensed 700, 1.875rem, uppercase): section titles on Home and the
  action cards' titles ("Request Help", "I'm Safe").
- **App Figure** (`app-figure`; condensed 700, 1.5rem to 1.875rem, tabular): phone numbers in the hotlines
  table and footer, 911 in the masthead (1.25rem) and the sticky strip (1.875rem), track point times
  (0.875rem phones, 1.125rem from 40rem).
- **App Label** (`app-label`; condensed 700, 0.875rem, 0.08em tracking, uppercase): column heads, "as of"
  stamps, the panel's kind and time line, footer headings, the service list head. The masthead name uses
  the condensed face at 1rem (phones) / 1.5rem with 0.03em tracking.
- **App Body** (`app-body`; system font, 400, 1rem = 18px): everything else, semibold (600) for row titles
  and menu tabs, bold (700) for notice titles. The selected alert's text runs 1rem / 1.125rem / 1.25rem,
  semibold.

### Named Rules

**The One Condensed Weight Rule.** The app loads exactly one face file: Barlow Condensed 700, latin. Body
text never takes Barlow on resident screens; the portfolio keeps its full Barlow family.

**The Tabular Figures Rule.** Every time, count, ratio and measurement uses `font-variant-numeric:
tabular-nums`, so columns of numbers line up like a bulletin's.

**The Stamp Rule.** A live number never stands alone: it carries an "as of" time stamp in its own title box or
table head.

## Layout

- **Frame:** content width up to 90rem, centred, with side padding `clamp(1rem, 4vw, 3rem)`.
- **Rhythm:** sections have `clamp(3.5rem, 7vw, 6rem)` block padding and a 1px `rule` top border. The first
  section after the hero starts closer (`clamp(2rem, 3vw, 2.25rem)`) so its heading shows above the fold at
  1440×900 and 1280×800.
- **Order of fields:** ink masthead (min 3.75rem) → sea hero with the chart → paper and white sections → ink
  closing band → ink footer.
- **Hero:** one column on phones and tablets; from 80rem two columns, text `minmax(0, 21rem)` then the chart
  (28rem text column from 90rem).
- **Chart:** fixed 1000×700 drawing ratio; labels, markers and points are positioned as percentages of that
  drawing with classes (CSP forbids inline styles). From 48rem the chart's title box sits over the open sea at
  top left and every point shows its time and stage chip; on phones the title sits above the chart and a single
  readout at top right shows the chosen point. From 56.25rem the moment's inset floats over the sea at top
  right (`clamp(17.5rem, 38%, 21rem)` wide, never lower than point 1).
- **Board section:** two columns from 64rem (`1.1fr` / `1fr`, gap 4rem).
- **Tables:** below 48rem each row becomes a block, each cell under its column's name (from `data-label`);
  the live table puts each center's name on its own line with bar and count under it, every count in one
  9.5rem column so the bars compare.
- **Breakpoints in use:** 40rem, 48rem, 56.25rem, 64rem, 80rem, 90rem.

### App layout (resident frame and Home)

- **Frame width:** content up to `app-phone-max` (36rem) on phones and tablets, `app-max` (72rem) from
  64rem; side padding `app-pad` (1rem), `app-pad-lg` (2rem) from 64rem. Form routes (help, safe, setup, me,
  privacy) narrow to 48rem from 64rem so an 18px line stays under ~90 characters.
- **Order of fields:** white demo strip (demo only) → ink masthead → white menu (64rem and up) → notices →
  content on paper → ink footer → (below 64rem) the white sticky 911 strip.
- **Home:** the sea band spans the full width; inside it, the title and stamp sit over the track, and from
  64rem the panel takes a right column (`minmax(0, 25rem)`, gap 2.5rem). Below on paper, at gap 2rem (3rem
  from 64rem): open help requests, then Request Help and I'm Safe side by side from 48rem, then on phones a
  ruled list of links (centers, hotlines, My info) and from 64rem the centers and hotlines tables side by
  side (`7fr` / `5fr`, gap 3rem).
- **Track:** points sit in equal columns (2 to 7); the line runs from the first point's centre to the last's
  and a dashed line carries on from "now" to the band's edge. Phones show times only, and at 6+ points only
  the first and "now"; from 40rem every point shows its time and kind, and the day when it is not today.
- **Footer:** one column on phones; from 64rem three columns (`5fr` / `4fr` / `3fr`, gap 3rem).
- **Breakpoints in use:** 40rem (`sm`), 48rem (`md`), 64rem (`lg`).

### Phone layout (part 3)

- **Home on phones (below 48rem):** Request Help and I'm Safe come first, as two tiles side by side
  (`ActionCard compact`: at least 6rem high, a 2.5rem icon box with a chevron above the title in the
  condensed face at 1.5rem; the description is read out but not shown), then the bulletin band. From
  48rem the band leads and the full cards follow. Rule: Request Help's whole tile sits above the sticky 911
  strip on a first visit (with the "saved on this phone" notice) at 360×740 and 390×844, in English and
  Tagalog.
- **Masthead menu (below 64rem):** a 2.75rem menu button beside EN/TL (1px white/40 border) opens a white
  panel under the masthead with a 2px ink bottom rule: the resident screens plus About and Privacy as
  3.5rem rows with 2.5rem icon boxes (ink; Request Help red), the current one underlined in 3px. It closes
  on a choice, on Escape and on a new screen.
- **Demo strip on phones:** a short sentence ("Fictional data, reset every day.") with the No signal switch
  on the same row; the full sentence from 40rem (the sticky 911 strip already says "call 911").
- **First-visit notice on phones:** one short sentence and a 2.75rem close icon.
- **Short labels on phones:** "Centers" for the evacuation-center list tab.

## Elevation & Depth

Flat by default. Depth comes from field changes (paper, sea, ink), the white casing under the track, and
white rings around marks so they read on any field. There is exactly one lifted surface.

### Shadow Vocabulary

- **Floating panel** (`box-shadow: 0 12px 32px -10px rgb(14 27 44 / 0.5), 0 2px 6px rgb(14 27 44 / 0.18)`):
  the moment's inset over the sea. Nothing else floats.
- **Mark ring** (`box-shadow: 0 0 0 3px #fff` on points; `outline: 2px solid #fff` on center marks): a
  separation ring, not elevation.

### Named Rules

**The One Float Rule.** Only the moment's screen floats. Cards, tables and buttons are flat; use rules and
fields to separate things.

**The Flat App Rule.** The resident app has no shadows at all. The track panel is a flat white panel on the
sea; points separate from the track with a 3px white ring; notices and the I'm Safe card separate with
borders, not depth.

## Shapes

Mostly square-cornered and ruled. Corners are small and come in a short scale: 3px for chips, flags and the
readout; 4px for signal tags and the chart's title box; 6px for buttons, the language switch, the live card and
device frames; 8px for the floating inset. Track points and the selected number are circles. Evacuation
centers are 0.75rem solid ink squares with a white outline, as on a printed map. Lines carry meaning: 2px ink
for a table's head, 1px `rule` between rows, dashed `boundary` between barangays, a cased ink track (3px over
8px white).

The app uses the same language at its own scale: `app-control` (0.375rem, about 6.75px on the 18px root) for
buttons, action cards, notices, the track panel, the language switch and icon boxes; 3px for the amber flags
(kind, FULL, DEMO); circles for track points. The menu marks its current tab with a 3px bottom rule. The
app's track is the same cased line (3px ink over 8px white), with a 3px dashed white line (70%) ahead of
"now".

## Components

### Buttons

Plain, confident and large.

- **Shape:** gently rounded (6px), min height 3rem, 1.25rem side padding, 2px border, Barlow 600 at 1rem,
  optional Lucide icon at 1.25rem.
- **Primary (on the sea):** white with ink text; hover turns amber.
- **Quiet (on the sea):** transparent with a white border at 70%; hover full white border and a 12% white
  wash.
- **Ink (on paper):** ink with white text; hover a slightly lighter navy.
- **Focus (everywhere):** 3px ink outline, 2px offset, plus a 2px white ring, so it reads on sea, land, paper
  and ink.
- **Transitions:** background, border and color at 0.15s ease-out.

### Chips (signal tags, point chips, flags)

- **Signal tag:** condensed 700 uppercase at 0.9375rem, 0.06em tracking, 4px corners, filled from the signal
  ramp.
- **Point chip:** white, 3px corners, the time in condensed 700 tabular over the stage in Barlow 500 at
  0.75rem. The selected point's chip turns ink with white text.
- **Full flag:** amber, ink text, condensed 700 uppercase, beside a center's count.
- **Example tag:** 1px `rule` border, condensed 600 at 0.6875rem, marks the inset's screen as an example.

### Cards / Containers

- **Live bulletin:** `paper` card, 1px `rule` border, 6px corners, 1.5rem padding (1.25rem 1rem on phones);
  a 2px ink rule under its title and stamp; a ruled table of centers with an SVG bar (width set by SVG
  attributes, not styles) and tabular counts.
- **Moment's inset:** the floating panel (8px, white). Head: amber number circle, time and stage in condensed
  uppercase. Body: a miniature device frame (1px rule, 6px) showing that stage's real screen.

### Tables

The bulletin's main container. Full width, collapsed borders, 2px ink head rule, column heads in the Label
style, cells padded 1.25rem block and 1.5rem inline-end, 1px `rule` under each row, row headers in 600.

### Navigation

- **Masthead:** ink band, house logo at 2rem, product name in condensed 700 uppercase, a "Live demo" note
  after a hairline divider (hidden on phones).
- **Language switch:** EN / TL pressed-state buttons, each at least 2.75rem square, inside a 1px white border at
  35%; the pressed one is white with ink text.
- **Link:** white, 600, underlined on hover; on phones the GitHub link collapses to its icon with a
  screen-reader label.

### Track Chart (signature)

An SVG map of the fictional municipality on the sea: pale land with a 1.5px edge, a soft white shoal halo,
the river in `sea`, dashed barangay boundaries, evacuation-center squares with live counts, and the help
request's track entering from the east with the tropical-cyclone symbol. Five numbered points are a tabs
pattern controlling the inset's tabpanel; each point's hit area is 2.75rem, its dot 1.625rem (1.375rem on
phones). Hover scales the dot to 1.12; the selected dot turns amber at 1.25.

**Motion.** Inside `prefers-reduced-motion: no-preference` only: the track and its casing plot once with a
stroke-dash animation (2.4s, linear); the points pop in (0.5s, `cubic-bezier(0.16, 1, 0.3, 1)`) at delays
matched to track length (0.74s, 1.15s, 1.46s, 1.93s, 2.4s); dots change color in 0.2s and scale in 0.25s.
Under reduced motion everything is static. Nothing loops or bounces.

### App Frame (resident screens)

- **Demo strip** (demo builds only): white, 1px `rule` bottom border, the word DEMO on an amber 3px flag in
  the App Label style, then the "fictional data" sentence in `ink-2` at 0.875rem. At the right, the **No
  signal switch**: a 2.75rem button with a 2px `ink` border, a Lucide wifi-off icon and "Try with no
  signal" (0.875rem semibold; "No signal" on phones, where it drops to its own row under the sentence).
  While the signal is off it is filled `ink` with white text, a wifi icon and "Bring the signal back".
- **Masthead:** ink band; house logo at 2.25rem; product name in condensed uppercase; from 40rem the
  organization's name after a 1px white/25 divider in `ink-soft`. Right: the EN/TL switch (1px white/40
  border, 2.75rem targets, pressed = white) and, from 64rem, a red Call 911 button (2.75rem high, 911 in the
  condensed face, `help-dark` on hover).
- **Menu** (64rem and up): white bar with a 1px `rule` bottom border; tabs 3.5rem high in semibold body
  text, `ink-2` at rest, a `rule` underline on hover, `ink` text with a 3px `ink` underline when current.
  The Request Help tab is red with a Lucide life-buoy icon, a red/40 underline on hover and a red one when
  current.
- **Sticky 911 strip** (below 64rem): white with a 1px `rule` top border; a 3.75rem outlined red link (2px
  `help` border) with a round red phone badge, "Emergency hotline" in the App Label style, 911 in the
  condensed face at 1.875rem, and "Call". It never scrolls away.
- **Footer:** ink band; the organization in condensed uppercase at 1.5rem with the logo, a description in
  `ink-soft`; the text-message number as a condensed tabular figure; About / Privacy / Staff links, white,
  underlined at white/40 (full white on hover).

### App Notices

Full-bordered, 0.375rem corners, a 1.5rem Lucide icon, 1rem medium text, actions at the right.

- **Information / confirmation:** `sea-wash` with a 1px `sea` border at 40%; `sea` icon.
- **Warning / offline:** white with a 2px `ink` border; `ink` icon.
- **Notice buttons** (update the app, later, close): link-weight actions in `sea`, underlined.

No amber on any notice.

### App Action Cards

Large, high-contrast and impossible to miss: at least 6rem high (7rem from 64rem), 0.375rem corners, a
3.5rem icon box with a 2rem Lucide icon, the title in App Headline, a 1rem description, a chevron.

- **Request Help:** solid `help` red, white text, a white/15 icon box; `help-dark` on hover and press. The
  one solid red block on the screen.
- **I'm Safe:** white with a 2px `ink` border, an ink icon box; `paper` on hover and press.
- **Open help request rows** (above the cards when the resident has any): white, 2px `help` border, 4rem
  high, a red life-buoy icon, the request's title in bold and its status in `ink-2`; a faint red wash on
  hover.

### App Alert Track (signature, Home)

The bulletin band at the top of Home: a full-width sea field with the 6rem white graticule at 7%.

- **Head:** the incident's type and name in App Display, under it an "as of" stamp in `sea-ink` (with "From
  {organization}" from 40rem), and at the right a quiet Refresh button (2px white/70 border, white/12 wash
  on hover, icon only on phones, the icon spins only while refreshing and only without reduced motion).
- **Track:** a tablist of dated points (the emergency's start, each alert, and "now", when this phone last
  saved the information) on the cased ink line. Dots are 1.375rem on phones and 1.625rem from 40rem with a
  3px white ring: `ink` for past points; "now" white with a 5px `ink` border; the selected point `amber` at
  scale 1.25. Hover scales a dot to 1.1. Times in the condensed face, tabular; the kind and the day in
  `sea-ink` (white when selected). Arrow keys, Home and End move between points. Focus on the sea: the
  dot takes a white 3px outline at 3px offset (the ink ring would vanish on the sea).
- **Panel:** the tabpanel, a flat white panel with 0.375rem corners and 1rem padding (1.25rem from 64rem),
  newest alert by default. Its head line is an amber kind flag plus the time and "x minutes ago" in the App
  Label style; then the alert text (semibold) and who it is for in `ink-2`.
- **Wind signal:** for a typhoon with a PAGASA signal, the signal tag sits under the stamp (`WindSignalTag`:
  the ramp color for the signal, a Lucide wind icon, "Signal No. N" in the condensed face, and a 2px white
  ring so every step of the ramp reads on the sea). The staff dashboard's band shows the same tag.
- **Empty states:** with fewer than two points the band holds only the title and stamp ("No emergency right
  now" and the hint).
- **Motion:** none on load. Only state changes: dot color and scale in 0.2s ease-out.

### App Tables and Lists (Home)

- **Centers table** (64rem and up): title in App Headline with an "as of" stamp opposite in App Label;
  `TABLE_HEAD` (2px `ink` rule, App Label column heads in `ink-2`); 1px `rule` rows; the center's name in
  semibold with its barangay under it; a tabular "people / capacity" over a 6px SVG space bar (track `rule`,
  fill `sea`, `ink` when full; width set by SVG attributes); status in plain text, or the amber FULL flag.
  Up to four centers, those with space first.
- **Hotlines table:** the same head; each number a 2.75rem link in the condensed face at 1.5rem, tabular,
  with a phone icon; 911 first and in `help` red, the LGU's own numbers in `ink`.
- **"See all" links:** `sea`, semibold, underlined on hover, with a chevron.
- **Service list** (phones): an App Label head over a 2px `ink` rule, 5rem rows divided by 1px `rule`, each
  with a 3rem ink icon box, a semibold 1.125rem title and an `ink-2` description; white on hover.

### App Screens (every resident screen but Home)

- **Title band** (`ResidentPage`): the sea with its graticule, full width. Back (white, semibold, arrow) at
  the top left; the title in App Display (1.75rem phones, 1.875rem from 40rem, 2.5rem from 64rem); under it
  an "as of" stamp or a one-line intro in `sea-ink`; a quiet sea button (Refresh) opposite. A band may add
  a row of **readings** (`BandFigure`: a condensed tabular figure at 1.75rem/2.25rem over an App Label in
  `sea-ink`, divided by white/25 hairlines), as Centers does (centers open, people in centers, spaces
  left) and setup does for its two steps.
- **Content:** on paper, under the band, up to 72rem; forms read in 48rem with a 19rem side panel on
  laptops (Request Help's "What happens next").
- **Sections:** titles in the condensed face at 1.5rem, uppercase; parts of a form open with a 1px `rule`;
  the closing action sits under a 2px `ink` rule.
- **Ruled lists** instead of cards: centers and relief points (2px ink head rule with column heads on
  laptops, 1px rows, tabular counts over a 6px space bar, the amber FULL flag, Directions in ink and Call
  outlined, a fixed 15rem actions column so heads and rows align); hotlines (numbers in the condensed face
  at 1.75rem beside a round ink phone badge, 911's in red); "while you wait" tips numbered in `ink-2`;
  details and the privacy notice as label/value rows (App Label term, body value).
- **Choice tiles** (help type, where you are): white, 2px `rule` border (`ink-2` on hover), a 2.75rem icon
  box on `paper`; chosen, the border and box take ink, or Request Help's red for the help type.
- **Fields:** white, 1px `ink-2`/60 border, 3rem high; invalid takes a 2px ink border and a bold ink
  message with a warning icon (no amber, no red).
- **Main actions:** Request Help's send is solid red with its label in the condensed face, uppercase
  (4rem, 4.5rem on laptops); I'm Safe's send is the same in ink; other actions are ink or outlined ink.
- **Request track** (`RequestTrack`, on the help status band): saved, sent, seen, on the way, resolved
  (or saved, sent, cancelled) as points on the cased ink line; done points ink, the step it is waiting on
  amber at 1.25, steps to come open rings on a dashed white line; short labels and times under each point.
  The headline state (white, bold, with its icon) sits above the track.

### Staff Screens (part 4)

- **Frame:** the residents' ink masthead with "Responders" after the divider, then the white menu bar
  (Requests, Dashboard, Centers, Alerts, Settings) with the 3px ink underline; the sticky 911 strip on
  phones. The demo strip, masthead, menu, notices and strip are hidden in print.
- **Primitives** (`staff/ui.tsx`): ink and outlined-ink buttons, sea links, flat white panels with a 1px
  `rule` border, titles in the condensed face over a 2px ink rule.
- **Status ramp:** request statuses use one hue, darker the more a request needs someone: new `signal-3`,
  acknowledged `signal-2`, on the way `signal-1` (ink text), resolved white with an `ink-2` border, closed
  `paper`; condensed uppercase labels. Chart bars and map pins use the same ramp (`dashboard/colors.ts`);
  evacuation centers on the map are ink squares, amber when full.
- **New request band:** under the menu bar on every staff screen, sticky, `signal-3` like the "New" label: the
  need's icon, one bold line, a white button that opens the request and an outlined one for the sound. It never
  moves the focus and is hidden in print.
- **Switches** (Sound, Notifications above the request list): the label, then a 2.5rem track with a 2px `ink` border,
  white with an ink knob when off, ink with a white knob when on, at least 2.75rem high to press. The icons are left out on
  phones, so both fit on one line at 375 px; on narrower ones they take two in Tagalog. Under them, one short line per switch that says what to expect.
- **Notification icon** (`public/badge-96x96.png`): the house with the check cut out, white on nothing, because phones
  use only its shape.
- **Dashboard:** a sea band with the incident as the title (the screen's name read out first), the "as
  of" stamp, Situation report and Refresh as sea buttons, and four readings (waiting, open, checked in, in
  centers with a white bar). Below on paper: attention line, status split and needs side by side, the map,
  the barangay table and the centers list, each under a condensed title on a 2px ink rule.
- **Request page:** a sea band with the type, reference and status, the request's track (received, seen,
  on the way, resolved) and the next step as the white primary button (amber on hover) with the step after
  it as a quiet sea button. Below: who and where as label/value rows, closing and notes; beside them the
  text thread (the person's texts in white bubbles on the left, replies in `sea` on the right, a reply box
  with a character count) and the history.
- **Situation report** (`/staff/report`): a printable page of ruled sections: the report's head (LGU,
  incident, period, "as of", who prepared it), six readings, requests per hour (sea bars with the open
  backlog as an ink line, SVG), time until a responder answered (sea bars, "not yet seen" amber), tables
  by barangay and by need, and centers with their space bars and any supplies low or out. Prints on A4 at
  75% type with the app's frame hidden.

### App Motion

Resident screens are working screens: nothing animates on load or in a loop. State changes only: colors at
0.15s ease-out (buttons, tabs, rows, links), track dots' color and scale at 0.2s ease-out. The portfolio
page keeps its once-only track plotting.

## Do's and Don'ts

### Do:

- **Do** use `ink` text on `amber`, `white` and `signal-1`; use `white` text on `sea`, `ink`, `signal-2` and
  `signal-3`; use `sea-ink` for secondary text on the sea and `ink-soft` on ink.
- **Do** set every time, count and figure in tabular numerals and stamp every live number with its "as of"
  time.
- **Do** separate content with ruled tables (2px ink head, 1px `rule` rows) and field changes, not cards and
  shadows.
- **Do** keep every touch target at least 2.75rem (44px); buttons are 3rem high.
- **Do** use Lucide line icons at 1.25rem (1rem small), aligned with the text.
- **Do** position chart overlays with classes and size bars with SVG attributes; the CSP forbids inline styles
  and scripts.
- **Do** put every string in the i18n JSON in English and Tagalog, and check layouts with the longer Tagalog.
- **Do** keep the portfolio's files named `showcase-*` and out of the service-worker precache, so the
  resident app's 2G payload does not grow. The app's only font file is the precached Barlow Condensed 700
  latin subset.
- **Do** keep motion inside `prefers-reduced-motion: no-preference`, linear for plotting and ease-out for
  state, played once.
- **Do** set resident body text in the phone's own font at the 18px root; use the condensed face only for
  headings, labels, stamps and big figures.
- **Do** use the `.bulletin` focus ring on resident screens (3px `ink` outline, 2px offset, 2px white halo),
  and a white outline where the focused thing sits on the sea.

### Don't:

- **Don't** use red anywhere except the house logo, Request Help (and the resident's open help requests)
  and 911, and never draw a red cross.
- **Don't** use amber as a section background, a notice wash or a general accent; it marks the one chosen or
  full item (and, in the app, the DEMO flag).
- **Don't** animate anything on load on a resident screen; the plotting motion belongs to the portfolio.
- **Don't** add section numbers: they read as the same numbering as "Signal No. 1–3".
- **Don't** put a small uppercase label above a headline as an eyebrow; the Label style is for column heads,
  data labels and stamps.
- **Don't** use emoji, icon fonts or text glyphs as icons.
- **Don't** add shadows to cards, tables or buttons; only the moment's screen floats.
- **Don't** auto-reload the page or loop an animation.
- **Don't** replace the house logo or restyle it; it is the one binding brand asset.
