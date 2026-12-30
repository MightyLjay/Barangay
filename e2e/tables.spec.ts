import { expect, test, type Page } from '@playwright/test';
import { drawLettersWider, signInStaff } from './helpers';

/** Every table's columns are on the screen (or the paper): none behind a sideways swipe or an edge. */
async function expectColumnsInSight(page: Page, where: string) {
  const hidden = await page.locator('main table').evaluateAll((tables) =>
    tables.flatMap((table) => {
      const room = table.parentElement!.getBoundingClientRect();
      return [...table.querySelectorAll('tbody th, tbody td')]
        .filter((cell) => {
          const words = document.createRange();
          words.selectNodeContents(cell);
          const { left, right } = words.getBoundingClientRect();
          return left < room.left - 1 || right > Math.min(room.right, innerWidth) + 1;
        })
        .map((cell) => cell.textContent);
    }),
  );
  expect(hidden, `${where}: numbers out of sight`).toEqual([]);
}

test('the dashboard and the report show every number, on phones, laptops and paper', async ({
  page,
}) => {
  await signInStaff(page, 'admin');
  for (const lang of ['en', 'tl']) {
    await page.evaluate((chosen) => localStorage.setItem('lang', chosen), lang);
    for (const path of ['/staff/dashboard', '/staff/report']) {
      await page.goto(path);
      await expect(page.locator('main table').first()).toBeVisible();
      await drawLettersWider(page);
      for (const width of [320, 360, 390, 430, 640, 768, 1024, 1280, 1366, 1440, 1536, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        await expectColumnsInSight(page, `${path} at ${width}, ${lang}`);
      }
    }
    // A4 between its margins.
    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: 703, height: 1032 });
    await expectColumnsInSight(page, `the printed report, ${lang}`);
    await page.emulateMedia({ media: 'screen' });
  }
});

test('on a phone the numbers by barangay say what they count, and are still a table', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signInStaff(page, 'admin');
  await page.goto('/staff/dashboard');
  const table = page.getByRole('table', { name: 'By barangay' });
  const mabini = table.getByRole('row').filter({ hasText: 'Mabini' });
  await expect(mabini.getByRole('cell')).toHaveCount(6);
  for (const label of ['Waiting', 'Open', 'People in need', 'Resolved', 'Safe', 'Evacuated']) {
    await expect(mabini.getByText(label, { exact: true })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: label })).toHaveCount(1);
  }
});
