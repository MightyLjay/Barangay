import { expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import type { PushNotice } from '@barangay/shared';
import { signInStaff } from './helpers';

/**
 * What the real service worker does with a notification. The browser is handed one the way a push
 * service would; that the server sends the right ones is tested in apps/api/test/push.test.ts.
 */

const ORIGIN = () => new URL(test.info().project.use.baseURL!).origin;
const notice: PushNotice = {
  title: 'New request: Rescue',
  body: 'Mabini · 4 people · #1012',
  tag: 'new-request',
  path: '/staff/new', // any staff page will do to see where a tap leads
};

async function workerOf(context: BrowserContext, page: Page): Promise<Worker> {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  return context.serviceWorkers()[0]!;
}

async function deliver(context: BrowserContext, page: Page, data: PushNotice) {
  const browser = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    browser.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const mine = registrations.find((r) => r.scopeURL.startsWith(ORIGIN()) && !r.isDeleted);
      if (mine) resolve(mine.registrationId);
    });
  });
  await browser.send('ServiceWorker.enable');
  await browser.send('ServiceWorker.deliverPushMessage', {
    origin: ORIGIN(),
    registrationId: await registered,
    data: JSON.stringify(data),
  });
}

/** The service worker's own names, as far as they are used here. */
type Shown = { title: string; body: string; tag: string; data: unknown };
type WorkerScope = {
  shown: Shown[];
  registration: { showNotification: (title: string, options: Omit<Shown, 'title'>) => unknown };
  clients: { openWindow: (url: string) => Promise<null> };
  dispatchEvent: (event: Event) => boolean;
};

/** Without a screen Chrome shows no notifications, so this keeps what it is asked to show. */
const keepShown = (worker: Worker) =>
  worker.evaluate(() => {
    const scope = self as unknown as WorkerScope;
    scope.shown = [];
    scope.registration.showNotification = async (title, options) => {
      scope.shown.push({ ...options, title });
    };
  });

const shown = (worker: Worker) =>
  worker.evaluate(() =>
    (self as unknown as WorkerScope).shown.map(({ title, body, tag }) => ({ title, body, tag })),
  );

/** Taps the last notification. Says which address was opened in a new window, if any. */
const tap = (worker: Worker) =>
  worker.evaluate(async () => {
    const scope = self as unknown as WorkerScope;
    let opened: string | null = null;
    scope.clients.openWindow = async (url) => {
      opened = url;
      return null;
    };
    let done: unknown;
    const { data } = scope.shown.pop()!;
    const event = Object.assign(new Event('notificationclick'), {
      notification: { data, close: () => {} },
      waitUntil: (work: unknown) => (done = work),
    });
    scope.dispatchEvent(event);
    await done;
    return opened;
  });

test('a notification shows, refreshes the open list, and a tap opens the request in that tab', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['notifications']);
  await signInStaff(page, 'responder');
  const worker = await workerOf(context, page);
  await keepShown(worker);

  const refreshed = page.waitForRequest(/\/api\/v1\/help-requests\?since=/, { timeout: 10_000 });
  await deliver(context, page, notice);
  await refreshed; // much sooner than the 30 seconds the list waits by itself
  expect(await shown(worker)).toEqual([
    { title: notice.title, body: notice.body, tag: notice.tag },
  ]);

  expect(await tap(worker)).toBeNull();
  await expect(page).toHaveURL(/\/staff\/new$/);
});

test('with no staff screen open, a tap opens the app there and leaves other tabs alone', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/');
  const worker = await workerOf(context, page);
  await keepShown(worker);
  await deliver(context, page, notice);
  await expect.poll(async () => (await shown(worker)).length).toBe(1);
  expect(await tap(worker)).toBe('/staff/new');
  await expect(page).toHaveURL(/\/$/);
});
