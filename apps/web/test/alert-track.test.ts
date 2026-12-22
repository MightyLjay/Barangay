import { createElement } from 'react';
import { beforeEach, expect, it } from 'vitest';
import type { Alert } from '@barangay/shared';
import { AlertTrack } from '../src/components/AlertTrack';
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

it('draws the newest five alerts, however many the barangays got', async () => {
  // Five for everyone and two for each of three barangays: a phone without a profile gets them all.
  await saveAlerts([
    ...[1, 2, 3, 4, 5].map((id) => alert(id, id * 10)),
    ...[6, 7, 8].flatMap((id) => [alert(id, id * 10, id), alert(id + 10, id * 10 + 5, id)]),
  ]);
  const { page } = openScreens({ '/': createElement(AlertTrack) }, '/');
  await until(() => expect(pageText()).toContain('Alert 1'));
  // The start of the emergency, five alerts and "now": all in one row with a line through them.
  const points = page.querySelectorAll('[id^="bulletin-point-"]');
  expect(points).toHaveLength(7);
  expect(page.innerHTML).not.toContain('undefined');
  expect(all('[id^="bulletin-point-alert-"]', /./).map((p) => p.id.split('-').at(-1))).toEqual([
    '5',
    '4',
    '3',
    '2',
    '1',
  ]);
});
