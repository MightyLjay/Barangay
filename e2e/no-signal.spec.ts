import { expect, test } from '@playwright/test';
import { answerHelp, uniqueTag } from './helpers';

/**
 * The public demo's "No signal" switch: a visitor turns the signal off, asks for help, watches the
 * request wait on the phone, and sees it go out when they bring the signal back. The switch shows
 * on the demo only, so this test marks the server's answer as the demo's.
 */
test('the demo switch holds a help request with no signal and sends it when signal is back', async ({
  page,
  context,
}) => {
  await context.route('**/api/v1/bootstrap', async (route) => {
    // Ask without the browser's ETag, so there is always a body to mark as the demo's.
    const headers = { ...route.request().headers() };
    delete headers['if-none-match'];
    delete headers['if-modified-since'];
    const response = await route.fetch({ headers });
    const json = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...json, demo: true } });
  });

  await page.goto('/');
  await expect(page.getByText('Typhoon: Demo Typhoon')).toBeVisible();
  await page.getByRole('button', { name: 'Try with no signal' }).click();
  await expect(page.getByText(/Signal switched off for the demo/)).toBeVisible();

  // The switch lasts for the tab: a new page load is still offline.
  const landmark = uniqueTag('Blue gate by the chapel');
  await page.goto('/help');
  await expect(page.getByText(/Signal switched off for the demo/)).toBeVisible();
  await answerHelp(page, 'Medical', { barangay: 'Mabini', landmark });
  await page.getByRole('button', { name: 'Send request for help' }).click();

  await expect(page).toHaveURL(/\/help\/[0-9a-f-]{36}$/);
  await expect(page.getByText('No reference number yet')).toBeVisible();
  await expect(page.getByText(/saved on this phone, waiting for signal/)).toBeVisible();

  // Signal back: the phone sends it without the person doing anything else.
  await page.getByRole('button', { name: 'Bring the signal back' }).click();
  await expect(page.getByText(/Ref\. #\d+/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/waiting for signal/)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Try with no signal' })).toBeVisible();
});
