import { expect, test } from '@playwright/test';
import { answerHelp, signInStaff, uniqueTag, waitUntilOfflineReady } from './helpers';

/**
 * The reason the project exists: a phone with no signal. The app must open, show what it
 * downloaded earlier, keep a help request safe on the phone, and send it by itself when the
 * signal comes back.
 */
test('with no signal the app opens, keeps a help request, and sends it when signal returns', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();
  await waitUntilOfflineReady(page);

  // ── Signal lost: reload and use the app from the phone's own copy ──
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('No connection. The app still works offline.')).toBeVisible();
  await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();

  await page.goto('/centers');
  await expect(page.getByText('Poblacion Elementary School').first()).toBeVisible();

  const landmark = uniqueTag('Second floor, green gate');
  await page.goto('/help');
  await answerHelp(page, 'Rescue', { barangay: 'Santa Cruz', landmark });
  await page.getByRole('button', { name: 'Send request for help' }).click();

  await expect(page).toHaveURL(/\/help\/[0-9a-f-]{36}$/);
  await expect(page.getByText('No reference number yet')).toBeVisible();
  await expect(page.getByText(/No signal · 1 not sent yet/)).toBeVisible();

  // ── Signal back: the phone sends it without the person doing anything ──
  await context.setOffline(false);
  await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/waiting for signal/)).toBeHidden();
});

test('a responder who loses the signal on the first day still opens the request list', async ({
  page,
  context,
}) => {
  await signInStaff(page, 'responder');
  await expect(page.getByRole('heading', { name: 'Help requests' })).toBeVisible();
  await waitUntilOfflineReady(page);
  // Nobody opens it a second time while there is a signal.
  await expect
    .poll(() =>
      page.evaluate(async () => (await (await caches.open('staff-screens')).keys()).length),
    )
    .toBeGreaterThan(0);

  await context.setOffline(true);
  await page.goto('/staff');
  await expect(page.getByRole('heading', { name: 'Help requests' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Open/ })).toBeVisible();
});
