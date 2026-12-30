import { expect, test } from '@playwright/test';
import {
  addPhoto,
  answerHelp,
  drawLettersWider,
  editBootstrap,
  expectInSight,
  expectNoSidewaysScroll,
  expectWordsInside,
  fillStorage,
  nextQuestion,
  refuseOps,
  registerResident,
  signInStaff,
  tapNeed,
  uniqueTag,
} from './helpers';

test.describe('resident', () => {
  test('home, centers and hotlines show the LGU data from the server', async ({ page }) => {
    await page.goto('/');
    // The demo organization's active emergency, read from the database through /bootstrap.
    await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();

    await page.goto('/centers');
    await expect(page.getByRole('heading', { name: 'Evacuation centers' })).toBeVisible();
    for (const name of ['Poblacion Elementary School', 'San Isidro Covered Court']) {
      await expect(page.getByText(name).first()).toBeVisible();
    }

    await page.goto('/hotlines');
    await expect(page.getByRole('link', { name: /911/ }).first()).toBeVisible();
  });

  test('registering takes the person to the first field that needs fixing', async ({ page }) => {
    await page.goto('/setup');
    await page.getByLabel('I have read this and I agree').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('Your name')).toBeFocused();
    await expect(page.getByText('Enter your name')).toBeInViewport();
    await page.getByLabel('Your name').fill('Maria');
    await page.getByLabel('Barangay').selectOption({ label: 'Poblacion' });
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('Mobile number')).toBeFocused();
    // What was wrong goes away while it is being put right, not only when it is sent again.
    await expect(page.getByText('Enter a Philippine mobile number')).toBeInViewport();
    await page.getByLabel('Mobile number').fill('0917 123 4567');
    await expect(page.getByText('Enter a Philippine mobile number')).toBeHidden();
  });

  test('a wrong number stops the request where it can be corrected, with the reason in sight', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/help');
    await answerHelp(page, 'Rescue', { barangay: 'Poblacion' });
    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByLabel('Mobile number')).toBeFocused();
    const reason = page.getByText('Enter a Philippine mobile number');
    await expectInSight(reason);
    await page.getByLabel('Mobile number').fill('0917 123 4567');
    await expect(reason).toBeHidden();
  });

  test('registers once, then marks the household safe', async ({ page }) => {
    // A new phone is asked who they are first, on a screen that still says "I'm safe".
    await page.goto('/safe');
    await expect(page).toHaveURL(/\/setup\?next=\/safe$/);
    await expect(page.getByRole('heading', { name: "I'm safe" })).toBeVisible();
    await expect(page.getByText('What we collect')).toBeHidden();
    await page.getByText('Read the full notice').click();
    await expect(page.getByText('What we collect')).toBeVisible();

    const name = uniqueTag('Safe Resident');
    await registerResident(page, name, 'San Isidro');

    await page.goto('/safe');
    await expect(page.getByLabel(`You (${name})`)).toBeChecked();
    await page.getByLabel('At home or another safe place').check();
    await page.getByRole('button', { name: 'Send: we are safe' }).click();

    // "Sent" only appears after the server accepted it (otherwise it says it is saved on the phone).
    await expect(page.getByText('Sent to your barangay')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Tell your family' })).toBeVisible();
  });

  test('switches the whole interface to Tagalog and remembers it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Tagalog' }).click();
    await expect(page.getByRole('heading', { name: 'Ano ang kailangan mo?' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ano ang kailangan mo?' })).toBeVisible();
  });

  test('keeps the barangay chosen by hand while the phone looks for its location', async ({
    page,
  }) => {
    // The phone answers only when the test says so; the spot is nearest to another barangay.
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (found) => {
        addEventListener('position-found', () =>
          found({
            coords: { latitude: 14.5995, longitude: 120.9842, accuracy: 20 },
          } as GeolocationPosition),
        );
      };
    });
    await page.goto('/help');
    await tapNeed(page, 'Medical');
    await nextQuestion(page, 'Where are you?');
    await page.getByRole('button', { name: 'Add my location (GPS)' }).click();
    await page.getByLabel('Barangay').selectOption({ label: 'Santa Cruz' });
    await page.evaluate(() => dispatchEvent(new Event('position-found')));
    await expect(page.getByText('Location added')).toBeVisible();
    await expect(page.getByLabel('Barangay').locator('option:checked')).toHaveText('Santa Cruz');
  });

  test('cancels a request they no longer need, and responders see it closed', async ({
    page,
    browser,
  }) => {
    const landmark = uniqueTag('Green gate');
    await page.goto('/help');
    await answerHelp(page, 'Shelter', { barangay: 'Poblacion', landmark });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });

    // Saying no keeps the request; saying yes cancels it.
    await page.getByRole('button', { name: 'We no longer need help' }).click();
    await page.getByRole('button', { name: 'No, keep it' }).click();
    await expect(page.getByText('Received — waiting for a responder')).toBeVisible();
    await page.getByRole('button', { name: 'We no longer need help' }).click();
    await page.getByRole('button', { name: 'Yes, cancel the request' }).click();
    // Said where the person is looking: the button was at the bottom of a long page.
    await expect(page.getByRole('heading', { name: 'Cancelled' })).toBeInViewport();

    const staffContext = await browser.newContext();
    const staff = await staffContext.newPage();
    await signInStaff(staff, 'admin');
    await staff.getByRole('tab', { name: /^Closed/ }).click();
    await expect(staff.getByText(landmark)).toBeVisible({ timeout: 20_000 });
    await staffContext.close();
  });

  test('cancelled without signal: both screens say so, and nothing else is sent', async ({
    page,
    context,
  }) => {
    await page.goto('/help');
    await answerHelp(page, 'Medical', { barangay: 'Poblacion' });
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText('Saved on this phone — not sent yet')).toBeVisible();
    await page.getByRole('button', { name: 'We no longer need help' }).click();
    await page.getByRole('button', { name: 'Yes, cancel the request' }).click();
    await expect(page.getByText('Cancelling…')).toBeVisible();
    await expect(page.getByText('Your cancellation is saved on this phone')).toBeVisible();
    await expect(page.getByText('It will be sent automatically')).toBeHidden();

    await page.getByRole('link', { name: 'Back' }).click();
    const card = page.getByRole('link', { name: /^Your request: Medical/ });
    await expect(card).toContainText('Cancelling…');
    await context.setOffline(false);
    await expect(card).toBeHidden({ timeout: 30_000 }); // cancelled for real
  });

  test('says "on the way" about a refused cancellation only when someone is', async ({ page }) => {
    await page.goto('/help');
    await answerHelp(page, 'Medical', { barangay: 'Poblacion' });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });
    const cancel = async () => {
      await page.getByRole('button', { name: 'We no longer need help' }).click();
      await page.getByRole('button', { name: 'Yes, cancel the request' }).click();
    };
    await refuseOps(page, 'not_found');
    await cancel();
    await expect(page.getByText('This request could not be cancelled here')).toBeVisible();
    await expect(page.getByText('Responders are already on the way')).toBeHidden();

    // Now a responder really has set out: the phone hears that when it asks for the status.
    await page.route('**/api/v1/sync/pull*', async (route) => {
      const news = await (await route.fetch()).json();
      const helpRequests = [
        {
          id: page.url().split('/').at(-1),
          refCode: 1,
          type: 'medical',
          status: 'en_route',
          acknowledgedAt: new Date().toISOString(),
          resolvedAt: null,
          updatedAt: new Date(Date.now() + 60_000).toISOString(),
        },
      ];
      await route.fulfill({ json: { ...news, helpRequests } });
    });
    await cancel();
    await expect(page.getByText('Responders are already on the way')).toBeVisible();
  });

  test('a refused request stays in sight on Home, with other ways to get help', async ({
    page,
  }) => {
    await editBootstrap(page, (data) => ({
      ...data,
      org: { ...data.org, smsNumber: '09170000000' },
    }));
    await refuseOps(page, 'invalid');
    await page.goto('/help');
    await answerHelp(page, 'Rescue', { barangay: 'Poblacion' });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText('Not accepted by the system')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Send by SMS instead' })).toBeVisible();

    await page.getByRole('link', { name: 'Back' }).click();
    const card = page.getByRole('link', { name: /^Your request: Rescue/ });
    await expect(card).toContainText('Please call your barangay or 911 directly.');
    // It is not open: asking again is what they should do, without a warning about a first one.
    await page.goto('/help');
    await tapNeed(page, 'Rescue');
    await expect(page.getByText('You already asked for Rescue')).toBeHidden();
  });

  test('a request from before the server forgot this phone is not shown as still open', async ({
    page,
  }) => {
    await page.goto('/help');
    await answerHelp(page, 'Shelter', { barangay: 'Poblacion' });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });
    // As after the demo's nightly reset.
    await page.route('**/api/v1/sync/pull*', (route) =>
      route.fulfill({ status: 401, json: { error: 'unknown_device', message: 'Unknown' } }),
    );
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.getByText('This phone can no longer follow this request')).toBeVisible();
    await expect(page.getByText('If you still need help, send a new request')).toBeVisible();
    await expect(page.getByRole('button', { name: 'We no longer need help' })).toBeHidden();
    await expect(page.getByText(/^Waiting/)).toBeHidden();
    await page.goto('/help');
    await expect(page.getByText('You have a request for help that is still open.')).toBeHidden();
  });

  test('says when the server did not accept a changed profile', async ({ page }) => {
    await registerResident(page, uniqueTag('Refused Save'));
    await page.goto('/me');
    await refuseOps(page, 'unknown_barangay');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Not accepted. Please call your barangay.')).toBeVisible();
    await expect(page.getByText('Saved and sent to your barangay.')).toBeHidden();
  });

  test('a double tap on Send makes one request', async ({ page }) => {
    let requests = 0;
    page.on('request', (request) => {
      if (!request.url().endsWith('/sync/push')) return;
      const { ops } = request.postDataJSON() as { ops: { type: string }[] };
      requests += ops.filter((op) => op.type === 'help_request.create').length;
    });
    await page.goto('/help');
    await answerHelp(page, 'Rescue', { barangay: 'Poblacion' });
    // Both taps before the screen can redraw, as on a slow phone.
    await page.getByRole('button', { name: 'Send request for help' }).evaluate((send) => {
      (send as HTMLButtonElement).click();
      (send as HTMLButtonElement).click();
    });
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Back' }).click();
    await expect(page.getByRole('link', { name: /^Your request: Rescue/ })).toHaveCount(1);
    expect(requests).toBe(1);
  });

  test('says so at once when the phone has no room to save the request', async ({ page }) => {
    await page.goto('/help');
    await answerHelp(page, 'Rescue', { barangay: 'Poblacion' });
    await fillStorage(page, ['helpRequests']);
    await page.getByRole('button', { name: 'Send request for help' }).click();
    const problem = page.getByRole('alert');
    await expect(problem).toContainText('Your request was not saved or sent');
    // Not behind the Send button, which stays in view.
    await expectInSight(problem);
    await expect(problem.getByRole('link', { name: /911/ })).toHaveAttribute('href', 'tel:911');
    await expect(page.getByRole('button', { name: 'Send request for help' })).toBeEnabled();
  });

  for (const lang of ['en', 'tl']) {
    test(`every question has its button in sight, above 911, on small screens (${lang})`, async ({
      page,
    }) => {
      await page.addInitScript((chosen) => localStorage.setItem('lang', chosen), lang);
      for (const [width, height] of [
        [375, 812],
        [320, 568],
        [1024, 768],
        [1093, 520], // a laptop with everything shown at 125%
        [1280, 720],
        [1920, 1080],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto('/help');
        await page.locator('main button').first().click();
        const goOn = page.locator('main button[type=submit]');
        for (const step of [2, 3, 4]) {
          await expect(page).toHaveURL(`/help?step=${step}`);
          // Arriving is enough: nothing has been scrolled.
          await expectInSight(page.locator('#question'));
          await expectInSight(goOn);
          await expectInSight(page.locator('a[href="tel:911"]').filter({ visible: true }).last());
          await expectNoSidewaysScroll(page);
          if (step === 3) await page.locator('main select').selectOption({ index: 1 });
          if (step < 4) await goOn.click();
        }
        // The notes box starts behind the button on phones; typing must not.
        const notes = page.locator('main textarea');
        await notes.focus();
        await expectInSight(notes);
      }
    });
  }

  test('on a phone held sideways the button comes after the answers, not over them', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 812, height: 375 });
    await page.goto('/help');
    await answerHelp(page, 'Rescue', { barangay: 'Poblacion' });
    const notice = page.locator('main').getByRole('link', { name: 'Privacy notice' });
    await notice.scrollIntoViewIfNeeded();
    await expectInSight(notice);
    const above = (await notice.boundingBox())!;
    const send = (await page.getByRole('button', { name: 'Send request for help' }).boundingBox())!;
    expect(send.y).toBeGreaterThan(above.y + above.height);
  });

  test('nothing sticks out sideways, on phones and laptops, in both languages', async ({
    page,
  }) => {
    await page.goto('/');
    for (const language of ['English', 'Tagalog']) {
      await page.getByRole('button', { name: language }).click();
      for (const path of ['/', '/centers', '/hotlines']) {
        await page.goto(path);
        await expect(page.locator('main h2').first()).toBeVisible();
        await drawLettersWider(page);
        for (const width of [320, 375, 1280, 1536, 1920]) {
          await page.setViewportSize({ width, height: 800 });
          await expectNoSidewaysScroll(page, `${path} at ${width}, ${language},`);
        }
      }
    }
  });

  test('sends the request without its photo when only the photo does not fit', async ({ page }) => {
    await page.goto('/help');
    await answerHelp(page, 'Rescue', { barangay: 'Poblacion' });
    await addPhoto(page);
    await fillStorage(page, ['photos']);
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('The photo could not be sent.')).toBeVisible();
  });

  test('explains itself instead of an empty screen when storage is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Internal error opening backing store', 'UnknownError');
      };
    });
    for (const path of ['/help', '/safe', '/me', '/setup', '/help/1']) {
      await page.goto(path);
      const problem = page.getByRole('main').getByRole('alert');
      await expect(problem).toContainText('cannot save or send anything');
      await expect(problem.getByRole('link', { name: /911/ })).toBeVisible();
    }
  });

  test('says so when a profile or a check-in cannot be saved', async ({ page }) => {
    await registerResident(page, uniqueTag('Full Phone'));
    for (const [path, button] of [
      ['/safe', 'Send: we are safe'],
      ['/me', 'Save'],
    ] as const) {
      await page.goto(path);
      await fillStorage(page, ['profile', 'checkIns']);
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByRole('alert')).toContainText('Not saved or sent');
    }
  });

  test('removes everything they gave, on the phone and on the server', async ({ page }) => {
    const name = uniqueTag('Leaving Resident');
    await registerResident(page, name);
    // Wait for the server to have it, so the removal has something to remove there.
    await expect(async () => {
      await page.goto('/me');
      await expect(page.getByLabel('Your name')).toHaveValue(name, { timeout: 1_000 });
    }).toPass();

    const erased = page.waitForResponse(
      (response) => response.request().method() === 'DELETE' && response.url().includes('/me'),
    );
    await page.getByRole('button', { name: 'Remove my information' }).click();
    await page.getByRole('button', { name: 'Yes, remove everything' }).click();
    expect((await erased).ok()).toBe(true);
    await expect(page.getByText('Your information has been removed.')).toBeVisible();

    // The phone has forgotten them: the profile page asks for consent again.
    await page.goto('/me');
    await expect(page.getByLabel('I have read this and I agree')).toBeVisible();
  });

  test('someone who only asked for help can remove that too, without registering', async ({
    page,
  }) => {
    await page.goto('/help');
    await answerHelp(page, 'Food or water', { barangay: 'Poblacion' });
    await page.getByLabel('Your name').fill(uniqueTag('Unregistered'));
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });

    await page.goto('/me');
    await expect(page.getByRole('link', { name: 'Register this phone' })).toBeVisible();
    const erased = page.waitForResponse((response) => response.request().method() === 'DELETE');
    await page.getByRole('button', { name: 'Remove my information' }).click();
    await page.getByRole('button', { name: 'Yes, remove everything' }).click();
    expect((await erased).ok()).toBe(true);
    await expect(page.getByText('Your information has been removed.')).toBeVisible();
    await expect(page.getByRole('link', { name: /^Your request/ })).toBeHidden();
  });

  test('a request for help made while the removal is still under way gets through', async ({
    page,
  }) => {
    await registerResident(page, uniqueTag('Slow Signal'));
    await page.goto('/me');
    let answer = () => {};
    const slow = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/v1/residents/me', async (route) => {
      const response = await route.fetch(); // erased on the server; the answer takes its time
      await slow;
      await route.fulfill({ response });
    });
    const erasing = page.waitForRequest((request) => request.method() === 'DELETE');
    await page.getByRole('button', { name: 'Remove my information' }).click();
    await page.getByRole('button', { name: 'Yes, remove everything' }).click();
    await erasing;

    await page.getByRole('link', { name: 'Back' }).click();
    await page
      .getByRole('link', { name: /^Request help Rescue/ })
      .filter({ visible: true })
      .click();
    await answerHelp(page, 'Medical', { barangay: 'Poblacion' });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText('What you sent')).toBeVisible();
    answer();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Received — waiting for a responder')).toBeVisible();

    // The profile is gone; the request is still followed.
    await page.goto('/me');
    await expect(page.getByText('This phone is not registered.')).toBeVisible();
    await page.goto('/');
    await page.getByRole('link', { name: /^Your request: Medical/ }).click();
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.getByText('Received — waiting for a responder')).toBeVisible();
  });

  test('a household whose removal was never confirmed can ask for help and be marked safe', async ({
    page,
  }) => {
    await registerResident(page, uniqueTag('Unconfirmed'));
    await page.goto('/me');
    await page.getByRole('button', { name: 'Add household member' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Ana');
    const saved = page.waitForResponse('**/api/v1/sync/push');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(page.getByText('Saved and sent to your barangay.')).toBeVisible();

    await page.route('**/api/v1/residents/me', async (route) => {
      await route.fetch(); // erased on the server, and the answer gets lost
      await route.abort();
    });
    await page.getByRole('button', { name: 'Remove my information' }).click();
    await page.getByRole('button', { name: 'Yes, remove everything' }).click();
    await expect(page.getByText('Could not remove your information.')).toBeVisible();

    await page.goto('/help');
    await answerHelp(page, 'Rescue');
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 20_000 });
    await page.goto('/safe');
    await page.getByRole('button', { name: 'Send: we are safe' }).click();
    await expect(page.getByText(/^Unconfirmed .*, Ana$/)).toBeVisible();
    await expect(page.getByText('Sent to your barangay')).toBeVisible({ timeout: 20_000 });
  });

  test('"Could not update" goes away when a later update works by itself', async ({ page }) => {
    await page.clock.install();
    for (const path of ['/centers', '/']) {
      await page.goto(path);
      const refresh = page.getByRole('button', { name: 'Refresh' });
      await expect(refresh).toBeVisible();
      await page.route('**/api/v1/bootstrap', (route) => route.abort());
      await refresh.click();
      const failed = page.getByText('Could not update. Showing saved information.');
      await expect(failed).toBeVisible();
      await page.unroute('**/api/v1/bootstrap');
      await page.clock.fastForward('06:00'); // the app checks again every few minutes
      await expect(failed).toBeHidden();
    }
  });

  test('says so when the LGU has listed no centers yet', async ({ page }) => {
    await editBootstrap(page, (data) => ({ ...data, facilities: [] }));
    await page.goto('/centers');
    await expect(page.getByText('None listed here yet.')).toBeVisible();
  });

  test('a barangay the LGU has archived must be chosen again', async ({ page }) => {
    await registerResident(page, uniqueTag('Archived'), 'Poblacion');
    await editBootstrap(page, (data) => ({
      ...data,
      barangays: data.barangays.filter((b) => b.name !== 'Poblacion'),
    }));
    await page.goto('/centers');
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByRole('option', { name: 'Poblacion' })).toHaveCount(0);

    await page.goto('/help');
    await tapNeed(page, 'Rescue');
    await nextQuestion(page, 'Where are you?');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByLabel('Barangay')).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Where are you?' })).toBeVisible();

    await page.goto('/me');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByLabel('Barangay')).toBeFocused();
  });

  test('long names and pasted map links stay inside the screen', async ({ page }) => {
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    const screen = page.viewportSize()!.width;
    await registerResident(page, 'W'.repeat(80));
    await page.goto('/safe');
    await page.getByRole('button', { name: 'Send: we are safe' }).click();
    await expect(page.getByText('Sent to your barangay')).toBeVisible({ timeout: 20_000 });
    expect(await width()).toBeLessThanOrEqual(screen);

    await page.goto('/help');
    await answerHelp(page, 'Something else', {
      landmark:
        'https://www.google.com/maps/place/San+Isidro+Chapel/@14.5995124,120.9842195,17z/data',
    });
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText('What you sent')).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(screen);
    const ref = await page
      .getByText(/Ref\. #\d+/)
      .first()
      .textContent({ timeout: 20_000 });

    // The responder who has to read it, in the list and on its own screen.
    await signInStaff(page, 'admin');
    const row = page.getByRole('link', { name: ref!.match(/#\d+/)![0] });
    await expect(row).toBeVisible();
    for (const size of [320, 640, 1024, screen]) {
      await page.setViewportSize({ width: size, height: 800 });
      await expectWordsInside(page, `the list at ${size}`);
    }
    await row.click();
    await page.getByRole('textbox', { name: 'Add a note' }).fill('N'.repeat(80));
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByText('“NNN')).toBeVisible();
    for (const size of [320, 640, 1024, screen]) {
      await page.setViewportSize({ width: size, height: 800 });
      expect(await width(), `one request at ${size}`).toBeLessThanOrEqual(size);
    }
  });

  test('every screen names itself in the browser tab', async ({ page }) => {
    await page.goto('/hotlines');
    await expect(page).toHaveTitle('Hotlines · Project Barangay');
    await page.goto('/help');
    await expect(page).toHaveTitle('Request help · Project Barangay');
    // The page itself isn't loaded again, so a screen reader has to be told.
    const said = page.locator('[aria-live="polite"].sr-only').first();
    await expect(said).toBeEmpty();
    await page.getByRole('link', { name: 'Back' }).click();
    await expect(page).toHaveTitle('Project Barangay');
    await expect(said).toHaveText('Project Barangay');
  });

  test("the phone's Back button goes one question back, and the answers are still there", async ({
    page,
  }) => {
    await page.goto('/');
    await page
      .getByRole('link', { name: /^Request help Rescue/ })
      .filter({ visible: true })
      .click();
    await tapNeed(page, 'Medical');
    await page.getByRole('button', { name: 'More people' }).click();
    await nextQuestion(page, 'Where are you?');
    await page.getByLabel('Barangay').selectOption({ label: 'Mabini' });
    await page.getByLabel('Landmark or address').fill('Beside the bridge');
    await nextQuestion(page, 'How can they reach you?');

    await page.goBack();
    await expect(page.getByLabel('Landmark or address')).toHaveValue('Beside the bridge');
    await expect(page.getByLabel('Barangay').locator('option:checked')).toHaveText('Mabini');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('heading', { name: 'How many people need help?' })).toBeVisible();
    await nextQuestion(page, 'Where are you?');
    await nextQuestion(page, 'How can they reach you?');
    await page.getByRole('button', { name: 'Send request for help' }).click();
    await expect(page.getByText('What you sent')).toBeVisible();
    await expect(page.getByText('2 people')).toBeVisible();

    // Sent: Back leads Home, never into the questions again.
    await page.goBack();
    await expect(page.getByRole('link', { name: /^Your request: Medical/ })).toBeVisible();
  });

  test('on a phone the menu stays at the bottom, with 911 in the middle of it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    const menu = page.getByRole('navigation', { name: 'Main menu' }).filter({ visible: true });
    await expect(menu.getByRole('link', { name: /911/ })).toHaveAttribute('href', 'tel:911');
    for (const [place, path] of [
      ['Centers', '/centers'],
      ['Hotlines', '/hotlines'],
      // Someone new registers first; the menu still says they are at "Me".
      ['Me', '/setup?next=/me'],
      ['Home', '/'],
    ] as const) {
      const link = menu.getByRole('link', { name: place, exact: true });
      await link.click();
      await expect(page).toHaveURL(path);
      await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(link).toBeInViewport({ ratio: 1 });
    }
  });
});
