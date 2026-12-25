import { expect, test } from '@playwright/test';
import { chooseNeed, signInStaff, uniqueTag } from './helpers';

/**
 * The project's main promise, end to end: a resident asks for help, a responder in another
 * browser picks it up and updates it, and the resident's phone shows each step.
 */
test('a help request goes from a resident to a responder and the progress comes back', async ({
  browser,
}) => {
  const residentContext = await browser.newContext();
  const resident = await residentContext.newPage();
  const landmark = uniqueTag('Beside the blue chapel');

  // ── Resident: no registration needed, only the need and the barangay ──
  await resident.goto('/help');
  await chooseNeed(resident, 'Medical');
  await resident.getByLabel('Barangay').selectOption({ label: 'Poblacion' });
  await resident.getByLabel('Landmark or address').fill(landmark);
  await resident.getByRole('button', { name: 'Send request for help' }).click();

  await expect(resident).toHaveURL(/\/help\/[0-9a-f-]{36}$/);
  // The reference number is given by the server, so seeing it proves the request arrived.
  const refLine = resident.getByText(/Ref\. #\d+/).first();
  await expect(refLine).toBeVisible({ timeout: 20_000 });
  const ref = /#(\d+)/.exec((await refLine.textContent()) ?? '')![1]!;
  await expect(resident.getByText('Received — waiting for a responder')).toBeVisible();

  // ── Responder (covers Poblacion), in a separate browser ──
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await signInStaff(staff, 'responder');
  await staff.getByRole('link', { name: new RegExp(`#${ref}\\b`) }).click();
  await expect(staff.getByText(landmark)).toBeVisible();

  await staff.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(staff.getByRole('button', { name: 'On the way' })).toBeVisible();
  await staff.getByRole('button', { name: 'On the way' }).click();
  await expect(staff.getByRole('button', { name: 'Resolved' })).toBeVisible();

  // ── Resident sees the progress ──
  await expect(async () => {
    await resident.getByRole('button', { name: 'Check for updates' }).click();
    await expect(resident.getByText('Responders are on the way')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  // ── Responder resolves it; the resident's request closes ──
  await staff.getByRole('button', { name: 'Resolved' }).click();
  await expect(async () => {
    await resident.getByRole('button', { name: 'Check for updates' }).click({ timeout: 2_000 });
    await expect(resident.getByRole('button', { name: 'Check for updates' })).toBeHidden({
      timeout: 2_000,
    });
  }).toPass({ timeout: 20_000 });
  await expect(resident.getByText('Resolved').first()).toBeVisible();

  await residentContext.close();
  await staffContext.close();
});

test('a responder on another screen is told about a new request without touching anything', async ({
  browser,
}) => {
  test.setTimeout(90_000); // the list asks every 30 seconds
  const responderContext = await browser.newContext();
  const responder = await responderContext.newPage();
  await signInStaff(responder, 'responder');
  // The press that turns it on is also what lets the browser play it.
  await responder.getByRole('button', { name: 'Turn on sound' }).click();
  await expect(responder.getByText(/^A sound plays for each new request/)).toBeVisible();
  await responder.getByRole('link', { name: 'Dashboard' }).click();
  await expect(responder.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  const residentContext = await browser.newContext();
  const resident = await residentContext.newPage();
  const landmark = uniqueTag('Beside the water tank');
  await resident.goto('/help');
  await chooseNeed(resident, 'Medical');
  await resident.getByLabel('Barangay').selectOption({ label: 'Poblacion' });
  await resident.getByLabel('Landmark or address').fill(landmark);
  await resident.getByRole('button', { name: 'Send request for help' }).click();

  const news = responder.getByRole('alert');
  await expect(news).toHaveText('New request: Medical · Poblacion', { timeout: 45_000 });
  await expect(responder).toHaveTitle(/^\(\d+\) Responders · Project Barangay$/);
  await responder.getByRole('link', { name: /^Open #\d+$/ }).click();
  await expect(responder.getByText(landmark)).toBeVisible();
  await expect(news).toHaveCount(0);

  await residentContext.close();
  await responderContext.close();
});

test('a responder only sees requests from the barangays they cover', async ({ browser }) => {
  const residentContext = await browser.newContext();
  const resident = await residentContext.newPage();

  async function askForHelp(barangay: string, landmark: string) {
    await resident.goto('/help');
    await chooseNeed(resident, 'Food or water');
    await resident.getByLabel('Barangay').selectOption({ label: barangay });
    await resident.getByLabel('Landmark or address').fill(landmark);
    await resident.getByRole('button', { name: 'Send request for help' }).click();
    const refLine = resident.getByText(/Ref\. #\d+/).first();
    await expect(refLine).toBeVisible({ timeout: 20_000 });
    return /#(\d+)/.exec((await refLine.textContent()) ?? '')![1]!;
  }

  // Mabini is not one of the demo responder's barangays; Poblacion is. Checked by landmark, which
  // only that request's card shows (a reference number can also appear in another card's flags).
  const outsideLandmark = uniqueTag('Mabini covered walk');
  const insideLandmark = uniqueTag('Poblacion chapel');
  await askForHelp('Mabini', outsideLandmark);
  await askForHelp('Poblacion', insideLandmark);

  const responderContext = await browser.newContext();
  const responder = await responderContext.newPage();
  await signInStaff(responder, 'responder');
  // Wait until the list has loaded (the newer, covered request is on it), so the next check
  // can't pass just because nothing has arrived yet.
  await expect(responder.getByText(insideLandmark)).toBeVisible({ timeout: 20_000 });
  await expect(responder.getByText(outsideLandmark)).toHaveCount(0);

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signInStaff(admin, 'admin');
  await expect(admin.getByText(outsideLandmark)).toBeVisible({ timeout: 20_000 });

  await residentContext.close();
  await responderContext.close();
  await adminContext.close();
});
