import { expect, test } from '@playwright/test';
import { drawLettersWider, expectNoSidewaysScroll, signInStaff } from './helpers';

// Test browsers hide the scroll bar. On a Windows laptop it takes about 15 px of the page, enough
// to push a full header over the edge.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const WIDTHS = [1024, 1280, 1344, 1360, 1366, 1440, 1536, 1920];

test('the main screens fit on a laptop beside the scroll bar, in both languages', async ({
  page,
}) => {
  await signInStaff(page, 'admin');
  for (const lang of ['en', 'tl']) {
    await page.evaluate((chosen) => localStorage.setItem('lang', chosen), lang);
    for (const path of ['/', '/centers', '/hotlines', '/me', '/staff', '/staff/dashboard']) {
      await page.goto(path);
      await expect(page.locator('main h2').first()).toBeVisible();
      await drawLettersWider(page);
      // The bar also on a page too short to scroll.
      await page.evaluate(() => (document.documentElement.style.overflowY = 'scroll'));
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 700 });
        await expectNoSidewaysScroll(page, `${path} at ${width}, ${lang},`);
      }
      const bar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
      expect(bar, `${path} has a scroll bar`).toBeGreaterThan(0);
    }
  }
});
