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
      test.slow(); // up to ten screens at nine widths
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

/** Held sideways a phone has very little height, and the bars and the title could fill all of it. */
for (const [width, height] of [
  [568, 320],
  [740, 360],
  [915, 412],
] as const) {
  test(`a phone held sideways shows what to tap: ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('lang', 'tl'));
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Humingi ng tulong' })).toBeInViewport();
    await expect(page.getByRole('link', { name: 'Ligtas ako' })).toBeInViewport();
    await fits('Home');

    await page.goto('/help');
    const need = page.getByRole('button', { name: /^Rescue/ });
    await expect(need).toBeInViewport({ ratio: 1 });
    await fits('the first question');
    await need.click();
    await expect(page.getByRole('button', { name: 'Dagdagan' })).toBeInViewport({ ratio: 1 });
    await fits('the second question');
    await page.getByRole('button', { name: 'Susunod' }).click();
    await expect(page.getByRole('button', { name: /GPS/ })).toBeInViewport({ ratio: 1 });
    await fits('the third question');

    async function fits(where: string) {
      await drawLettersWider(page);
      await expectNoSidewaysScroll(page, where);
      await expectWordsInside(page, where);
      await expectWordsApart(page, where);
    }
  });
}
