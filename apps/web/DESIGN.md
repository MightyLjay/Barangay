---
name: Project Barangay
description: Offline-first disaster response for Philippine barangays, painted like a covered court.
colors:
  help: '#c4221b'
  help-dark: '#a81a14'
  safe: '#0a7552'
  safe-dark: '#086045'
  safe-wash: '#e4f1eb'
  signal: '#ffc731'
  signal-wash: '#fff4d1'
  ink: '#13211c'
  ink-2: '#43524b'
  ink-soft: '#bccbc4'
  wash: '#f0f5f2'
  rule: '#d3ded8'
  white: '#ffffff'
  chart-acknowledged: '#8cc5ae'
  chart-resolved: '#93a59b'
  court-soft: '#d5eae1'
  map-boundary: '#7f978b'
  map-river: '#7dbda4'
typography:
  paint:
    fontFamily: "'Lexend', system-ui, sans-serif"
    fontSize: 'clamp(2.125rem, min(7.3dvh, 15.4vw), 3.5rem)'
    fontWeight: 700
    lineHeight: 0.96
    letterSpacing: '-0.035em'
  title:
    fontFamily: "'Lexend', system-ui, sans-serif"
    fontSize: 'clamp(1.25rem, 10vw, 2.5rem)'
    fontWeight: 700
    lineHeight: 1
    letterSpacing: '-0.035em'
  screen:
    fontFamily: "'Lexend', system-ui, sans-serif"
    fontSize: 'clamp(1.375rem, 10vw, 1.75rem); from 40rem wide clamp(1.75rem, 3vw, 2.5rem)'
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: '-0.03em'
  heading:
    fontFamily: "'Lexend', system-ui, sans-serif"
    fontSize: '1.375rem'
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: '-0.02em'
  body:
    fontFamily: "'Lexend', system-ui, sans-serif"
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "'Lexend', system-ui, sans-serif"
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.43
rounded:
  panel: '0.75rem'
  pill: '999px'
spacing:
  target: '2.75rem'
  zone-line: '6px'
  edge-phone: '1.25rem'
  edge-laptop: '3.5rem'
components:
  button-main:
    backgroundColor: '{colors.safe}'
    textColor: '{colors.white}'
    rounded: '{rounded.pill}'
    padding: '0 1.5rem'
    height: '3.25rem'
  button-main-hover:
    backgroundColor: '{colors.safe-dark}'
  button-outline:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.pill}'
    padding: '0 1.5rem'
    height: '3.25rem'
  button-help:
    backgroundColor: '{colors.help}'
    textColor: '{colors.white}'
    rounded: '{rounded.pill}'
    height: '4.25rem'
  choice-chosen:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
    rounded: '{rounded.pill}'
    height: '2.75rem'
  field:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    height: '3rem'
  staff-card:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    padding: '1.25rem'
---

# Design: the covered court

A barangay's covered court is where people go in a flood. The app is that court: flat painted zones that fill the whole
screen, white lines between them, and a circle in the middle that carries the typhoon's signal.

It is for ordinary people who are frightened, on a small phone, maybe in the dark. So each screen says one thing in very
large words, and the painted zone itself is the button.

## Paint: one job each

| Paint                               | Means                                                                             | Never                                          |
| ----------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------- |
| **Red** `help`                      | Asking for help, and 911                                                          | Errors, warnings, charts, "New" labels         |
| **Green** `safe`                    | Safe, open, the way forward: main buttons, links, "you are here"                  | A warning                                      |
| **Yellow** `signal`                 | Needs attention: a wind signal, an alert, a new request, no signal, a full center | Decoration                                     |
| **Ink** `ink`                       | Text, the demo's strip, the chosen tab                                            | Large zones, except the front page's last part |
| **White** and the pale floor `wash` | Where people read and type                                                        |                                                |

- Red under white is 5.9:1, green under white 5.7:1, ink on yellow 10.7:1. Yellow always carries ink, never white.
- Color is never the only sign: a zone's title says what its paint says, a status has its word, a map pin its shape
  (circle: request, square: center), a chart bar its number.
- A field with a mistake turns pale yellow, with a triangle and a sentence. It never turns red.
- Never a red cross: it is a protected emblem.
- `ink-soft` is for secondary text on ink only.

## Zones and lines

- `paintProps(paint)` in `src/components/Court.tsx` paints a zone and turns the header and the focus rings on it white.
  `CourtLines` draws the free-throw lane and the three-point arc faintly behind it. On a laptop's inner screens they
  keep to the lower part, clear of what is read.
- Zones meet at a white line of 6 px. No shadows, gradients, glass or colored side stripes.
- **Home:** the red half and the green half are each one link. The circle on the line shows the wind signal, or the open
  court's house when there is none.
- **A phone held sideways** (the `low:` variant) has no height to spare: two halves beside each other, and lower bars.
- **The smallest phones at the largest text** lay a page out as 240 px wide (`max-tiny:`): smaller labels, no name in
  the header, numbers under each other.
- **Other resident screens** are half a court: the title on its paint, the content on white. On a phone the paint is on
  top, from 1,024 px it stands on the left and stays there. It is held by its bottom edge, so a half that is taller than
  the window moves along until its end is in sight. In a low laptop window (the `short:` variant) the button for a
  request's next step comes before its progress.
- **Registering** from "I'm safe" keeps that title: who the person is, the privacy notice in three sentences with the
  whole of it one tap away, and nothing about the rest of the household yet.
- **Request help** is one question per screen, on red until there is something to type. The need is five rows that fill
  the screen, and one tap answers and goes on. In the other questions the button that goes on never leaves the screen:
  it stays above the 911 bar on phones and at the bottom on laptops, and the answers scroll away under it.
- **Staff** work on the pale floor beside a green side menu (a bottom bar on phones). Open requests stand in three lanes.
  One request is a painted zone, yellow until someone takes it and green after, with a single large next step. On a
  phone the requests start on the first screen: filters, sound, notifications and signing out are behind "Options".
- **Lists of places to go** (Settings, the five needs) are ruled rows on one white surface, never a grid of cards.
- **The front page** of the demo is the same court, with one request drawn across a map like a play.

## Type

**Lexend** everywhere, weights 400 to 700 in one 16 KB file, kept on the phone with the app. It was made to be easy to read.

- Sentence case. No capitals for effect, no small label above a heading.
- `text-paint` for the words on Home's halves, `text-title` for a screen's title, `text-screen` on staff screens,
  `text-heading` inside a screen. Sizes follow the screen's width and height, so Tagalog fits from 320 px.
- Body text is 18 px (`html` is 112.5%), secondary text 16 px. Letter spacing is never tighter than -0.04em.
- Numbers people act on are set large: 911, the signal, free spaces, the counts on the dashboard.

## Controls

- Buttons are pills at least 52 px high (48 px on staff screens). Green goes forward, the outlined one is the other
  choice, red only sends a request for help. One main button per screen.
- Everything that can be tapped is at least 44 px. Focus is an ink ring with a white halo; on paint and ink it turns white.
- Every dropdown has the app's own arrow (`select` in `src/index.css`).
- What the phone says about itself (no signal, something waiting, saved for offline) is one strip above the header, as
  short as it can be, and slimmer on a low phone screen. Every line of it pushes someone's next tap down: only what
  matters now shows while someone asks for help.
- Two or three choices sit side by side in one pill, the chosen one in ink.
- Lucide line icons next to words, never alone except the well-known ones (back, close, refresh), which have a spoken name.
  No emoji.
- 911 is on every screen: raised in the middle of the bottom menu on phones, a red button in the header on laptops, and
  "In danger now? Call 911" while asking for help.

## Movement

One authored moment: press a half of the court and it grows into the next screen (420 ms, `src/lib/courtTransition.ts`).
The front page draws its request across the map once. Everything else is a color change of 150 ms. With reduced motion,
or in a browser without view transitions, the next screen simply opens.

## Rules that decide arguments

1. Someone in danger comes first: the way to ask for help is the largest thing on Home.
2. One decision per screen for residents. Staff screens may be dense, but the most urgent request is on top.
3. Say what is true: saved, sent, seen, how old the information is, what is a demo. A step nobody has taken yet reads
   "Waiting to be seen", never "Seen". A button says what it does: "Mark resolved".
4. Every screen fills the screen, from 320 px to 1,920 px, in English and Tagalog, without sideways scrolling.
5. The house logo stays as it is.
6. No inline styles or scripts in the page (the Content Security Policy forbids them); fonts and icons come from the app.
