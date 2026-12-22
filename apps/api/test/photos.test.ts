import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES, type HelpRequestInput } from '@barangay/shared';
import { ADMIN, RESPONDER, startTestApp, type TestApp } from './helpers';

let app: TestApp;
let admin: string;
let responder: string;
beforeAll(async () => {
  app = await startTestApp();
  admin = await app.login(ADMIN);
  responder = await app.login(RESPONDER);
});
afterAll(() => app.close());

function newDevice() {
  const id = randomUUID();
  return `${id}.${randomBytes(32).toString('base64url')}`;
}

/** Bytes that start like a JPEG (FF D8 FF), which is all the server checks. */
function jpeg(size = 4000) {
  const bytes = randomBytes(size);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  return bytes;
}

async function makeRequest(device: string, barangayId = 1): Promise<string> {
  const data: HelpRequestInput = {
    id: randomUUID(),
    type: 'rescue',
    peopleCount: 2,
    barangayId,
    landmark: 'Photo test',
    lat: null,
    lng: null,
    accuracyM: null,
    notes: null,
    reporterName: null,
    reporterPhone: null,
    at: new Date().toISOString(),
  };
  const res = await app.call('POST', '/sync/push', {
    device,
    body: { ops: [{ opId: randomUUID(), type: 'help_request.create', data }] },
  });
  expect(res.body.results[0].status).toBe('applied');
  return data.id;
}

function upload(id: string, body: Uint8Array, device?: string, type = 'image/jpeg') {
  return fetch(`${app.base}/residents/me/help-requests/${id}/photo`, {
    method: 'PUT',
    headers: { 'content-type': type, ...(device ? { 'x-device-token': device } : {}) },
    body,
  });
}

function getPhoto(id: string, token: string) {
  return fetch(`${app.base}/help-requests/${id}/photo`, {
    headers: { authorization: `Bearer ${token}` },
  });
}

describe('photos on help requests', () => {
  it('the phone that made a request sends its photo; staff see it and the list says so', async () => {
    const device = newDevice();
    const id = await makeRequest(device);
    const photo = jpeg();

    expect((await upload(id, photo, device)).status).toBe(204);
    const res = await getPhoto(id, admin);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/jpeg');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(Buffer.from(await res.arrayBuffer()).equals(photo)).toBe(true);

    const list = await app.call('GET', '/help-requests', { token: admin });
    const item = list.body.items.find((r: { id: string }) => r.id === id);
    expect(item.hasPhoto).toBe(true);

    // Sending again replaces it.
    const second = jpeg(3000);
    expect((await upload(id, second, device)).status).toBe(204);
    expect(Buffer.from(await (await getPhoto(id, admin)).arrayBuffer()).equals(second)).toBe(true);
  });

  it('refuses another phone, no phone, a non-JPEG and an oversized photo', async () => {
    const device = newDevice();
    const id = await makeRequest(device);

    const stranger = newDevice();
    await makeRequest(stranger); // a registered phone, but not this request's
    expect((await upload(id, jpeg(), stranger)).status).toBe(404);
    expect((await upload(id, jpeg())).status).toBe(401);

    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...randomBytes(100)]);
    expect((await upload(id, png, device)).status).toBe(400);
    expect((await upload(id, jpeg(), device, 'image/png')).status).toBe(400);

    const tooBig = await upload(id, jpeg(PHOTO_MAX_BYTES + 1), device);
    expect(tooBig.status).toBe(413);
    expect(((await tooBig.json()) as { error: string }).error).toBe('payload_too_large');

    expect((await getPhoto(id, admin)).status).toBe(404); // nothing was kept
  });

  it('keeps a photo from responders outside the barangay', async () => {
    const device = newDevice();
    // Santa Cruz (3) is outside the demo responder's Poblacion and San Isidro.
    const id = await makeRequest(device, 3);
    expect((await upload(id, jpeg(), device)).status).toBe(204);
    expect((await getPhoto(id, responder)).status).toBe(404);
    expect((await getPhoto(id, admin)).status).toBe(200);
  });

  it('a photo on a report merged into another request is announced there', async () => {
    const device = newDevice();
    const main = await makeRequest(newDevice());
    const report = await makeRequest(device);
    const plain = await makeRequest(newDevice());
    expect((await upload(report, jpeg(), device)).status).toBe(204);
    for (const id of [report, plain]) {
      const merged = await app.call('POST', `/help-requests/${id}/merge`, {
        token: admin,
        body: { intoId: main },
      });
      expect(merged.status).toBe(200);
    }
    const detail = await app.call('GET', `/help-requests/${main}`, { token: admin });
    expect(detail.body.duplicates).toMatchObject([
      { id: report, hasPhoto: true },
      { id: plain, hasPhoto: false },
    ]);
  });

  it('"remove my information" deletes the photos too', async () => {
    const device = newDevice();
    const id = await makeRequest(device);
    expect((await upload(id, jpeg(), device)).status).toBe(204);

    const erase = await fetch(`${app.base}/residents/me`, {
      method: 'DELETE',
      headers: { 'x-device-token': device },
    });
    expect(erase.status).toBe(204);
    expect((await getPhoto(id, admin)).status).toBe(404);
    const list = await app.call('GET', '/help-requests', { token: admin });
    expect(list.body.items.find((r: { id: string }) => r.id === id).hasPhoto).toBe(false);
  });
});
