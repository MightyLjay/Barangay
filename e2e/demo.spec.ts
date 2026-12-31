import { expect, test } from '@playwright/test';
import { answerHelp, drawLettersWider, expectInSight, uniqueTag } from './helpers';

/**
 * The public demo exactly as it is online: its own build (portfolio page at "/", the app at
 * "/home") against an API in demo mode. What someone who gets the link does first.
 */
test('the portfolio page leads into the app, filled with the demo municipality', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/live from the demo as of/)).toBeVisible();
  await page.goto('/home');
  await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();
  await expect(page.getByText(/Fictional data for trying the app/)).toBeVisible();
});

test('one click opens the dashboard, with a few hours of activity on it', async ({ page }) => {
  await page.goto('/staff/login');
  await page.getByRole('button', { name: /Try as admin/ }).click();
  await expect(page).toHaveURL(/\/staff\/dashboard$/);
  await expect(page.getByText(/Demo Typhoon/).first()).toBeVisible();
  await page.goto('/staff');
  await expect(page.getByRole('heading', { name: 'Help requests' })).toBeVisible();
  await expect(page.getByText(/#1\d{3}/).first()).toBeVisible();
});

test('a visitor who finds the server asleep can use the demo at once', async ({
  page,
  context,
}) => {
  let asleep = true;
  await context.route('**/api/v1/**', (route) =>
    // What the host answers while it wakes the server.
    asleep ? route.fulfill({ status: 502, body: 'Bad Gateway' }) : route.continue(),
  );

  await page.goto('/home');
  await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();
  await expect(page.getByText(/Copy of the demo’s data/)).toBeVisible();

  // Asking for help works on the copy: the request waits on the phone.
  await page.goto('/help');
  await answerHelp(page, 'Rescue', { barangay: 'San Isidro', landmark: uniqueTag('Blue gate') });
  await page.getByRole('button', { name: 'Send request for help' }).click();
  await expect(page.getByText('No reference number yet')).toBeVisible();

  // The staff sign-in waits for the server instead of failing.
  const staff = await context.newPage();
  await staff.goto('/staff/login');
  await staff.getByRole('button', { name: /Try as admin/ }).click();
  await expect(staff.getByText(/Starting the demo server/)).toBeVisible();

  asleep = false;
  await expect(staff).toHaveURL(/\/staff\/dashboard$/, { timeout: 25_000 });
  await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 40_000 });
  await page.goto('/home');
  await expect(page.getByText(/As of /).first()).toBeVisible();
  await expect(page.getByText(/Copy of the demo’s data/)).toBeHidden();
});

for (const lang of ['en', 'tl']) {
  test(`strips above the questions never push the button under 911 (${lang})`, async ({
    page,
    context,
  }) => {
    await page.addInitScript((chosen) => localStorage.setItem('lang', chosen), lang);
    await context.route('**/api/v1/**', (route) => route.abort());
    const strip = page.getByText(/reach the server yet|maabot ang server/);
    const goOn = page.locator('main button[type=submit]');

    for (const [width, height] of [
      [320, 568],
      [360, 560],
      [375, 667],
      [390, 667],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/help');
      await drawLettersWider(page);
      const words = page.getByRole('complementary', { name: 'Demo' }).locator('p');
      expect((await words.boundingBox())!.height, 'the demo strip has one line').toBeLessThan(24);
      await expect(words.getByText('Demo', { exact: true })).toBeInViewport({ ratio: 1 });
      await page.locator('main button').first().click();
      for (const step of [2, 3, 4]) {
        await expect(page).toHaveURL(`/help?step=${step}`);
        await expect(strip).toBeVisible();
        await expectInSight(goOn);
        // The usual strip leaves the question whole, too.
        await expectInSight(page.locator('#question'));
        if (step === 3) await page.locator('main select').selectOption({ index: 1 });
        if (step < 4) await goOn.click();
      }
    }

    // More strips at once, or larger letters: the button still comes first.
    await page.setViewportSize({ width: 320, height: 568 });
    await strip.evaluate((element) => (element.style.minHeight = '9rem'));
    await expectInSight(goOn);
  });
}
