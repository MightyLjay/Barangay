// `npm run screenshots`: retakes the README pictures from the demo running on this computer.
// Start it first with `npm run demo -- api preview`: the demo API plus the production build on
// :4174, whose service worker makes the no-signal picture real. Another address: `-- http://…`.
// Uses the Chrome installed on this computer; nothing is downloaded.
import { mkdirSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:4174';
const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

// ── Laptop: residents' home, then the staff side ──
const laptop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const desk = await laptop.newPage();
// The demo build: "/" is the portfolio page. Its numbers come live from the demo.
await desk.goto(BASE);
await desk.getByText(/live from the demo as of/).waitFor();
await desk.waitForTimeout(3200); // the request is drawn across the map, point by point
await shot(desk, 'portfolio-laptop');

// The court: the two halves, the wind signal in the middle, and the latest alert.
await desk.goto(`${BASE}/home`);
await desk
  .getByText(/nearest open evacuation center now/)
  .filter({ visible: true })
  .first()
  .waitFor();
await shot(desk, 'home-laptop');

// Evacuation centers: how many are open, space bars and relief supply levels.
await desk.goto(`${BASE}/centers`);
await desk.getByText('Centers open').waitFor();
await desk.setViewportSize({ width: 1280, height: 1000 });
await shot(desk, 'centers-laptop');
await desk.setViewportSize({ width: 1280, height: 800 });

await desk.goto(`${BASE}/staff/login`);
await desk.getByRole('button', { name: /Try as admin/ }).click();
await desk.getByRole('heading', { name: /Dashboard/ }).waitFor();
await desk.locator('.leaflet-tile-loaded').first().waitFor();
await desk.setViewportSize({ width: 1280, height: 1100 });
await desk.waitForTimeout(1000); // map tiles
await shot(desk, 'staff-dashboard');

// The printable situation report.
await desk.goto(`${BASE}/staff/report`);
await desk.getByText('Requests per hour').waitFor();
await desk.waitForTimeout(500);
await shot(desk, 'staff-report');

await desk.setViewportSize({ width: 1280, height: 800 });
await desk.goto(`${BASE}/staff`);
await desk.getByRole('heading', { name: 'Help requests' }).waitFor();
await shot(desk, 'staff-requests');
// The request that came in by text: its track, the next step, and the text conversation.
await desk.getByText('Unverified sender').first().click();
await desk.getByRole('heading', { name: 'History' }).waitFor();
await desk
  .getByText(/^Received HELP #\d+/)
  .first()
  .waitFor();
await desk.setViewportSize({ width: 1280, height: 1000 });
await shot(desk, 'staff-request');
await desk.setViewportSize({ width: 1280, height: 800 });

// The text simulator: the whole card, from the text typed in to the reply the server wrote.
// (A tall window, so the header doesn't lie over it.)
await desk.setViewportSize({ width: 1280, height: 1600 });
await desk.goto(`${BASE}/staff/manage/texts`);
await desk.getByLabel('From (mobile number)').fill('09170000300');
await desk.getByLabel('Text', { exact: true }).fill('EVAC Poblacion');
await desk.getByRole('button', { name: 'Send test text' }).click();
await desk.getByText('Reply that will be sent:').waitFor();
await desk
  .locator('section[aria-labelledby="sim-heading"]')
  .screenshot({ path: `${OUT}/sms-simulator.png` });
await laptop.close();

// ── Phone: home, Request Help, its progress, and no signal ──
const phone = await browser.newContext({ ...devices['Pixel 7'] });
const mobile = await phone.newPage();
await mobile.goto(`${BASE}/home`);
await mobile
  .getByText(/nearest open evacuation center now/)
  .filter({ visible: true })
  .first()
  .waitFor();
// The first visit saves the app on the phone; close that one-time notice before the picture.
await mobile.getByText('Saved on this phone: it now works offline.').waitFor();
await mobile.getByRole('button', { name: 'Close', exact: true }).click();
await shot(mobile, 'home-phone');

const next = () => mobile.getByRole('button', { name: 'Next' }).click();
async function askForHelp(need, barangay, landmark, picture) {
  await mobile.goto(`${BASE}/help`);
  const row = mobile.getByRole('button', { name: new RegExp(`^${need}`) });
  await row.waitFor();
  if (picture) await shot(mobile, 'help-need-phone');
  await row.click();
  await next();
  await mobile.getByLabel('Barangay').selectOption({ label: barangay });
  await mobile.getByLabel('Landmark or address').fill(landmark);
  if (picture) await shot(mobile, 'help-where-phone');
  await next();
  await mobile.getByRole('button', { name: 'Send request for help' }).click();
}

await askForHelp('Rescue', 'San Isidro', 'Green gate beside the bakery', true);
await mobile
  .getByText(/Ref\. #\d+/)
  .first()
  .waitFor();
await shot(mobile, 'help-status-phone');

// No signal at all: the app opens from the phone's own copy and keeps the request safe…
await phone.setOffline(true);
await askForHelp('Medical', 'Poblacion', 'Blue house behind the chapel');
await mobile.getByText('No reference number yet').waitFor();
await shot(mobile, 'offline-phone');
// …and sends it by itself when the signal returns.
await phone.setOffline(false);
await mobile
  .getByText(/Ref\. #\d+/)
  .first()
  .waitFor({ timeout: 30_000 });
await phone.close();

await browser.close();
console.log(`Saved to ${OUT}/`);
