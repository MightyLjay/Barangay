// The functions passed to evaluate() run in the page, so they need the browser's types.
/// <reference lib="dom" />
import { expect, type Locator, type Page } from '@playwright/test';
import type { BootstrapResponse } from '@barangay/shared';
import { ADMIN, RESPONDER } from './accounts';

/** A short unique tag, so every test's data can be told apart in the shared database. */
export function uniqueTag(prefix: string): string {
  const code = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  // In short pieces: a "word" of 12 letters doesn't fit on the narrowest screens.
  return `${prefix} ${code.match(/.{1,4}/g)!.join(' ')}`;
}

/** Registers this browser as a resident: privacy notice, then name and barangay. */
export async function registerResident(page: Page, name: string, barangay = 'Poblacion') {
  await page.goto('/setup');
  await page.getByLabel('I have read this and I agree').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Barangay').selectOption({ label: barangay });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/**
 * Answers the open Request help questions up to the last one, where the request is sent: what is
 * needed, how many people, where. Without a barangay, the one from the profile stays.
 */
export async function answerHelp(
  page: Page,
  need: string,
  { barangay, landmark }: { barangay?: string; landmark?: string } = {},
) {
  await tapNeed(page, need);
  await nextQuestion(page, 'Where are you?');
  if (barangay) await page.getByLabel('Barangay').selectOption({ label: barangay });
  if (landmark) await page.getByLabel('Landmark or address').fill(landmark);
  await nextQuestion(page, 'How can they reach you?');
}

/** Request help, first question: one tap says what is needed and goes on. */
export async function tapNeed(page: Page, need: string) {
  await page.getByRole('button', { name: new RegExp(`^${need}`) }).click();
  await expect(page.getByRole('heading', { name: 'How many people need help?' })).toBeVisible();
}

export async function nextQuestion(page: Page, question: string) {
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: question })).toBeVisible();
}

/** On the screen from top to bottom, with nothing lying over it (a pinned button, the 911 bar). */
export async function expectInSight(target: Locator) {
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const { left, width, top, bottom } = element.getBoundingClientRect();
        return [top + 2, bottom - 2].every((y) =>
          element.contains(document.elementFromPoint(left + width / 2, y)),
        );
      }),
    )
    .toBe(true);
}

/**
 * Other phones and computers draw the same letters a little wider: nothing may fit only just.
 * Measured in the app's own letters: until they are there the computer's own stand in for them,
 * and those are of any width.
 */
export async function drawLettersWider(page: Page) {
  const faces = await page.evaluate(async () => (await document.fonts.load('1rem Lexend')).length);
  expect(faces, "the app's own letters are there").toBeGreaterThan(0);
  await page.evaluate(() => {
    const wider = new CSSStyleSheet();
    wider.replaceSync('* { letter-spacing: 0.03em !important }');
    document.adoptedStyleSheets = [wider];
  });
}

/** Nothing sticks out at the side, so the page never slides sideways under a thumb. */
export async function expectNoSidewaysScroll(page: Page, where = 'the page') {
  const over = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  expect(await page.evaluate(over), `${where} is too wide`).toBeLessThanOrEqual(0);
  // A part that hides what is too wide leaves the page narrow, with its words cut at its edge.
  const cut = await page.evaluate(() => {
    const found: string[] = [];
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (words.nextNode()) {
      const parent = words.currentNode.parentElement!;
      if (!parent.checkVisibility() || parent.closest('.leaflet-container')) continue;
      range.selectNodeContents(words.currentNode);
      const { right, width } = range.getBoundingClientRect();
      if (width === 0) continue;
      let edge = document.documentElement.clientWidth;
      for (let around: HTMLElement | null = parent; around; around = around.parentElement) {
        const { overflowX, textOverflow } = getComputedStyle(around);
        // Words for screen readers only, words that can be scrolled to, words that end in "…".
        const fine = /auto|scroll/.test(overflowX) || textOverflow === 'ellipsis';
        if (around.offsetWidth === 1 || fine) edge = Infinity;
        else if (overflowX !== 'visible') {
          edge = Math.min(edge, around.getBoundingClientRect().right);
        }
      }
      if (right > edge + 1) found.push(words.currentNode.textContent!);
    }
    return found;
  });
  expect(cut, `words cut at an edge on ${where}`).toEqual([]);
}

/**
 * Every word stays inside the button or link it is written on, and the choice shown in a closed
 * list is not cut short. Words can run over each other without making the page any wider.
 */
export async function expectWordsInside(page: Page, where = 'the page') {
  const outside = await page.evaluate(() => {
    const found: string[] = [];
    for (const button of document.querySelectorAll('button, a')) {
      const box = button.getBoundingClientRect();
      const words = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      while (words.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        const { left, right, width } = range.getBoundingClientRect();
        // Words only for screen readers sit in a box of one pixel.
        let around = words.currentNode.parentElement!;
        while (around !== button && around.offsetWidth !== 1) around = around.parentElement!;
        const hidden = around.offsetWidth === 1;
        if (!hidden && width > 0 && (left < box.left - 1 || right > box.right + 1)) {
          found.push(words.currentNode.textContent!);
        }
      }
    }
    const pen = document.createElement('canvas').getContext('2d')!;
    for (const list of document.querySelectorAll('select')) {
      const style = getComputedStyle(list);
      pen.font = style.font;
      const chosen = list.selectedOptions[0]?.text ?? '';
      const room =
        list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (list.clientWidth > 0 && pen.measureText(chosen).width > room) found.push(chosen);
    }
    return found;
  });
  expect(outside, `words that don't fit on ${where}`).toEqual([]);
}

/**
 * A link or button with a name of its own has the words on it in that name: who controls the phone
 * by voice says what they see.
 */
export async function expectNamesSayWhatIsSeen(page: Page, where = 'the page') {
  const different = await page.evaluate(() => {
    // Whole words: "EN" is not in "English".
    const plain = (text: string) =>
      ` ${(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ')} `;
    return [...document.querySelectorAll('a[aria-label], button[aria-label]')].flatMap(
      (control) => {
        const name = plain(control.getAttribute('aria-label')!);
        const texts = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        const seen: string[] = [];
        while (texts.nextNode()) {
          const box = texts.currentNode.parentElement!;
          const hidden = box.closest('[aria-hidden=true], .sr-only') || !box.checkVisibility();
          if (!hidden) seen.push(plain(texts.currentNode.textContent!));
        }
        return seen
          .filter((text) => text.trim() && !name.includes(text))
          .map((text) => `"${text.trim()}" in "${name.trim()}"`);
      },
    );
  });
  expect(different, `words that are not in the name on ${where}`).toEqual([]);
}

/** No word goes on in the middle on the next line. Addresses like ana@example.ph may. */
export async function expectWordsUnbroken(page: Page, where = 'the page') {
  const broken = await page.evaluate(() => {
    const found = new Set<string>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (texts.nextNode()) {
      const node = texts.currentNode as Text;
      const box = node.parentElement;
      if (!box || box.closest('script, style, pre, select, .sr-only') || !box.checkVisibility()) {
        continue;
      }
      if (node.data.includes('@')) continue;
      for (const word of node.data.matchAll(/[\p{L}\p{N}]{4,}/gu)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = [...range.getClientRects()].filter((part) => part.width > 0);
        if (new Set(lines.map((part) => Math.round(part.top))).size > 1) found.add(word[0]);
      }
    }
    return [...found];
  });
  expect(broken, `words broken in the middle on ${where}`).toEqual([]);
}

/** No words lie over other words: what doesn't fit beside its neighbour runs into it. */
export async function expectWordsApart(page: Page, where = 'the page') {
  const over = await page.evaluate(() => {
    const found = new Set<string>();
    // Each part by itself: the menu at the bottom lies over the screen that scrolls under it.
    for (const part of document.querySelectorAll('header, nav, aside, main')) {
      const texts = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      const lines: { text: string; box: DOMRect }[] = [];
      while (texts.nextNode()) {
        const node = texts.currentNode as Text;
        const parent = node.parentElement!;
        if (!node.data.trim() || parent.closest('select, .leaflet-container, table')) continue;
        if (parent.closest('header, nav, aside, main') !== part || !parent.checkVisibility()) {
          continue;
        }
        // Not words only for screen readers (a box of one pixel), nor buttons that stay in place
        // while the screen scrolls under them.
        let around: HTMLElement | null = parent;
        const apart = (box: HTMLElement) =>
          box.offsetWidth === 1 || getComputedStyle(box).position === 'sticky';
        while (around && around !== part && !apart(around)) around = around.parentElement;
        if (around !== part) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          // Without the empty room above and below the letters: it is large on a large number.
          const room = line.height / 5;
          const box = new DOMRect(line.x, line.y + room, line.width, line.height - 2 * room);
          if (box.width > 1) lines.push({ text: node.data.trim(), box });
        }
      }
      for (const [i, one] of lines.entries()) {
        for (const other of lines.slice(i + 1)) {
          if (one.text === other.text) continue;
          const wide =
            Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left);
          const high =
            Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top);
          if (wide > 1 && high > 1) found.add(`${one.text} / ${other.text}`);
        }
      }
    }
    return [...found];
  });
  expect(over, `words over other words on ${where}`).toEqual([]);
}

/** No icon is squeezed narrower than it is high to make room for the words beside it. */
export async function expectIconsWhole(page: Page, where = 'the page') {
  const squeezed = await page.evaluate(() =>
    [...document.querySelectorAll('svg[viewBox="0 0 24 24"]')]
      .filter((icon) => {
        const { width, height } = icon.getBoundingClientRect();
        return height > 0 && width < height * 0.95;
      })
      .map((icon) => (icon.closest('button, a, li, p, label') ?? icon.parentElement)?.textContent),
  );
  expect(squeezed, `squeezed icons on ${where}`).toEqual([]);
}

/**
 * Picks what kind of help is needed on the responders' form for a walk-in or a call. The choices
 * are cards with a visually hidden radio button inside, so tap the card, as a person does.
 */
export async function chooseNeed(page: Page, need: string) {
  const radio = page.getByRole('radio', { name: new RegExp(`^${need}`) });
  await page.locator('label', { has: radio }).click();
  await expect(radio).toBeChecked();
}

/** Changes the LGU data (organization, barangays, centers, hotlines) this browser downloads. */
export async function editBootstrap(
  page: Page,
  edit: (data: BootstrapResponse) => BootstrapResponse,
) {
  await page.route('**/api/v1/bootstrap', async (route) => {
    const data = (await (await route.fetch()).json()) as BootstrapResponse;
    await route.fulfill({ json: edit(data) });
  });
}

/** From now on the server refuses everything this browser sends, for `reason`. */
export async function refuseOps(page: Page, reason: string) {
  await page.route('**/api/v1/sync/push', async (route) => {
    const { ops } = route.request().postDataJSON() as { ops: { opId: string }[] };
    const results = ops.map(({ opId }) => ({ opId, status: 'rejected', reason }));
    await route.fulfill({ json: { results, serverTime: new Date().toISOString() } });
  });
}

/** From now on the phone has no room left in these parts of its storage (until a reload). */
export async function fillStorage(page: Page, stores: string[]) {
  await page.evaluate((full) => {
    const { put, add } = IDBObjectStore.prototype;
    const unlessFull = (write: typeof put) =>
      function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
        if (full.includes(this.name)) throw new DOMException('Full', 'QuotaExceededError');
        return write.apply(this, args);
      };
    IDBObjectStore.prototype.put = unlessFull(put);
    IDBObjectStore.prototype.add = unlessFull(add);
  }, stores);
}

/** Adds a (tiny) photo to the open request form. */
export async function addPhoto(page: Page) {
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await page.locator('input[type="file"]').setInputFiles({
    name: 'flood.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(page.getByText(/^Photo added/)).toBeVisible();
}

/** Signs in on the staff screens and waits for the request list. */
export async function signInStaff(page: Page, role: 'admin' | 'responder') {
  const account = role === 'admin' ? ADMIN : RESPONDER;
  await page.goto('/staff/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Help requests' })).toBeVisible();
}

/**
 * Waits until the service worker has cached the app (the app says so on screen; phones get the
 * shorter sentence).
 */
export async function waitUntilOfflineReady(page: Page) {
  await expect(
    page
      .getByText(
        /^Saved on this phone(\. The app now works without internet\.|: it now works offline\.)$/,
      )
      .filter({ visible: true }),
  ).toBeVisible({
    timeout: 30_000,
  });
}
