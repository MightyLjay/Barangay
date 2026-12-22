import { expect, type Page } from '@playwright/test';
import { ADMIN, RESPONDER } from './accounts';

/** A short unique tag, so every test's data can be told apart in the shared database. */
export function uniqueTag(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}

/** Registers this browser as a resident: privacy notice, then name and barangay. */
export async function registerResident(page: Page, name: string, barangay = 'Poblacion') {
  await page.goto('/setup');
  await page.getByLabel('I have read this and I agree').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Barangay').selectOption({ label: barangay });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/**
 * Picks what kind of help is needed. The choices are cards with a visually hidden radio button
 * inside, so tap the card, as a person does.
 */
export async function chooseNeed(page: Page, need: string) {
  const radio = page.getByRole('radio', { name: new RegExp(`^${need}`) });
  await page.locator('label', { has: radio }).click();
  await expect(radio).toBeChecked();
}

/** From now on the server refuses everything this browser sends, for `reason`. */
export async function refuseOps(page: Page, reason: string) {
  await page.route('**/api/v1/sync/push', async (route) => {
    const { ops } = route.request().postDataJSON() as { ops: { opId: string }[] };
    const results = ops.map(({ opId }) => ({ opId, status: 'rejected', reason }));
    await route.fulfill({ json: { results, serverTime: new Date().toISOString() } });
  });
}

/** Signs in on the staff screens and waits for the request list. */
export async function signInStaff(page: Page, role: 'admin' | 'responder') {
  const account = role === 'admin' ? ADMIN : RESPONDER;
  await page.goto('/staff/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Help requests' })).toBeVisible();
}

/**
 * Waits until the service worker has cached the app (the app says so on screen; phones get the
 * shorter sentence).
 */
export async function waitUntilOfflineReady(page: Page) {
  await expect(
    page
      .getByText(
        /^Saved on this phone(\. The app now works without internet\.|: it now works offline\.)$/,
      )
      .filter({ visible: true }),
  ).toBeVisible({
    timeout: 30_000,
  });
}
