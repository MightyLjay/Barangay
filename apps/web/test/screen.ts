import { createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, vi } from 'vitest';
import type { StaffHelpRequest, StaffUser } from '@barangay/shared';
import i18n from '../src/i18n';
import '../src/staff/i18n';
import { db } from '../src/lib/db';

/**
 * Opens one staff screen in the test's page, with the phone's storage behind it, for what a screen
 * does with an answer from the server. Whole journeys are the end-to-end tests' job (e2e/).
 */

// Between tests (retry timers, a late ping) there is no signal, never a real request.
globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));

let close: (() => void) | undefined;
afterEach(async () => {
  close?.();
  close = undefined;
  await i18n.changeLanguage('en');
});

type Entry = { pathname: string; state?: unknown };

/** `screens`: path → screen. Starts at `at`; `router.state.location` says where it ended. */
export function openScreens(screens: Record<string, ReactElement>, at: string | Entry) {
  close?.();
  const page = document.createElement('div');
  document.body.append(page);
  const router = createMemoryRouter(
    Object.entries(screens).map(([path, element]) => ({ path, element })),
    { initialEntries: [at] },
  );
  const root = createRoot(page);
  root.render(createElement(RouterProvider, { router }));
  close = () => {
    root.unmount();
    page.remove();
    router.dispose();
  };
  return { page, router };
}

/** Waits for the screen to get there; storage and the server answer a moment later. */
export const until = (check: () => void) => vi.waitFor(check, { timeout: 10_000, interval: 10 });

/**
 * Lets everything that has started finish: the server's answers, storage, the screen. It counts
 * turns of the event loop, not milliseconds, so a busy computer gets as long as it needs.
 */
export async function settled(turns = 15) {
  for (let turn = 0; turn < turns; turn++) {
    await db.transaction('r', db.tables, () => db.staffSession.count()); // after any running write
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

export const pageText = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');

/** The words a screen reader would say for a control. */
function nameOf(element: Element): string {
  const label =
    element.getAttribute('aria-label') ??
    [...((element as HTMLInputElement).labels ?? [])].map((l) => l.textContent).join(' ');
  return (label || (element.textContent ?? '')).replace(/\s+/g, ' ').trim();
}

export function all(selector: string, name: string | RegExp): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(selector)].filter((element) =>
    typeof name === 'string' ? nameOf(element) === name : name.test(nameOf(element)),
  );
}

function one(selector: string, name: string | RegExp): HTMLElement {
  const found = all(selector, name);
  if (found.length !== 1) {
    throw new Error(`${found.length} of "${name}" (${selector}) in: ${pageText().slice(0, 600)}`);
  }
  return found[0]!;
}

export const button = (name: string | RegExp) => one('button, a', name) as HTMLButtonElement;
export const field = (name: string | RegExp) =>
  one('input, select, textarea', name) as HTMLInputElement;

/** Types into (or picks in) a control the way React hears it. */
export function fill(control: HTMLElement, value: string) {
  const prototype = Object.getPrototypeOf(control) as object;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(control, value);
  control.dispatchEvent(
    new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
  );
}

// ── What is on the phone ────────────────────────────────────────────────────────────────────

export const ADMIN_USER: StaffUser = {
  id: '00000000-0000-4000-8000-000000000001',
  orgId: 1,
  name: 'Ana Admin',
  email: 'ana@lgu.test',
  role: 'admin',
  barangayIds: [],
  isActive: true,
};

export const RESPONDER_USER: StaffUser = {
  ...ADMIN_USER,
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Rico Responder',
  email: 'rico@lgu.test',
  role: 'responder',
  barangayIds: [1],
};

let signIns = 0;
/** Signed in on this phone, with two barangays downloaded. */
export async function signedIn(user: StaffUser = ADMIN_USER) {
  await db.staffSession.put({
    key: 'me',
    token: `session-${++signIns}`,
    expiresAt: '2036-01-01T00:00:00.000Z',
    user,
    expired: false,
  });
  await db.barangays.bulkPut(
    ['Poblacion', 'Mabini'].map((name, i) => ({
      id: i + 1,
      name,
      psgcCode: null,
      centerLat: null,
      centerLng: null,
      archived: false,
    })),
  );
}

let nextRef = 1001;
/** A request as the staff list keeps it. */
export function request(changes: Partial<StaffHelpRequest> = {}): StaffHelpRequest {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    refCode: nextRef++,
    incidentId: null,
    type: 'rescue',
    peopleCount: 3,
    barangayId: 1,
    landmark: null,
    lat: null,
    lng: null,
    accuracyM: null,
    notes: null,
    status: 'new',
    source: 'app',
    verified: true,
    reporterName: null,
    reporterPhone: null,
    clientCreatedAt: now,
    receivedAt: now,
    acknowledgedAt: null,
    resolvedAt: null,
    updatedAt: now,
    assignedTo: null,
    assignedToName: null,
    duplicateOf: null,
    possibleDuplicateOf: null,
    possibleDuplicateRef: null,
    cancelRequested: false,
    hasPhoto: false,
    ...changes,
  };
}
