import { expect, test } from '@playwright/test';
import { chooseNeed, refuseOps, registerResident, signInStaff, uniqueTag } from './helpers';

test.describe('resident', () => {
  test('home, centers and hotlines show the LGU data from the server', async ({ page }) => {
    await page.goto('/');
    // The demo organization's active emergency, read from the database through /bootstrap.
    await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();

    await page.goto('/centers');
    await expect(page.getByRole('heading', { name: 'Evacuation Centers' })).toBeVisible();
    for (const name of ['Poblacion Elementary School', 'San Isidro Covered Court']) {
      await expect(page.getByText(name).first()).toBeVisible();
    }

    await page.goto('/hotlines');
    await expect(page.getByRole('link', { name: /911/ }).first()).toBeVisible();
  });

  test('registers once, then marks the household safe', async ({ page }) => {
    const name = uniqueTag('Safe Resident');
    await registerResident(page, name, 'San Isidro');

    await page.goto('/safe');
    await expect(page.getByLabel(`You (${name})`)).toBeChecked();
    await page.getByLabel('At home or another safe place').check();
    await page.getByRole('button', { name: 'Send: we are safe' }).click();

    // "Sent" only appears after the server accepted it (otherwise it says it is saved on the phone).
    await expect(page.getByText('Sent to your barangay')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Tell your family' })).toBeVisible();
  });

  test('switches the whole interface to Tagalog and remembers it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Tagalog' }).click();
    await expect(page.getByRole('heading', { name: 'Ano ang kailangan mo?' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ano ang kailangan mo?' })).toBeVisible();
  });

  test('keeps the barangay chosen by hand while the phone looks for its location', async ({
    page,
  }) => {
    // The phone answers only when the test says so; the spot is nearest to another barangay.
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (found) => {
        addEventListener('position-found', () =>
          found({
            coords: { latitude: 14.5995, longitude: 120.9842, accuracy: 20 },
          } as GeolocationPosition),
        );
      };
    });
    await page.goto('/help');
    await page.getByRole('button', { name: 'Add my location (GPS)' }).click();
    await page.getByLabel('Barangay').selectOption({ label: 'Santa Cruz' });
    await page.evaluate(() => dispatchEvent(new Event('position-found')));
    await expect(page.getByText('Location added')).toBeVisible();
    await expect(page.getByLabel('Barangay').locator('option:checked')).toHaveText('Santa Cruz');
  });

  test('cancels a request they no longer need, and responders see it closed', async ({
    page,
    browser,
  }) => {
    const landmark = uniqueTag('Green gate');
    await page.goto('/help');
    await chooseNeed(page, 'Shelter');
    await page.getByLabel('Barangay').selectOption({ label: 'Poblacion' });
    await page.getByLabel('Landmark or address').fill(landmark);
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });

    // Saying no keeps the request; saying yes cancels it.
    await page.getByRole('button', { name: 'We no longer need help' }).click();
    await page.getByRole('button', { name: 'No, keep it' }).click();
    await expect(page.getByText('Received — waiting for a responder')).toBeVisible();
    await page.getByRole('button', { name: 'We no longer need help' }).click();
    await page.getByRole('button', { name: 'Yes, cancel the request' }).click();
    await expect(page.getByText('Cancelled').first()).toBeVisible();

    const staffContext = await browser.newContext();
    const staff = await staffContext.newPage();
    await signInStaff(staff, 'admin');
    await staff.getByRole('tab', { name: /^Closed/ }).click();
    await expect(staff.getByText(landmark)).toBeVisible({ timeout: 20_000 });
    await staffContext.close();
  });

  test('a refused request stays in sight on Home, with other ways to get help', async ({
    page,
  }) => {
    await page.route('**/api/v1/bootstrap', async (route) => {
      const data = await (await route.fetch()).json();
      await route.fulfill({ json: { ...data, org: { ...data.org, smsNumber: '09170000000' } } });
    });
    await refuseOps(page, 'invalid');
    await page.goto('/help');
    await chooseNeed(page, 'Rescue');
    await page.getByLabel('Barangay').selectOption({ label: 'Poblacion' });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText('Not accepted by the system')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Send by SMS instead' })).toBeVisible();

    await page.getByRole('link', { name: 'Back' }).click();
    const card = page.getByRole('link', { name: /^Your request: Rescue/ });
    await expect(card).toContainText('Please call your barangay or 911 directly.');
    // It is not open: asking again is what they should do, without a warning about a first one.
    await page.goto('/help');
    await chooseNeed(page, 'Rescue');
    await expect(page.getByText('You already asked for Rescue')).toBeHidden();
  });

  test('removes everything they gave, on the phone and on the server', async ({ page }) => {
    const name = uniqueTag('Leaving Resident');
    await registerResident(page, name);
    // Wait for the server to have it, so the removal has something to remove there.
    await expect(async () => {
      await page.goto('/me');
      await expect(page.getByLabel('Your name')).toHaveValue(name, { timeout: 1_000 });
    }).toPass();

    const erased = page.waitForResponse(
      (response) => response.request().method() === 'DELETE' && response.url().includes('/me'),
    );
    await page.getByRole('button', { name: 'Remove my information' }).click();
    await page.getByRole('button', { name: 'Yes, remove everything' }).click();
    expect((await erased).ok()).toBe(true);
    await expect(page.getByText('Your information has been removed.')).toBeVisible();

    // The phone has forgotten them: the profile page asks for consent again.
    await page.goto('/me');
    await expect(page.getByLabel('I have read this and I agree')).toBeVisible();
  });
});
