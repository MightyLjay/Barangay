import { expect, test } from '@playwright/test';
import type { DashboardSummary } from '@barangay/shared';
import { expectNoSidewaysScroll, signInStaff, uniqueTag } from './helpers';

test('a HELP text from a basic phone becomes a help request with a reply', async ({ page }) => {
  await signInStaff(page, 'admin');
  await page.goto('/staff/manage/texts');

  // The simulator runs the text through the same code a text from the gateway phone goes through.
  const landmark = uniqueTag('near the rice mill');
  await page.getByLabel('From (mobile number)').fill('09175550101');
  await page.getByLabel('Text', { exact: true }).fill(`HELP RESCUE 4 San Isidro ${landmark}`);
  await page.getByRole('button', { name: 'Send test text' }).click();

  await expect(page.getByText('Handled as HELP.')).toBeVisible();
  // The simulator shows the reply that will be sent (the message log below repeats it).
  const reply = page.getByText(/^Received HELP #\d+/).first();
  await expect(reply).toBeVisible();
  const ref = /#(\d+)/.exec((await reply.textContent()) ?? '')![1]!;

  // The request is in the responders' list, marked as coming by SMS. A phone shows the requests
  // without scrolling.
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/staff');
  const lane = page.getByRole('region', { name: /^New/ });
  await expect(lane.getByRole('listitem').first()).toBeInViewport({ ratio: 0.9 });
  await page.getByRole('link', { name: new RegExp(`#${ref}\\b`) }).click();
  // The parser read the barangay and landmark, and the original text is kept with the request.
  await expect(page.getByText(`San Isidro — ${landmark}`)).toBeVisible();
  await expect(page.getByText(`SMS: HELP RESCUE 4 San Isidro ${landmark}`)).toBeVisible();
});

test('an alert written by the admin reaches residents', async ({ page, browser }) => {
  const message = uniqueTag('Covered court is FULL. Go to Poblacion Elementary School.');
  await signInStaff(page, 'admin');
  await page.goto('/staff/alerts');
  await page.getByLabel('Message in English').fill(message);
  await page.getByRole('button', { name: 'Check before sending' }).click();
  await page.getByRole('button', { name: 'Send alert' }).click();
  await expect(page.getByText(/^Alert sent\./)).toBeVisible();

  // A resident opening the app afterwards sees it on the home screen.
  const residentContext = await browser.newContext();
  const resident = await residentContext.newPage();
  await resident.goto('/');
  // It is on the first screen, and in full in the list that strip leads to.
  const strip = resident.getByRole('link', { name: message });
  await expect(strip).toBeInViewport();
  await strip.click();
  await expect(resident.getByRole('listitem').getByText(message)).toBeInViewport();
  await residentContext.close();
});

test('the dashboard counts what is in the database', async ({ page }) => {
  await signInStaff(page, 'admin');
  // The figures the server counted (dashboard.test.ts checks those) must be the ones on screen.
  const answer = page.waitForResponse((res) => res.url().includes('/dashboard/summary'));
  await page.goto('/staff/dashboard');
  const { helpRequests, checkIns } = (await (await answer).json()) as DashboardSummary;
  const { new: waiting, acknowledged, en_route: onTheWay } = helpRequests.byStatus;
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  for (const [label, count] of [
    ['Waiting for a responder', waiting],
    ['Open requests', waiting + acknowledged + onTheWay],
    ['People checked in', checkIns.safe + checkIns.evacuated],
  ] as const) {
    const tile = page.getByText(label, { exact: true }).first().locator('..');
    await expect(tile.getByText(String(count), { exact: true })).toBeVisible();
  }
  await expect(page.getByText(`Requests by status (${helpRequests.total} total)`)).toBeVisible();
});

test("the situation report's table by need counts only open requests as open", async ({ page }) => {
  await signInStaff(page, 'admin');
  // One open and one resolved request, so counting both would show.
  const refs: string[] = [];
  for (const from of ['09175550111', '09175550112']) {
    await page.goto('/staff/manage/texts');
    await page.getByLabel('From (mobile number)').fill(from);
    await page.getByLabel('Text', { exact: true }).fill('HELP FOOD 3 San Isidro');
    await page.getByRole('button', { name: 'Send test text' }).click();
    const reply = page.getByText(/^Received HELP #\d+/).first();
    await expect(reply).toBeVisible();
    refs.push(/#(\d+)/.exec((await reply.textContent()) ?? '')![1]!);
  }
  await page.goto('/staff');
  await page.getByRole('link', { name: new RegExp(`Food or water #${refs[1]}\\b`) }).click();
  await page.getByRole('button', { name: 'Mark on the way' }).click();
  await page.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(page.getByRole('button', { name: 'Mark resolved' })).toBeHidden();

  await page.goto('/staff/report');
  const stillOpen = page.getByText('Still open', { exact: true }).locator('..');
  await expect(async () => {
    const open = Number(/\d+/.exec(await stillOpen.innerText())?.[0]);
    const rows = page.getByRole('region', { name: 'Requests by need' }).getByRole('row');
    const cells = await rows.locator('td:nth-of-type(1)').allInnerTexts();
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.reduce((sum, cell) => sum + Number(cell), 0)).toBe(open);
  }).toPass({ timeout: 15_000 });
});

test('wrong passwords are refused', async ({ page }) => {
  await page.goto('/staff/login');
  await page.getByLabel('Email').fill('admin@e2e.test');
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/email or password/i)).toBeVisible();
  await expect(page).toHaveURL(/\/staff\/login$/);
});

test('a screen that did not download opens with "Try again", also on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  // In the seconds after a release a file may not be on the host yet: it answers "not found".
  const file = /\/assets\/staff-StaffApp-.*\.js$/;
  await page.route(file, (route) => route.fulfill({ status: 404, body: 'Not found' }));
  await page.goto('/staff/login');
  await expect(page.getByText(/^This part of the app did not download/)).toBeVisible();
  await page.unroute(file);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('the header says "Responders" in full on small phones, in both languages', async ({
  page,
}) => {
  await page.goto('/staff/login');
  const header = page.getByRole('banner');
  for (const [language, words] of [
    ['English', 'Responders'],
    ['Tagalog', 'Mga responder'],
  ] as const) {
    await header.getByRole('button', { name: language }).click();
    const title = header.getByText(words, { exact: true });
    for (const width of [430, 375, 360, 320]) {
      await page.setViewportSize({ width, height: 700 });
      const cut = await title.evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(cut, `${words} at ${width}`).toBeLessThanOrEqual(1);
      const right = await title.evaluate((element) => element.getBoundingClientRect().right);
      const toggle = (await header.getByRole('group').boundingBox())!;
      expect(right, `${words} at ${width}`).toBeLessThanOrEqual(toggle.x);
      await expectNoSidewaysScroll(page);
    }
  }
});
