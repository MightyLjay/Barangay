import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SUPPLY_ITEMS,
  type DashboardSummary,
  type Facility,
  type Incident,
} from '@barangay/shared';
import StaffReport from '../src/staff/report/StaffReport';
import { RESPONDER_USER, field, openScreens, pageText, signedIn, until } from './screen';
import { noSignal, stubServer } from './server';

const storm: Incident = {
  id: 3,
  name: 'Typhoon Ofel',
  type: 'typhoon',
  status: 'closed',
  windSignal: null,
  startedAt: '2026-11-01T00:00:00.000Z',
  closedAt: '2026-11-01T03:00:00.000Z',
};

const summary: DashboardSummary = {
  incident: storm,
  from: storm.startedAt,
  helpRequests: {
    total: 9,
    byStatus: { new: 1, acknowledged: 0, en_route: 1, resolved: 6, cancelled: 1 },
    byType: [{ type: 'rescue', open: 2, total: 9 }],
    peopleWaiting: 5,
    oldestWaitingAt: null,
    medianAckMinutes: 12,
    possibleDuplicates: 0,
    unverified: 0,
  },
  checkIns: { safe: 0, evacuated: 0 },
  evacuationCenters: { open: 0, full: 0, closed: 0, capacity: 0, headcount: 0 },
  barangays: [],
  report: {
    peopleHelped: 23,
    needs: [{ type: 'rescue', total: 9, open: 2, peopleOpen: 5, resolved: 6 }],
    answered: { under15: 4, under30: 3, under60: 0, under120: 0, over120: 1 },
    periods: {
      hours: 1,
      items: [
        { from: '2026-11-01T00:00:00.000Z', received: 7, open: 7 },
        { from: '2026-11-01T01:00:00.000Z', received: 2, open: 3 },
        { from: '2026-11-01T02:00:00.000Z', received: 0, open: 2 },
      ],
    },
  },
  generatedAt: '2026-12-22T01:00:00.000Z',
};

afterEach(() => void vi.unstubAllEnvs());
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await signedIn();
});

function openReport(data: DashboardSummary = summary, facilities: Facility[] = []) {
  stubServer((path) => {
    if (path.startsWith('/dashboard/summary')) return { body: data };
    if (path === '/incidents') return { body: [storm] };
    if (path === '/facilities') return { body: facilities };
    return noSignal();
  });
  openScreens({ '/': createElement(StaffReport) }, '/');
  return until(() => expect(pageText()).toContain('Typhoon Ofel'));
}
const center = (id: number, changes: Partial<Facility>): Facility => ({
  id,
  kind: 'evacuation_center',
  name: `Center ${id}`,
  barangayId: 1,
  landmark: null,
  lat: null,
  lng: null,
  capacity: null,
  headcount: null,
  status: 'open',
  scheduleText: null,
  availableItemsText: null,
  supplies: [],
  contactPhone: null,
  version: 1,
  updatedAt: storm.startedAt,
  archived: false,
  ...changes,
});
const section = (name: string) =>
  document.getElementById(name)!.closest('section')!.textContent!.replace(/\s+/g, ' ');

describe('the situation report', () => {
  it('takes every figure from the server, also when the requests are long off this phone', async () => {
    await openReport();
    expect(pageText()).toContain('23 people helped');
    expect(section('by-need')).toContain('Rescue256'); // open, people in need, resolved
    expect(section('ack-times')).toContain('Under 15 min4');
    expect(section('ack-times')).toContain('Over 2 hours1');
    expect(section('ack-times')).toContain('Not yet seen1');
    expect(section('per-hour')).toContain('9 requests in this period; at most 7 in one period.');
    expect(section('per-hour')).toContain('Requests per hour');
  });

  it('can be opened for the only emergency after it is closed', async () => {
    await openReport();
    await until(() => expect(field(/^Show/).textContent).toContain('Typhoon Ofel'));
  });

  it("lists only a responder's own centers, like the total above them", async () => {
    await signedIn(RESPONDER_USER);
    await openReport(summary, [center(1, {}), center(2, { barangayId: 2 })]);
    await until(() => expect(section('report-centers')).toContain('Center 1'));
    expect(section('report-centers')).not.toContain('Center 2');
  });

  it('shows the people in a center without a known capacity', async () => {
    await openReport(summary, [center(1, { headcount: 60 })]);
    await until(() => expect(section('report-centers')).toContain('60 people'));
  });

  it('does not say supplies are fine when nobody recorded any', async () => {
    await openReport(summary, [
      center(1, {}),
      center(2, { supplies: [{ item: SUPPLY_ITEMS[0], level: 'plenty' }] }),
    ]);
    await until(() => expect(section('report-centers')).toContain('Center 2'));
    expect(section('report-centers')).toMatch(
      /Center 1.*Supplies: nothing recorded.*Center 2.*Supplies: none low or out/,
    );
  });

  it('prints Philippine time, whatever the clock of the computer is set to', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(new Date(storm.startedAt).getHours()).toBe(20);
    await openReport();
    expect(pageText()).toContain('Nov 1, 2026, 8:00 AM to Nov 1, 2026, 11:00 AM');
    expect(section('per-hour')).toContain('8 AM');
  });
});
