import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { effectiveFacilityStatus, type FacilityStatus } from '@barangay/shared';
import { useReference } from '../hooks/useReference';
import { formatCount } from '../lib/format';

const STATUS_ORDER: Record<FacilityStatus, number> = { open: 0, full: 1, closed: 2 };
const SHOWN = 4;

/**
 * Beside the alert on laptops: how many people still fit in each evacuation center, most room
 * first. A phone has Centers in its menu instead.
 */
export function HomeCenters() {
  const { t, i18n } = useTranslation();
  const { facilities } = useReference();
  const centers = facilities
    .filter((f) => f.kind === 'evacuation_center')
    .map((facility) => ({
      facility,
      status: effectiveFacilityStatus(facility),
      free:
        facility.capacity == null
          ? null
          : Math.max(0, facility.capacity - (facility.headcount ?? 0)),
    }))
    .sort(
      (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (b.free ?? -1) - (a.free ?? -1),
    )
    .slice(0, SHOWN);
  if (centers.length === 0) return null;

  return (
    <ul
      aria-label={t('home.evacuationCenters')}
      className="hidden auto-cols-fr grid-flow-col divide-x-2 divide-rule lg:grid"
    >
      {centers.map(({ facility, status, free }) => {
        const open = status === 'open';
        return (
          <li key={facility.id} className="max-xl:nth-[4]:hidden">
            <Link
              to="/centers"
              className="flex h-full flex-col px-5 py-[max(1rem,3dvh)] xl:px-6 -outline-offset-4 transition-colors duration-150 hover:bg-wash focus-visible:shadow-none"
            >
              <span
                className={`text-[clamp(2.25rem,3.3vw,3rem)] leading-none font-bold tracking-[-0.04em] whitespace-nowrap ${open ? 'text-safe' : 'text-ink-2'}`}
              >
                {open && free !== null
                  ? formatCount(free, i18n.language)
                  : t(`centers.status.${status}`)}
              </span>{' '}
              <span className="mt-1.5 text-base leading-tight">
                {open
                  ? free === null
                    ? t('home.spaceUnknown')
                    : t('home.spacesLeft', { count: free })
                  : t(status === 'full' ? 'home.noSpaces' : 'home.notOpen')}
              </span>{' '}
              <span className="mt-4 text-lg leading-snug font-semibold">{facility.name}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
