import { expect, test } from '@playwright/test';
import {
  drawLettersWider,
  expectIconsWhole,
  expectNamesSayWhatIsSeen,
  expectWordsUnbroken,
  expectNoSidewaysScroll,
  expectWordsApart,
  expectWordsInside,
  signInStaff,
} from './helpers';

/**
 * 240 and 280: a phone of 360 set to large text (150% and 125%), which the browser lays out as a
 * narrower one.
 */
const WIDTHS = [240, 280, 320, 344, 360, 375, 393, 412, 430];

const SCREENS = {
  resident: ['/', '/not-a-page', '/help', '/safe', '/centers', '/hotlines', '/me', '/about'],
  staff: [
    '/staff',
    '/staff/new',
    '/staff/dashboard',
    '/staff/centers',
    '/staff/centers/new',
    '/staff/alerts',
    '/staff/manage',
    '/staff/manage/users',
    '/staff/manage/texts',
    '/staff/manage/audit',
  ],
};

for (const lang of ['en', 'tl']) {
  for (const [who, paths] of Object.entries(SCREENS)) {
    test(`words fit on their buttons on phones: ${who}, ${lang}`, async ({ page }) => {
      if (who === 'staff') await signInStaff(page, 'admin');
      else await page.goto('/');
      await page.evaluate((chosen) => localStorage.setItem('lang', chosen), lang);
      for (const path of paths) {
        await page.goto(path);
        await expect(page.locator('main h2').first()).toBeVisible();
        await drawLettersWider(page);
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 800 });
          await expectNoSidewaysScroll(page, `${path} at ${width}, ${lang},`);
          await expectWordsInside(page, `${path} at ${width}, ${lang}`);
          await expectWordsApart(page, `${path} at ${width}, ${lang}`);
          await expectIconsWhole(page, `${path} at ${width}, ${lang}`);
          await expectWordsUnbroken(page, `${path} at ${width}, ${lang}`);
        }
        await expectNamesSayWhatIsSeen(page, `${path}, ${lang}`);
      }
    });
  }
}
