import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import L from 'leaflet';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Facility } from '@barangay/shared';
import DashboardMap, { type MapPin } from '../src/staff/dashboard/DashboardMap';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Called when the map moves itself to show everything on it.
const fit = vi.fn<L.Map['fitBounds']>();
let page: HTMLElement;
let root: Root;
beforeEach(() => {
  fit.mockReset().mockReturnThis();
  L.Map.prototype.fitBounds = fit;
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const pin = (id: string, lat: number): MapPin => ({ id, lat, lng: 121.5, status: 'new' });
const center = { id: 1, name: 'Gym', lat: 14, lng: 121, status: 'open', version: 1 } as Facility;

async function draw(pins: MapPin[], facilities: Facility[] = []) {
  await act(async () =>
    root.render(
      createElement(DashboardMap, {
        pins,
        facilities,
        fallbackCenter: [14.6, 121],
        describePin: () => ({ title: '', lines: [] }),
        describeFacility: () => ({ title: '', lines: [] }),
        openLabel: '',
        onOpenRequest: () => {},
        label: 'Map',
      }),
    ),
  );
}

it('moves to the requests when they arrive after the map was drawn, and only once', async () => {
  await draw([]);
  expect(fit).not.toHaveBeenCalled();
  await draw([pin('a', 15)]);
  expect(fit).toHaveBeenCalledTimes(1);
  // Later ones must not move the map away from where the coordinator is looking.
  await draw([pin('a', 15), pin('b', 16)]);
  expect(fit).toHaveBeenCalledTimes(1);
});

it('shows requests that arrive after the centers, unless someone is already looking around', async () => {
  await draw([], [center]);
  expect(fit).toHaveBeenCalledTimes(1);
  await draw([pin('a', 15)], [center]);
  expect(fit).toHaveBeenCalledTimes(2);
});

it('stays where someone moved it', async () => {
  await draw([], [center]);
  page
    .querySelector('[role=group]')!
    .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await draw([pin('a', 15)], [center]);
  expect(fit).toHaveBeenCalledTimes(1);
});

it('gives a thumb room around a center’s small square', async () => {
  // A map draws its markers once it looks somewhere.
  fit.mockImplementation(function (this: L.Map) {
    return this.setView([14, 121], 14);
  });
  await draw([], [center]);
  const marker = page.querySelector<HTMLElement>('.leaflet-marker-icon')!;
  expect(marker.title).toBe('Gym');
  expect([marker.style.width, marker.style.height]).toEqual(['32px', '32px']);
});
