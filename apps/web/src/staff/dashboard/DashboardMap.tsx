import { useEffect, useLayoutEffect, useRef } from 'react';
import L from 'leaflet';
// A separate stylesheet that loads with this chunk (a <link>, which the CSP allows — an injected
// <style> it would block). Residents never download it.
import 'leaflet/dist/leaflet.css';
import './map.css';
import type { Facility, HelpRequestStatus } from '@barangay/shared';
import { effectiveFacilityStatus } from '@barangay/shared';
import { FACILITY_COLORS, STATUS_COLORS } from './colors';

/**
 * OpenStreetMap's public tiles are fine for a light, interactive admin map (with attribution),
 * but forbid bulk or offline downloading — so tiles are never cached by our service worker.
 * A deployment with many users should point VITE_MAP_TILE_URL at its own provider.
 */
const TILE_URL: string =
  import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION: string =
  import.meta.env.VITE_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  status: HelpRequestStatus;
};

export type Popup = { title: string; lines: string[] };

type Props = {
  pins: MapPin[];
  facilities: Facility[];
  /** Where to look when there is nothing to show yet (the municipality's center). */
  fallbackCenter: [number, number];
  describePin: (pin: MapPin) => Popup;
  describeFacility: (facility: Facility) => Popup;
  openLabel: string;
  onOpenRequest: (id: string) => void;
  label: string;
};

/** Builds popup content with textContent only: names and landmarks are typed by the public. */
function popupElement(popup: Popup, action?: { label: string; onClick: () => void }) {
  const root = document.createElement('div');
  root.className = 'flex flex-col gap-1 text-sm text-ink';
  const title = document.createElement('strong');
  title.className = 'text-base text-ink';
  title.textContent = popup.title;
  root.appendChild(title);
  for (const line of popup.lines) {
    const p = document.createElement('span');
    p.textContent = line;
    root.appendChild(p);
  }
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className =
      'mt-1 min-h-11 rounded-full bg-safe px-4 text-sm font-semibold text-white hover:bg-safe-dark';
    button.textContent = action.label;
    button.addEventListener('click', action.onClick);
    root.appendChild(button);
  }
  return root;
}

export default function DashboardMap(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  /** What the view was last fitted to. The requests come last, and may be slower than the centers. */
  const fitted = useRef<'nothing' | 'centers' | 'requests'>('nothing');
  // The newest props for the map's event handlers, updated after each render.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const instance = L.map(container.current!, {
      // A scrolling page must not get stuck zooming the map; use the + / − buttons instead.
      scrollWheelZoom: false,
    });
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(instance);
    // Requests matter more than places: draw them above the center markers (z-index 600).
    instance.createPane('requests').style.zIndex = '650';
    markers.current = L.layerGroup().addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      fitted.current = 'nothing';
    };
  }, []);

  // Redraw only when something on the map actually changed, so a popup someone is reading
  // does not close on every 30-second refresh.
  const key = JSON.stringify([
    props.pins.map((p) => [p.id, p.status, p.lat, p.lng]),
    props.facilities.map((f) => [f.id, f.version, f.lat, f.lng]),
  ]);

  useEffect(() => {
    const instance = map.current;
    const group = markers.current;
    if (!instance || !group) return;
    const { pins, facilities, describePin, describeFacility, openLabel, onOpenRequest } =
      latest.current;
    group.clearLayers();
    const points: L.LatLngTuple[] = [];

    for (const facility of facilities) {
      if (facility.lat == null || facility.lng == null) continue;
      const color = FACILITY_COLORS[effectiveFacilityStatus(facility)];
      const icon = L.divIcon({
        className: '',
        iconSize: [32, 32], // room for a thumb around the 18 px square
        // Square = place; circle = request. Shape, not only color, tells them apart.
        html: facilityMarker(color),
      });
      L.marker([facility.lat, facility.lng], { icon, title: facility.name, keyboard: true })
        .bindPopup(popupElement(describeFacility(facility)))
        .addTo(group);
      points.push([facility.lat, facility.lng]);
    }

    for (const pin of pins) {
      L.circleMarker([pin.lat, pin.lng], {
        pane: 'requests',
        radius: 11,
        color: '#13211c', // an ink ring: the yellow and the light green would be lost on the map
        weight: 2.5,
        fillColor: STATUS_COLORS[pin.status],
        fillOpacity: 1,
      })
        .bindPopup(
          popupElement(describePin(pin), {
            label: openLabel,
            onClick: () => onOpenRequest(pin.id),
          }),
        )
        .addTo(group);
      points.push([pin.lat, pin.lng]);
    }

    if (points.length === 0) {
      if (fitted.current === 'nothing') instance.setView(latest.current.fallbackCenter, 14);
    } else if (fitted.current === 'nothing' || (fitted.current === 'centers' && pins.length > 0)) {
      instance.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 16 });
      fitted.current = pins.length > 0 ? 'requests' : 'centers';
    }
    // `key` is the pins' content: redraw when a pin changes, not on every new array.
    // eslint-disable-next-line react/exhaustive-effect-dependencies
  }, [key]);

  // `isolate`: Leaflet's layers use z-index 400–1000; keep them inside the map so they never
  // cover the sticky 911 bar.
  return (
    <div
      ref={container}
      role="group"
      aria-label={props.label}
      // Someone is looking around: the view is theirs from now on.
      onPointerDown={() => {
        fitted.current = 'requests';
      }}
      className="isolate h-[26rem] w-full overflow-hidden rounded-md lg:h-full lg:min-h-[34rem]"
    />
  );
}

/**
 * A facility's square marker, built with the DOM rather than an HTML string: the Content-Security-
 * Policy (no 'unsafe-inline' styles) blocks style="" in parsed HTML, but not styles set from code.
 */
function facilityMarker(color: string): HTMLElement {
  const square = document.createElement('span');
  Object.assign(square.style, {
    display: 'block',
    width: '18px',
    height: '18px',
    margin: '7px', // in the middle of its 32 px
    borderRadius: '3px',
    background: color,
    border: '2px solid #fff',
    boxShadow: '0 0 0 1px #13211c',
  });
  return square;
}
