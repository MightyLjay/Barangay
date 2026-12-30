import { expect, test, type Page } from '@playwright/test';
import en from '../apps/web/src/i18n/en.json' with { type: 'json' };
import tl from '../apps/web/src/i18n/tl.json' with { type: 'json' };
import { expectNoSidewaysScroll } from './helpers';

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

test('while the script is still on its way, the page says so and 911 can be called', async ({
  page,
}) => {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(SCRIPT, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto('/centers', { waitUntil: 'commit' });
  const call = page.locator('a[href="tel:911"]');
  await expect(call).toHaveCount(1);
  for (const lang of [en, tl]) {
    await expect(call).toContainText(lang.help.dangerCall);
    await expect(page.locator('#root')).toContainText(lang.pwa.loading);
  }
  for (const width of [280, 375, 1366]) {
    await page.setViewportSize({ width, height: 640 });
    await expect(call).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page, `the start page at ${width}`);
  }
  arrive();
  await expect(page.getByRole('heading', { name: 'Evacuation centers' })).toBeVisible();
  await expect(page.getByText(tl.pwa.loading)).toHaveCount(0);
});
