import { beforeEach, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { createHelpRequest, type HelpForm } from '../src/lib/help';
import { reportReachable } from '../src/lib/connectivity';
import { flushOutbox, retrySoon } from '../src/lib/outbox';
import { sendPhotos } from '../src/lib/photos';
import { accept, type SentOp } from './server';

const FORM: HelpForm = {
  type: 'rescue',
  peopleCount: 5,
  barangayId: 2,
  landmark: null,
  lat: null,
  lng: null,
  accuracyM: null,
  notes: null,
  reporterName: null,
  reporterPhone: null,
};
beforeEach(() => reportReachable(true));

const photo = () => ({ bytes: new Uint8Array([0xff, 0xd8, 1]).buffer, width: 1, height: 1 });

it('a photo whose request arrives while another one uploads goes right after it', async () => {
  const uploads: (() => void)[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/photo')) {
      if (uploads.length === 0) await new Promise<void>((resolve) => uploads.push(resolve));
      return new Response(null, { status: 204 });
    }
    const { ops } = JSON.parse(init.body as string) as { ops: SentOp[] };
    return new Response(JSON.stringify(accept(ops)));
  });
  const first = await createHelpRequest(FORM, photo());
  await vi.waitFor(() => expect(uploads).toHaveLength(1)); // slow, on 2G
  const second = await createHelpRequest({ ...FORM, type: 'medical' }, photo());
  await flushOutbox();
  expect(await db.helpRequests.get(second)).toMatchObject({ delivery: 'sent' });

  uploads[0]!();
  await vi.waitFor(async () => {
    expect(await db.photos.get(first)).toMatchObject({ state: 'sent' });
    expect(await db.photos.get(second)).toMatchObject({ state: 'sent' });
  });
});

/** The request got through; its photo gets this answer. */
async function photoAnswered(answer: () => Response) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/photo')) return answer();
    const { ops } = JSON.parse(init.body as string) as { ops: SentOp[] };
    return new Response(JSON.stringify(accept(ops)));
  });
  const id = await createHelpRequest(FORM, photo());
  await flushOutbox();
  await sendPhotos();
  return id;
}

it('a photo that meets a Wi-Fi login page waits, and goes when the signal is real', async () => {
  let portal = true;
  const id = await photoAnswered(() =>
    portal
      ? new Response('<html>Sign in</html>', { status: 403 })
      : new Response(null, { status: 204 }),
  );
  expect(await db.photos.get(id)).toMatchObject({ state: 'pending' });
  portal = false;
  await retrySoon(0);
  await sendPhotos();
  expect(await db.photos.get(id)).toMatchObject({ state: 'sent' });
});

it('a photo the host calls too big is not sent again and again', async () => {
  const id = await photoAnswered(() => new Response('<html>Too large</html>', { status: 413 }));
  expect(await db.photos.get(id)).toMatchObject({ state: 'rejected' });
});
