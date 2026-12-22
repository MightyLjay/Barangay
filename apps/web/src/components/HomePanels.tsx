import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Phone } from 'lucide-react';
import { effectiveFacilityStatus, type FacilityStatus } from '@barangay/shared';
import { useReference } from '../hooks/useReference';
import { formatClock, formatCount, telHref } from '../lib/format';
import { LABEL, TABLE_HEAD } from './bulletin';

/*
 * The lower half of Home on laptop-sized screens, set as the bulletin's ruled tables. A phone
 * shows a list of links instead; a wide screen has room to show the answers themselves: which
 * centers still have space, and the numbers to call.
 */

const STATUS_ORDER: Record<FacilityStatus, number> = { open: 0, full: 1, closed: 2 };
const SHOWN = 4;

function TableSection({
  id,
  title,
  aside,
  more,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  more: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="font-display text-3xl leading-none uppercase">
          {title}
        </h2>
        {aside}
      </div>
      {children}
      <Link
        to={more.to}
        className="flex min-h-11 items-center gap-1 self-start text-base font-semibold text-sea underline-offset-4 hover:underline"
      >
        {more.label}
        <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
      </Link>
    </section>
  );
}

/** Evacuation centers with space first, then full, then closed; most free places first. */
export function CentersTable() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { meta, facilities, barangays } = useReference();
  const barangayNames = new Map(barangays.map((b) => [b.id, b.name]));
  const centers = facilities
    .filter((f) => f.kind === 'evacuation_center')
    .map((facility) => ({
      facility,
      status: effectiveFacilityStatus(facility),
      free: facility.capacity == null ? -1 : facility.capacity - (facility.headcount ?? 0),
    }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.free - a.free);
  if (centers.length === 0) return null;

  return (
    <TableSection
      id="home-centers"
      title={t('home.evacuationCenters')}
      aside={
        meta && (
          <p className={`${LABEL} text-chart-2 tabular-nums`}>
            {meta.copy
              ? t('data.demoCopyShort')
              : t('bulletin.asOf', { time: formatClock(meta.fetchedAt, lang) })}
          </p>
        )
      }
      more={{ to: '/centers', label: t('home.seeAllCenters', { count: centers.length }) }}
    >
      <table className="w-full border-collapse">
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="pr-4 pb-2 font-normal">
              {t('bulletin.colCenter')}
            </th>
            <th scope="col" className="w-[38%] pr-4 pb-2 font-normal">
              {t('bulletin.colPeople')}
            </th>
            <th scope="col" className="pb-2 font-normal">
              {t('bulletin.colStatus')}
            </th>
          </tr>
        </thead>
        <tbody>
          {centers.slice(0, SHOWN).map(({ facility, status }) => {
            const barangay = barangayNames.get(facility.barangayId);
            const { headcount, capacity } = facility;
            const known = capacity != null && capacity > 0;
            const share =
              known && headcount != null ? Math.min(100, (headcount / capacity) * 100) : 0;
            return (
              <tr key={facility.id} className="border-b border-rule align-top">
                <th scope="row" className="py-3 pr-4 text-left font-semibold">
                  <span className="block leading-snug">{facility.name}</span>
                  {barangay && (
                    <span className="block text-base font-normal text-chart-2">
                      Brgy. {barangay}
                    </span>
                  )}
                </th>
                <td className="py-3 pr-4">
                  {known ? (
                    <div className="flex flex-col gap-1.5 pt-1">
                      <span className="tabular-nums">
                        {headcount == null
                          ? t('centers.capacity', { capacity })
                          : t('centers.occupancy', {
                              headcount: formatCount(headcount, lang),
                              capacity: formatCount(capacity, lang),
                            })}
                      </span>
                      {headcount != null && (
                        <svg aria-hidden="true" className="h-1.5 w-full">
                          <rect width="100%" height="6" rx="3" className="fill-rule" />
                          <rect
                            width={`${share > 0 ? Math.max(share, 2) : 0}%`}
                            height="6"
                            rx="3"
                            className={status === 'full' ? 'fill-chart' : 'fill-sea'}
                          />
                        </svg>
                      )}
                    </div>
                  ) : (
                    <span className="text-chart-2">—</span>
                  )}
                </td>
                <td className="py-3 pt-4">
                  <CenterStatus status={status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableSection>
  );
}

/** Open in plain text; a full center gets the amber flag (amber marks the exception). */
function CenterStatus({ status }: { status: FacilityStatus }) {
  const { t } = useTranslation();
  const label = t(`centers.status.${status}`);
  if (status === 'full') {
    return (
      <span className="inline-block rounded-[3px] bg-signal-amber px-1.5 pt-0.5 pb-px font-display text-base leading-tight tracking-[0.06em] uppercase">
        {label}
      </span>
    );
  }
  return <span className={status === 'open' ? 'text-chart' : 'text-chart-2'}>{label}</span>;
}

/**
 * 911 and the LGU's own numbers, beside the centers: calling is the other urgent action.
 * Barangay numbers stay on the Hotlines page.
 */
export function HotlinesTable() {
  const { t } = useTranslation();
  const { hotlines } = useReference();
  const local = hotlines
    .filter((h) => h.barangayId === null && h.number.replace(/\D/g, '') !== '911')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))
    .slice(0, 5);
  const rows = [{ id: 0, label: t('emergency.hotlineLabel'), number: '911' }, ...local];

  return (
    <TableSection
      id="home-hotlines"
      title={t('home.hotlines')}
      more={{ to: '/hotlines', label: t('home.allHotlines') }}
    >
      <table className="w-full border-collapse">
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="pr-4 pb-2 font-normal">
              {t('bulletin.colHotline')}
            </th>
            <th scope="col" className="pb-2 font-normal">
              {t('bulletin.colNumber')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => {
            const emergency = h.number === '911';
            return (
              <tr key={h.id} className="border-b border-rule">
                <th scope="row" className="py-1.5 pr-4 text-left font-semibold">
                  {h.label}
                </th>
                <td className="py-1.5">
                  <a
                    href={telHref(h.number)}
                    aria-label={t('hotlines.callAria', { label: h.label, number: h.number })}
                    className={`inline-flex min-h-11 items-center gap-2 font-display text-2xl leading-none whitespace-nowrap tabular-nums underline-offset-4 hover:underline ${
                      emergency ? 'text-help' : 'text-chart'
                    }`}
                  >
                    <Phone aria-hidden="true" className="size-5 shrink-0" strokeWidth={2.25} />
                    {h.number}
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableSection>
  );
}
