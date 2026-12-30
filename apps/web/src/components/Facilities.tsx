import { useTranslation } from 'react-i18next';
import { Navigation, Phone } from 'lucide-react';
import { effectiveFacilityStatus, type Facility, type FacilityStatus } from '@barangay/shared';
import { serverNow } from '../lib/clock';
import {
  directionsUrl,
  formatCount,
  formatDistance,
  formatPhone,
  formatRelativeTime,
  telHref,
} from '../lib/format';
import { SupplyList } from './Supplies';

/*
 * Evacuation centers and relief points. The first thing in each row answers the question people
 * open the list with: how many still fit there, or when it is open.
 */

/** People over capacity as a bar. Width by SVG attribute: the CSP forbids inline styles. */
export function SpaceBar({
  headcount,
  capacity,
  full,
}: {
  headcount: number;
  capacity: number;
  full: boolean;
}) {
  const share = capacity > 0 ? Math.min(100, (headcount / capacity) * 100) : 0;
  return (
    <svg aria-hidden="true" className="h-2 w-full">
      <rect width="100%" height="100%" rx="4" className="fill-rule" />
      <rect
        width={`${share > 0 ? Math.max(share, 2) : 0}%`}
        height="100%"
        rx="4"
        className={full ? 'fill-ink' : 'fill-safe'}
      />
    </svg>
  );
}

/** Open in green, full on yellow, closed in quiet ink: always with the word. */
export function FacilityStatusFlag({ status }: { status: FacilityStatus }) {
  const { t } = useTranslation();
  const look = {
    open: 'bg-safe-wash text-safe-dark',
    full: 'bg-signal text-ink',
    closed: 'bg-wash text-ink-2',
  }[status];
  return (
    <span
      className={`inline-flex min-h-8 items-center rounded-full px-3.5 text-sm font-semibold whitespace-nowrap ${look}`}
    >
      {t(`centers.status.${status}`)}
    </span>
  );
}

/** "180 spaces left" in large figures, the people there now under it. */
function Space({ facility, status }: { facility: Facility; status: FacilityStatus }) {
  const { t, i18n } = useTranslation();
  const { headcount, capacity } = facility;
  const known = capacity != null && capacity > 0;
  const free = known ? Math.max(0, capacity - (headcount ?? 0)) : null;
  const open = status === 'open';
  const counted = open && free !== null;
  return (
    <div className="flex flex-col">
      {/* A word ("Puno na") is wider than a figure: smaller, and what it means may go under it. */}
      <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 sm:flex-col">
        <span
          className={`${counted ? 'text-5xl' : 'text-4xl'} leading-none font-bold tracking-[-0.04em] whitespace-nowrap ${open ? 'text-safe' : 'text-ink-2'}`}
        >
          {counted ? formatCount(free, i18n.language) : t(`centers.status.${status}`)}
        </span>{' '}
        <span className="text-base leading-tight">
          {open
            ? free === null
              ? t('home.spaceUnknown')
              : t('home.spacesLeft', { count: free })
            : t(status === 'full' ? 'home.noSpaces' : 'home.notOpen')}
        </span>
      </p>
      {known && (
        <div className="mt-3 flex max-w-xs flex-col gap-1.5">
          {headcount != null && (
            <SpaceBar headcount={headcount} capacity={capacity} full={status === 'full'} />
          )}
          <span className="text-sm text-ink-2">
            {headcount == null
              ? t('centers.capacity', { capacity })
              : t('centers.occupancy', {
                  headcount: formatCount(headcount, i18n.language),
                  capacity: formatCount(capacity, i18n.language),
                })}
          </span>
        </div>
      )}
    </div>
  );
}

const actionClass =
  'flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-5 text-base font-semibold whitespace-nowrap transition-colors duration-150 sm:flex-none';

export function FacilityRows({
  rows,
  kind,
  barangayNames,
}: {
  rows: { facility: Facility; distance: number | null }[];
  kind: Facility['kind'];
  barangayNames: Map<number, string>;
}) {
  const { t, i18n } = useTranslation();
  const center = kind === 'evacuation_center';

  return (
    <ul className="flex flex-col divide-y-2 divide-rule">
      {rows.map(({ facility, distance }) => {
        const status = effectiveFacilityStatus(facility);
        const barangay = barangayNames.get(facility.barangayId);
        const place = [barangay && `Brgy. ${barangay}`, facility.landmark]
          .filter(Boolean)
          .join(' · ');
        return (
          <li
            key={facility.id}
            className="grid grid-cols-1 gap-x-8 gap-y-4 py-7 first:pt-0 sm:grid-cols-[12rem_minmax(0,1fr)]"
          >
            <div className="flex min-w-0 flex-col gap-1.5 sm:col-start-2 sm:row-start-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <h3 className="text-heading">{facility.name}</h3>
                {/* Full and Closed are already the large words of a center's row. */}
                {(!center || status === 'open') && <FacilityStatusFlag status={status} />}
              </div>
              {place && <p className="text-base text-ink-2">{place}</p>}
              {distance != null && (
                <p className="text-base font-semibold text-safe">
                  {t('centers.distance', { distance: formatDistance(distance) })}
                </p>
              )}
              {(facility.supplies?.length ?? 0) > 0 ? (
                <div className="mt-2">
                  <SupplyList supplies={facility.supplies} />
                </div>
              ) : (
                facility.availableItemsText && (
                  <p className="mt-1 text-base">
                    <span className="font-semibold">{t('centers.items')}:</span>{' '}
                    {facility.availableItemsText}
                  </p>
                )
              )}
            </div>

            <div className="sm:row-span-2 sm:row-start-1">
              {center ? (
                <Space facility={facility} status={status} />
              ) : (
                <p className="flex flex-col">
                  <span className="text-sm text-ink-2">{t('centers.schedule')}</span>
                  <span className="text-lg leading-snug font-semibold">
                    {facility.scheduleText || '—'}
                  </span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:col-start-2">
              <a
                href={directionsUrl(facility)}
                target="_blank"
                rel="noreferrer"
                className={`${actionClass} bg-safe text-white hover:bg-safe-dark`}
              >
                <Navigation aria-hidden="true" className="size-5" />
                {t('centers.directions')}
              </a>
              {facility.contactPhone && (
                <a
                  href={telHref(facility.contactPhone)}
                  aria-label={t('hotlines.callAria', {
                    label: facility.name,
                    number: formatPhone(facility.contactPhone),
                  })}
                  className={`${actionClass} border-2 border-ink hover:bg-wash`}
                >
                  <Phone aria-hidden="true" className="size-5" />
                  {t('common.call')}
                </a>
              )}
              <p className="basis-full text-sm text-ink-2 xl:basis-auto xl:pl-2">
                {t('centers.updated', {
                  time: formatRelativeTime(facility.updatedAt, i18n.language, serverNow()),
                })}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
