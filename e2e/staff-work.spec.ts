import { expect, test, type Page } from '@playwright/test';
import { chooseNeed, expectInSight, signInStaff, uniqueTag } from './helpers';

/** The rest of a responder's and an admin's day: calls, doubles, centers and accounts. */

/** Logs a request taken by phone and returns its landmark, which only that request's card shows. */
async function logCall(page: Page, need: string, landmark: string, phone: string) {
  await page.goto('/staff/new');
  await chooseNeed(page, need);
  await page.getByLabel('Barangay').selectOption({ label: 'Poblacion' });
  await page.getByLabel('Landmark or address').fill(landmark);
  await page.getByLabel('Their mobile number').fill(phone);
  await page.getByRole('button', { name: 'Save request' }).click();
  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.getByText(landmark)).toBeVisible({ timeout: 20_000 });
}

test('a phone call is logged, noted and closed with a reason', async ({ page }) => {
  await signInStaff(page, 'responder');

  // Nothing filled in: the form says what is missing and saves nothing.
  await page.goto('/staff/new');
  await page.getByRole('button', { name: 'Save request' }).click();
  await expect(page.getByText('Choose what kind of help you need.')).toBeVisible();
  await expect(page.getByText('Choose your barangay.')).toBeVisible();
  await expect(page).toHaveURL(/\/staff\/new$/);

  const landmark = uniqueTag('Red gate, phoned in');
  await logCall(page, 'Other', landmark, '0917 555 0131');
  await page.getByText(landmark).click();
  await page.getByPlaceholder('What you found, what is needed next').fill('Needs a ladder');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByText('Needs a ladder')).toBeVisible();

  // Closing without helping needs a reason.
  await page.getByRole('button', { name: 'Close without help' }).click();
  await page.getByRole('button', { name: 'Close request' }).click();
  await expect(page.getByLabel(/Why is it closed/)).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel(/Why is it closed/).fill('The family found it was a false alarm');
  await page.getByRole('button', { name: 'Close request' }).click();
  await expect(page.getByText('The family found it was a false alarm').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close without help' })).toBeHidden();
});

test('a call logged without saying what is needed: the page goes there and says so', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signInStaff(page, 'responder');
  await page.goto('/staff/new');
  await page.getByRole('button', { name: 'Save request' }).click();
  const reason = page.getByText('Choose what kind of help you need.');
  await expectInSight(reason);
  await chooseNeed(page, 'Medical');
  await expect(reason).toBeHidden();
});

test('on a phone, an alert that was sent or withdrawn says so in sight', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signInStaff(page, 'admin');
  await page.goto('/staff/alerts');
  const message = uniqueTag('Boil your drinking water today.');
  await page.getByLabel('Message in English').fill(message);
  await page.getByLabel('Also send as a text message').uncheck();
  await page.getByRole('button', { name: 'Check before sending' }).click();
  await page.getByRole('button', { name: 'Send alert' }).click();
  await expectInSight(page.getByText('Alert sent.'));

  const alert = page.getByRole('listitem').filter({ hasText: message });
  await alert.getByRole('button', { name: 'Withdraw' }).click();
  await alert.getByRole('button', { name: 'Withdraw alert' }).click();
  await expectInSight(alert.getByText('Withdrawn'));
});

test('two reports of one emergency are merged into one', async ({ page }) => {
  await signInStaff(page, 'admin');
  const first = uniqueTag('Bridge, first call');
  const second = uniqueTag('Bridge, second call');
  // The same number twice within 30 minutes: the second is flagged, never merged by itself.
  await logCall(page, 'Rescue', first, '0917 555 0132');
  await logCall(page, 'Rescue', second, '0917 555 0132');

  await page.getByText(second).click();
  await page.getByRole('button', { name: /^Merge into #\d+/ }).click();
  await expect(page.getByRole('button', { name: /^Merge into #\d+/ })).toBeHidden();

  // The list now shows one emergency, not two.
  await page.goto('/staff');
  await expect(page.getByText(first)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(second)).toHaveCount(0);
});

test('a center marked full by a responder shows as full to residents', async ({
  page,
  browser,
}) => {
  await signInStaff(page, 'responder');
  await page.goto('/staff/centers');
  await page.getByRole('link', { name: /Edit.*Poblacion Elementary School/ }).click();

  await page.getByLabel('People there now').fill('-5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('People there now')).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('People there now').fill('287');
  await page.getByLabel('Status').selectOption({ label: 'Full' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/staff\/centers$/);

  const residentContext = await browser.newContext();
  const resident = await residentContext.newPage();
  await resident.goto('/centers');
  const card = resident.getByRole('listitem').filter({ hasText: 'Poblacion Elementary School' });
  await expect(card.getByText('287')).toBeVisible();
  // Phones and laptops each have their own label; one of them is on screen.
  await expect(card.getByText('Full', { exact: true }).filter({ visible: true })).toBeVisible();
  await residentContext.close();
});

test('an account made by the admin can sign in until it is deactivated', async ({
  page,
  browser,
}) => {
  const tag = Date.now().toString(36);
  const account = { name: `Tanod ${tag}`, email: `tanod-${tag}@e2e.test` };
  const password = `e2e-${tag}-not-real`;
  await signInStaff(page, 'admin');
  await page.goto('/staff/manage/users');
  await page.getByRole('button', { name: 'Add account' }).click();
  await page.getByLabel('Full name').fill(account.name);
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Password').fill(password);
  await page.getByLabel('Poblacion').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(account.email)).toBeVisible();

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto('/staff/login');
  await staff.getByLabel('Email').fill(account.email);
  await staff.getByLabel('Password').fill(password);
  await staff.getByRole('button', { name: 'Sign in' }).click();
  await expect(staff.getByRole('heading', { name: 'Help requests' })).toBeVisible();
  // A responder who types an admin address does not get the admin's screens.
  await staff.goto('/staff/manage/users');
  await expect(staff.getByRole('button', { name: 'Add account' })).toHaveCount(0);

  await page.getByRole('button', { name: `Edit ${account.name}` }).click();
  await page.getByLabel(/^Deactivate/).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(new RegExp(`${account.name}.*deactivated`, 'i'))).toBeVisible();

  // Their open session ends too, not only the next sign-in.
  await staff.goto('/staff');
  await expect(staff.getByRole('link', { name: 'Sign in again' })).toBeVisible({ timeout: 20_000 });
  await staffContext.close();
});
