import { expect, test, type Page } from '@playwright/test';
import type { DashboardSummary } from '@barangay/shared';
import { drawLettersWider, signInStaff } from './helpers';

/** Gives the report's chart these periods, as after a long emergency. */
async function reportWith(page: Page, hours: number, count: number) {
  await page.unroute('**/api/v1/dashboard/summary*');
  await page.route('**/api/v1/dashboard/summary*', async (route) => {
    const data = (await (await route.fetch()).json()) as DashboardSummary;
    if (data.report) {
      const start = Date.parse('2026-11-01T00:00:00Z');
      data.report.periods = {
        hours,
        items: Array.from({ length: count }, (_, i) => ({
          from: new Date(start + i * hours * 3_600_000).toISOString(),
          received: (i * 37) % 120,
          open: 1200 - i,
        })),
      };
    }
    await route.fulfill({ json: data });
  });
}

/** What is wrong with the chart's numbers: too small to read, over each other, or off the card. */
const problems = (page: Page, smallest = 12) =>
  page.locator('section[aria-labelledby="per-hour"]').evaluate((section, smallest) => {
    const card = section.closest('article')!.getBoundingClientRect();
    const labels = [...section.querySelectorAll('svg text')]
      .map((text) => ({ text: text.textContent, box: text.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0);
    const size = Math.min(
      ...[...section.querySelectorAll('svg text')].map((text) => {
        const matrix = (text as SVGTextElement).getScreenCTM()!;
        return parseFloat(getComputedStyle(text).fontSize) * matrix.a;
      }),
    );
    const found: string[] = [];
    if (labels.length < 4) found.push(`only ${labels.length} numbers`);
    if (size < smallest) found.push(`letters of ${size.toFixed(1)} px`);
    for (const [i, { text, box }] of labels.entries()) {
      if (box.left < card.left || box.right > card.right) found.push(`${text} is off the card`);
      for (const other of labels.slice(i + 1)) {
        const apart =
          box.right + 2 <= other.box.left ||
          other.box.right + 2 <= box.left ||
          box.bottom <= other.box.top + 2 ||
          other.box.bottom <= box.top + 2;
        if (!apart) found.push(`${text} over ${other.text}`);
      }
    }
    return found;
  }, smallest);

test('the numbers of the report’s chart can be read on every screen and on paper', async ({
  page,
}) => {
  test.slow(); // eight reports at nine sizes
  await signInStaff(page, 'admin');
  for (const lang of ['en', 'tl']) {
    await page.evaluate((chosen) => localStorage.setItem('lang', chosen), lang);
    // A first morning, a day and a half, four days, two weeks.
    for (const [hours, count] of [
      [1, 5],
      [1, 36],
      [3, 36],
      [12, 28],
    ] as const) {
      await reportWith(page, hours, count);
      await page.goto('/staff/report');
      await expect(page.locator('section[aria-labelledby="per-hour"] [role="img"]')).toBeVisible();
      await drawLettersWider(page);
      const where = `${count} periods of ${hours} h, ${lang}`;
      for (const width of [320, 375, 430, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await problems(page), `${where}, at ${width}`).toEqual([]);
      }
      // A4 between its margins, where all small print is smaller.
      await page.emulateMedia({ media: 'print' });
      await page.setViewportSize({ width: 703, height: 1032 });
      expect(await problems(page, 10), `${where}, printed`).toEqual([]);
      await page.emulateMedia({ media: 'screen' });
    }
  }
});
