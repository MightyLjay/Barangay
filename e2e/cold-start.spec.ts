import { expect, test } from '@playwright/test';

/**
 * The demo's API sleeps on its free plan and takes about 30 seconds to wake. A first-time visitor
 * who arrives then must be told the server is starting (not that their internet is down), and the
 * page must fill in by itself, including the one-click staff sign-in.
 */
test('a first visit while the server is asleep says so and recovers by itself', async ({
  page,
  context,
}) => {
  let asleep = true;
  await context.route('**/api/v1/**', async (route) => {
    // What the host answers while it wakes the server.
    if (asleep) return route.fulfill({ status: 502, body: 'Bad Gateway' });
    if (!route.request().url().endsWith('/bootstrap')) return route.continue();
    // The one-click sign-in shows on the demo only, so mark the server's answer as the demo's.
    const headers = { ...route.request().headers() };
    delete headers['if-none-match'];
    delete headers['if-modified-since'];
    const response = await route.fetch({ headers });
    const json = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...json, demo: true } });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Connecting to the server' })).toBeVisible();
  await expect(page.getByText(/Can't reach the server yet/)).toBeVisible();
  await expect(page.getByText(/No connection/)).toBeHidden();
  await expect(page.getByText(/Connect to the internet once/)).toBeHidden();

  await page.goto('/staff/login');
  await expect(page.getByText(/^Connecting to the server\. If it was asleep/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try as admin' })).toBeHidden();

  // The server is awake: nobody has to reload anything.
  asleep = false;
  await expect(page.getByRole('button', { name: 'Try as admin' })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/^Connecting to the server\. If it was asleep/)).toBeHidden();
  await expect(page.getByText(/Can't reach the server yet/)).toBeHidden();
});
