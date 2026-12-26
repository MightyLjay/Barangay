// The functions passed to evaluate() run in the page, so they need the browser's types.
/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import { answerHelp, signInStaff, uniqueTag } from './helpers';

/**
 * A photo with a help request: picked on the phone, made small there, sent after the request,
 * and shown to the responder. The test picture is a large PNG drawn in the browser, so the phone
 * has to shrink it and turn it into a JPEG, as it would a camera photo.
 */
test('a photo goes with a help request and the responder sees it', async ({ browser }) => {
  const residentContext = await browser.newContext();
  const resident = await residentContext.newPage();
  const landmark = uniqueTag('Photo test, behind the market');

  await resident.goto('/help');
  const png = await resident.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2000;
    canvas.height = 1500;
    const context = canvas.getContext('2d')!;
    const sky = context.createLinearGradient(0, 0, 0, 1500);
    sky.addColorStop(0, '#9fb8cf');
    sky.addColorStop(1, '#3f5f7a');
    context.fillStyle = sky;
    context.fillRect(0, 0, 2000, 1500);
    context.fillStyle = '#6b5a45';
    context.fillRect(300, 500, 900, 700);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });

  await answerHelp(resident, 'Rescue', { barangay: 'Poblacion', landmark });
  await resident.locator('input[type="file"]').setInputFiles({
    name: 'flood.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  const preview = resident.getByRole('img', { name: 'The photo you added to this request' });
  await expect(preview).toBeVisible();
  await expect(resident.getByText(/^Photo added · \d+ KB$/)).toBeVisible();
  // Made small on the phone: longest side 1,024 px.
  expect(await preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1024);

  await resident.getByRole('button', { name: 'Send request for help' }).click();
  const refLine = resident.getByText(/Ref\. #\d+/).first();
  await expect(refLine).toBeVisible({ timeout: 20_000 });
  const ref = /#(\d+)/.exec((await refLine.textContent()) ?? '')![1]!;
  // The photo goes after the request.
  await expect(resident.getByText('Sent with your request.')).toBeVisible({ timeout: 20_000 });

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await signInStaff(staff, 'admin');
  const card = staff.getByRole('link', { name: new RegExp(`#${ref}\\b`) });
  await expect(card.getByText('Photo', { exact: true })).toBeVisible({ timeout: 20_000 });
  await card.click();
  const photo = staff.getByRole('img', { name: `Photo the resident sent with request #${ref}` });
  await expect(photo).toBeVisible({ timeout: 20_000 });
  expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1024);

  await residentContext.close();
  await staffContext.close();
});
