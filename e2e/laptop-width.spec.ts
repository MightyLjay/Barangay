import { expect, test } from '@playwright/test';
import {
  drawLettersWider,
  expectNoSidewaysScroll,
  expectWordsInside,
  signInStaff,
} from './helpers';

// Test browsers hide the scroll bar. On a Windows laptop it takes about 15 px of the page, enough
// to push a full header over the edge.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const WIDTHS = [640, 768, 1024, 1280, 1344, 1360, 1366, 1440, 1536, 1920];

const SCREENS = [
  '/',
  '/centers',
  '/hotlines',
  '/me',
  '/staff',
  '/staff/new',
  '/staff/dashboard',
  '/staff/centers/new',
];

test('the main screens fit on tablets and laptops beside the scroll bar, in both languages', async ({
  page,
}) => {
  test.slow(); // sixteen screens at ten widths
  await signInStaff(page, 'admin');
  for (const lang of ['en', 'tl']) {
    await page.evaluate((chosen) => localStorage.setItem('lang', chosen), lang);
    for (const path of SCREENS) {
      await page.goto(path);
      await expect(page.locator('main h2').first()).toBeVisible();
      await drawLettersWider(page);
      // The bar also on a page too short to scroll.
      await page.evaluate(() => (document.documentElement.style.overflowY = 'scroll'));
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 700 });
        await expectNoSidewaysScroll(page, `${path} at ${width}, ${lang},`);
        await expectWordsInside(page, `${path} at ${width}, ${lang}`);
      }
      const bar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
      expect(bar, `${path} has a scroll bar`).toBeGreaterThan(0);
    }
  }
});
