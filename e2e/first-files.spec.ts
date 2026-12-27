import { expect, test, type Page } from '@playwright/test';

// In the seconds after a release the page can reach a phone before the files it asks for: the host
// answers "not found" (apps/web/hosting.ts). `public/first-files.js` asks again.
const STYLES = /\/assets\/index-[\w-]+\.css$/;
const SCRIPT = /\/assets\/index-[\w-]+\.js$/;

/** This file is "not found" the first `times` times; returns how often it was asked for. */
async function arrivesLate(page: Page, file: RegExp, times: number) {
  let asked = 0;
  await page.route(file, (route) =>
    ++asked > times ? route.continue() : route.fulfill({ status: 404, body: 'Not found' }),
  );
  return () => asked;
}

const font = (page: Page) => page.evaluate(() => getComputedStyle(document.body).fontFamily);

test('the design comes by itself when its file was not there yet, and typed words stay', async ({
  page,
}) => {
  const asked = await arrivesLate(page, STYLES, 2);
  await page.goto('/help');
  await page.getByRole('button', { name: /^Rescue/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Landmark or address').fill('beside the chapel');
  expect(await font(page)).not.toContain('Lexend');

  await expect.poll(() => font(page), { timeout: 10_000 }).toContain('Lexend');
  expect(asked()).toBe(3);
  await expect(page.getByLabel('Landmark or address')).toHaveValue('beside the chapel');
});

test('the app opens by itself when its script was not there yet', async ({ page }) => {
  await arrivesLate(page, SCRIPT, 2);
  await page.goto('/centers');
  await expect(page.getByRole('heading', { name: 'Evacuation centers' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page).toHaveURL(/\/centers$/);
});

test('it stops asking for a script that never comes', async ({ page }) => {
  await page.clock.install();
  const asked = await arrivesLate(page, SCRIPT, Infinity);
  await page.goto('/');
  for (let i = 1; i <= 8; i++) {
    await page.waitForLoadState('load');
    await page.clock.runFor(20_000);
    await page.waitForTimeout(150);
  }
  // The first visit and five more.
  expect(asked()).toBe(6);
});
