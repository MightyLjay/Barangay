import { expect, test, type Locator } from '@playwright/test';
import { signInStaff } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

/** The color of the words, and of what is painted behind them. */
const paint = (part: Locator) =>
  part.evaluate((element) => {
    let words: Element = element;
    while (words.firstElementChild?.textContent?.trim()) words = words.firstElementChild;
    let behind: Element | null = words;
    while (behind && getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') {
      behind = behind.parentElement;
    }
    return {
      backgroundColor: behind ? getComputedStyle(behind).backgroundColor : 'none',
      color: getComputedStyle(words).color,
    };
  });

/** Windows' high contrast mode draws no backgrounds of ours, and those mark what is chosen. */
test('in high contrast, what is chosen looks different from what is not', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });

  const highlightText = () =>
    page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.color = 'HighlightText';
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    });
  const differs = async (chosen: Locator, other: Locator) => {
    await expect(chosen).toBeVisible();
    // Polled: the colors change over a moment.
    await expect.poll(async () => (await paint(chosen)).color).toBe(await highlightText());
    const [one, two] = [await paint(chosen), await paint(other)];
    expect(one.backgroundColor).not.toBe(two.backgroundColor);
    expect(one.color).not.toBe(one.backgroundColor);
  };

  await page.goto('/centers');
  const header = page.getByRole('banner');
  await differs(
    header.getByRole('button', { name: /^EN/ }),
    header.getByRole('button', { name: /^TL/ }),
  );
  await differs(
    header.locator('nav a[aria-current="page"]'),
    header.locator('nav a:not([aria-current])').first(),
  );
  await differs(
    page.getByRole('button', { name: /^Evacuation centers/ }),
    page.getByRole('button', { name: /^Relief points/ }),
  );

  await signInStaff(page, 'admin');
  await page.goto('/staff');
  await differs(
    page.getByRole('tab', { name: /^Open/ }),
    page.getByRole('tab', { name: /^Closed/ }),
  );
  await page.goto('/staff/new');
  await page.locator('label', { hasText: 'Medical' }).click();
  await differs(
    page.locator('label', { hasText: 'Medical' }),
    page.locator('label', { hasText: 'Shelter' }),
  );
});
