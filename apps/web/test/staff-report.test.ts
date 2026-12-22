import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardSummary, Incident } from '@barangay/shared';
import StaffReport from '../src/staff/report/StaffReport';
import { openScreens, pageText, signedIn, until } from './screen';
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

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await signedIn();
});

function openReport(data: DashboardSummary = summary) {
  stubServer((path) => {
    if (path.startsWith('/dashboard/summary')) return { body: data };
    if (path === '/incidents') return { body: [storm] };
    if (path === '/facilities') return { body: [] };
    return noSignal();
  });
  openScreens({ '/': createElement(StaffReport) }, '/');
  return until(() => expect(pageText()).toContain('Typhoon Ofel'));
}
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
});
