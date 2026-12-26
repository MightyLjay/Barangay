import { createElement } from 'react';
import { beforeEach, expect, it } from 'vitest';
import type { Alert } from '@barangay/shared';
import { AlertList } from '../src/components/HomeAlerts';
import { db } from '../src/lib/db';
import { all, openScreens, pageText, until } from './screen';

const MINUTE = 60_000;

/** `minutes`: how long ago it was sent; `barangay`: only for that one. */
const alert = (id: number, minutes: number, barangay?: number) =>
  ({
    id,
    severity: 'warning',
    bodyEn: `Alert ${id}`,
    bodyTl: null,
    targetBarangayIds: barangay ? [barangay] : [],
    createdAt: new Date(Date.now() - minutes * MINUTE).toISOString(),
  }) as unknown as Alert;

const saveAlerts = (alerts: Alert[]) =>
  db.meta.put({
    key: 'reference',
    org: { name: 'San Rafael' } as never,
    incident: {
      id: 1,
      type: 'typhoon',
      name: 'Ofel',
      startedAt: new Date(Date.now() - 600 * MINUTE).toISOString(),
    },
    alerts,
    fetchedAt: Date.now(),
  } as never);

beforeEach(() => db.meta.clear());

it('lists the newest five alerts, newest first, however many the barangays got', async () => {
  // Five for everyone and two for each of three barangays: a phone without a profile gets them all.
  await saveAlerts([
    ...[1, 2, 3, 4, 5].map((id) => alert(id, id * 10)),
    ...[6, 7, 8].flatMap((id) => [alert(id, id * 10, id), alert(id + 10, id * 10 + 5, id)]),
  ]);
  const { page } = openScreens({ '/': createElement(AlertList) }, '/');
  await until(() => expect(pageText()).toContain('Alert 1'));
  expect(page.innerHTML).not.toContain('undefined');
  expect(all('[data-alert]', /./).map((item) => item.dataset.alert)).toEqual([
    '1',
    '2',
    '3',
    '4',
    '5',
  ]);
});
