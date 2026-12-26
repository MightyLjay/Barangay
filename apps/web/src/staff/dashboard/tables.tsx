import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { TABLE_HEAD } from '../../components/formStyles';
import { FacilityStatusFlag } from '../../components/Facilities';
import {
  FACILITY_STATUSES,
  HELP_REQUEST_STATUSES,
  OPEN_HELP_STATUSES,
  effectiveFacilityStatus,
  type DashboardSummary,
  type Facility,
} from '@barangay/shared';
import { formatCount } from '../../lib/format';
import { FACILITY_COLORS, STATUS_COLORS } from './colors';
import { SectionHead, Meter } from './figures';
import { card } from '../ui';

// ── Status split and needs ───────────────────────────────────────────────────────────────────

export function StatusSplit({ data }: { data: DashboardSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const total = data.helpRequests.total;
  return (
    <section className={`${card} flex flex-col gap-4`} aria-labelledby="status-heading">
      <SectionHead id="status-heading" title={t('dashboard.byStatus', { count: total })} />
      {total > 0 && (
        // One segmented bar: the list below carries every name and number.
        <div aria-hidden="true" className="flex h-5 w-full gap-1 overflow-hidden rounded-full">
          {HELP_REQUEST_STATUSES.map((status) => {
            const value = data.helpRequests.byStatus[status];
            if (value === 0) return null;
            return (
              <div
                key={status}
                style={{ flexGrow: value, backgroundColor: STATUS_COLORS[status] }}
                className="h-full"
              />
            );
          })}
        </div>
      )}
      <ul className="flex flex-col">
        {HELP_REQUEST_STATUSES.map((status) => {
          const value = data.helpRequests.byStatus[status];
          return (
            <li
              key={status}
              className="flex min-h-10 items-center gap-3 border-b border-rule last:border-0"
            >
              <span
                aria-hidden="true"
                className="size-3.5 shrink-0 rounded-full"
                style={{ backgroundColor: STATUS_COLORS[status] }}
              />
              <span className="flex-1 text-base text-ink">{t(`staff.status.${status}`)}</span>
              <span className="font-bold text-xl leading-none tabular-nums">
                {formatCount(value, lang)}
              </span>
              <span className="w-12 text-right text-sm text-ink-2 tabular-nums">
                {total > 0 ? `${Math.round((value / total) * 100)}%` : '—'}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ByNeed({ data }: { data: DashboardSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = [...data.helpRequests.byType].sort((a, b) => b.open - a.open || b.total - a.total);
  const max = Math.max(1, ...rows.map((r) => r.open));
  return (
    <section className={`${card} flex flex-col gap-4`} aria-labelledby="need-heading">
      <SectionHead id="need-heading" title={t('dashboard.byNeed')} />
      <ul className="flex flex-col">
        {rows.map((row) => (
          <li
            key={row.type}
            className="grid min-h-10 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 border-b border-rule last:border-0"
            title={t('dashboard.needTooltip', { open: row.open, total: row.total })}
          >
            <span className="text-base">{t(`help.type.${row.type}`)}</span>
            <span className="flex min-w-0 items-center gap-2">
              {row.open > 0 && (
                <svg aria-hidden="true" className="h-4 w-full min-w-0 flex-1">
                  <rect
                    width={`${(row.open / max) * 100}%`}
                    height="100%"
                    rx="8"
                    className="fill-safe"
                  />
                </svg>
              )}
              <span className="font-bold text-xl leading-none tabular-nums">
                {formatCount(row.open, lang)}
              </span>
              <span className="text-sm text-ink-2">
                {t('dashboard.ofTotal', { total: formatCount(row.total, lang) })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MapLegend() {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink">
      {OPEN_HELP_STATUSES.map((status) => (
        <li key={status} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full"
            style={{ backgroundColor: STATUS_COLORS[status] }}
          />
          {t('dashboard.legendRequest', { status: t(`staff.status.${status}`) })}
        </li>
      ))}
      {FACILITY_STATUSES.map((status) => (
        <li key={status} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-sm"
            style={{ backgroundColor: FACILITY_COLORS[status] }}
          />
          {t('dashboard.legendCenter', { status: t(`centers.status.${status}`) })}
        </li>
      ))}
    </ul>
  );
}

// ── Tables ───────────────────────────────────────────────────────────────────────────────────

export function BarangayTable({
  data,
  barangayName,
}: {
  data: DashboardSummary;
  barangayName: (id: number | null) => string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = [...data.barangays].sort(
    (a, b) =>
      b.waiting - a.waiting ||
      b.open - a.open ||
      barangayName(a.barangayId).localeCompare(barangayName(b.barangayId)),
  );
  const columns = [
    ['waiting', t('dashboard.colWaiting')],
    ['open', t('dashboard.colOpen')],
    ['peopleWaiting', t('dashboard.colPeople')],
    ['resolved', t('dashboard.colResolved')],
    ['safe', t('dashboard.colSafe')],
    ['evacuated', t('dashboard.colEvacuated')],
  ] as const;
  return (
    <section className={`${card} flex flex-col gap-4`} aria-labelledby="brgy-heading">
      <SectionHead id="brgy-heading" title={t('dashboard.byBarangay')} />
      <div className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:px-0">
        <table className="w-full min-w-[30rem] border-collapse text-base">
          <thead>
            <tr className={TABLE_HEAD}>
              <th scope="col" className="py-2 pr-3 font-normal">
                {t('profile.barangay')}
              </th>
              {columns.map(([key, label]) => (
                <th key={key} scope="col" className="px-2 py-2 text-right font-normal">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.barangayId ?? 'none'} className="border-b border-rule last:border-0">
                <th scope="row" className="py-3 pr-3 text-left font-semibold">
                  {barangayName(row.barangayId)}
                </th>
                {columns.map(([key]) => (
                  <td
                    key={key}
                    className={`px-2 py-3 text-right tabular-nums ${
                      key === 'waiting' && row.waiting > 0 ? 'font-bold text-xl leading-none' : ''
                    }`}
                  >
                    {formatCount(row[key], lang)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function CenterList({ centers }: { centers: Facility[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = centers
    .filter((f) => f.kind === 'evacuation_center')
    .map((f) => ({
      facility: f,
      status: effectiveFacilityStatus(f),
      share: f.capacity ? (f.headcount ?? 0) / f.capacity : null,
    }))
    .sort((a, b) => (b.share ?? -1) - (a.share ?? -1));
  if (rows.length === 0) return null;
  return (
    <section className={`${card} flex flex-col gap-4`} aria-labelledby="centers-heading">
      <SectionHead
        id="centers-heading"
        title={t('dashboard.centersTitle')}
        aside={
          <Link
            to="/staff/centers"
            className="inline-flex min-h-11 items-center text-base font-semibold text-safe underline-offset-4 hover:underline"
          >
            {t('dashboard.updateCenters')}
          </Link>
        }
      />
      <ul className="flex flex-col">
        {rows.map(({ facility, status, share }) => (
          <li
            key={facility.id}
            className="flex flex-col gap-2 border-b border-rule py-3.5 first:pt-0 last:border-0 last:pb-0"
          >
            <span className="flex items-baseline justify-between gap-x-3 gap-y-1 max-sm:flex-wrap">
              <span className="text-base font-semibold">{facility.name}</span>
              <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                {facility.capacity != null
                  ? `${formatCount(facility.headcount ?? 0, lang)} / ${formatCount(facility.capacity, lang)}`
                  : formatCount(facility.headcount ?? 0, lang)}
                <FacilityStatusFlag status={status} />
              </span>
            </span>
            {share != null ? (
              <Meter share={Math.min(1, share)} label={facility.name} />
            ) : (
              <span className="text-sm text-ink-2">{t('dashboard.noCapacitySet')}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
