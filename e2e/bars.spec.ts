import { expect, test, type Page } from '@playwright/test';
import { registerResident, signInStaff, uniqueTag } from './helpers';

/*
 * The menu at the bottom of a phone and the header at the top of a laptop stay in view while the
 * page scrolls under them. Whatever the page goes to by itself must not stop behind them.
 */
const SIZES = [
  { width: 1280, height: 720 },
  { width: 375, height: 667 },
  { width: 320, height: 568 },
];

/** The control that has the keyboard: its name if a bar lies over it, '' if not, null for none. */
const coveredFocus = (page: Page) =>
  page.evaluate(() => {
    const control = document.activeElement;
    if (!control || control === document.body) return null;
    const box = control.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) return ''; // a radio button drawn by its label
    const inSight = [0.15, 0.5, 0.85].every((part) => {
      const y = box.top + box.height * part;
      const top = document.elementFromPoint(box.left + box.width / 2, y);
      return top !== null && (control.contains(top) || top.contains(control));
    });
    return inSight ? '' : (control.textContent || control.tagName).trim().slice(0, 40);
  });

/** Goes through the whole page with the keyboard; names every control that stops behind a bar. */
async function walk(page: Page, key: 'Tab' | 'Shift+Tab') {
  await page.evaluate((backwards) => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, backwards ? document.body.scrollHeight : 0);
    if (backwards) [...document.querySelectorAll('a')].at(-1)!.focus();
  }, key === 'Shift+Tab');
  const covered: string[] = [];
  let stops = 0;
  for (; stops < 150; stops++) {
    await page.keyboard.press(key);
    const name = await coveredFocus(page);
    if (name === null) break;
    if (name) covered.push(name);
  }
  expect(stops, 'controls reached').toBeGreaterThan(8);
  return covered;
}

for (const size of [SIZES[0]!, SIZES[1]!]) {
  test(`with the keyboard, no control stops behind the menu or the header: ${size.width} wide`, async ({
    page,
  }) => {
    test.slow(); // hundreds of key presses
    await signInStaff(page, 'admin');
    await page.setViewportSize(size);
    for (const path of ['/centers', '/me', '/staff/manage/organization']) {
      await page.goto(path);
      await expect(page.locator('main h2').first()).toBeVisible();
      for (const key of ['Tab', 'Shift+Tab'] as const) {
        expect(await walk(page, key), `${path}, ${key}`).toEqual([]);
      }
    }
  });
}

test('I’m safe without a center goes to the list, in sight with its label and message', async ({
  page,
}) => {
  await registerResident(page, uniqueTag('Safe'));
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto('/safe');
    await page.getByText('At an evacuation center').click();
    await page.getByRole('button', { name: 'Send: we are safe' }).click();
    await expect(page.getByLabel('Which evacuation center?')).toBeFocused();
    expect(await coveredFocus(page), `the list at ${size.width}`).toBe('');
    await expect(page.getByText('Which evacuation center?')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Choose the evacuation center.')).toBeInViewport({ ratio: 1 });
  }
});
