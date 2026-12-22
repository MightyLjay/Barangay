import { expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { createHelpRequest, type HelpForm } from '../src/lib/help';
import { flushOutbox } from '../src/lib/outbox';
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
