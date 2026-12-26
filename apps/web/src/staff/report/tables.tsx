import { useTranslation } from 'react-i18next';
import {
  effectiveFacilityStatus,
  type DashboardReport,
  type DashboardSummary,
  type Facility,
} from '@barangay/shared';
import { TABLE_HEAD } from '../../components/formStyles';
import { FacilityStatusFlag, SpaceBar } from '../../components/Facilities';
import { SupplyList } from '../../components/Supplies';
import { formatCount } from '../../lib/format';
import { Head } from './charts';

// ── Tables ────────────────────────────────────────────────────────────────────────────────

export function ByBarangay({
  data,
  barangayName,
}: {
  data: DashboardSummary;
  barangayName: (id: number | null) => string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = [...data.barangays].sort(
    (a, b) => b.open + b.resolved - (a.open + a.resolved) || b.peopleWaiting - a.peopleWaiting,
  );
  const cols = [
    ['open', t('dashboard.colOpen')],
    ['resolved', t('dashboard.colResolved')],
    ['peopleWaiting', t('dashboard.colPeople')],
    ['safe', t('dashboard.colSafe')],
    ['evacuated', t('dashboard.colEvacuated')],
  ] as const;
  return (
    <section aria-labelledby="by-barangay" className="flex flex-col gap-3">
      <h4 id="by-barangay" className="text-heading">
        {t('dashboard.byBarangay')}
      </h4>
      <div className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:px-0 print:mx-0 print:overflow-visible print:px-0">
        <table className="w-full min-w-[32rem] border-collapse text-base print:min-w-0">
          <thead>
            <tr className={TABLE_HEAD}>
              <th scope="col" className="py-2 print:py-1 pr-3 font-normal">
                {t('profile.barangay')}
              </th>
              {cols.map(([key, label]) => (
                <th key={key} scope="col" className="px-2 py-2 print:py-1 text-right font-normal">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.barangayId ?? 'none'} className="border-b border-rule">
                <th scope="row" className="py-2 print:py-1 pr-3 text-left font-semibold">
                  {barangayName(row.barangayId)}
                </th>
                {cols.map(([key]) => (
                  <td key={key} className="px-2 py-2 print:py-1 text-right tabular-nums">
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

export function ByNeed({ needs }: { needs: DashboardReport['needs'] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = needs.filter((need) => need.total > 0);
  return (
    <section aria-labelledby="by-need" className="flex flex-col gap-3">
      <h4 id="by-need" className="text-heading">
        {t('report.byNeed')}
      </h4>
      <div className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:px-0 print:mx-0 print:overflow-visible print:px-0">
        <table className="w-full border-collapse text-base">
          <thead>
            <tr className={TABLE_HEAD}>
              <th scope="col" className="py-2 print:py-1 pr-3 font-normal">
                {t('report.colNeed')}
              </th>
              <th scope="col" className="px-2 py-2 print:py-1 text-right font-normal">
                {t('dashboard.colOpen')}
              </th>
              <th scope="col" className="px-2 py-2 print:py-1 text-right font-normal">
                {t('dashboard.colPeople')}
              </th>
              <th scope="col" className="py-2 print:py-1 pl-2 text-right font-normal">
                {t('dashboard.colResolved')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.type} className="border-b border-rule">
                <th scope="row" className="py-2 print:py-1 pr-3 text-left font-semibold">
                  {t(`help.type.${row.type}`)}
                </th>
                <td className="px-2 py-2 print:py-1 text-right tabular-nums">
                  {formatCount(row.open, lang)}
                </td>
                {/* People in open requests only, as in the table by barangay. */}
                <td className="px-2 py-2 print:py-1 text-right tabular-nums">
                  {formatCount(row.peopleOpen, lang)}
                </td>
                <td className="py-2 print:py-1 pl-2 text-right tabular-nums">
                  {formatCount(row.resolved, lang)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Centers({ centers }: { centers: Facility[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  if (centers.length === 0) return null;
  const sorted = [...centers].sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
  );
  return (
    <section aria-labelledby="report-centers" className="flex flex-col gap-3 print:gap-1">
      <Head id="report-centers" title={t('report.centersTitle')} />
      <ul className="flex flex-col">
        {sorted.map((f) => {
          const status = effectiveFacilityStatus(f);
          const short = (f.supplies ?? []).filter((s) => s.level !== 'plenty');
          return (
            <li
              key={f.id}
              className="grid gap-x-6 gap-y-2 border-b border-rule py-3 print:py-1.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.4fr)] print:grid-cols-[1.3fr_1fr_1.4fr]"
            >
              <span className="flex flex-col">
                <span className="font-semibold">{f.name}</span>
                <span className="text-sm text-ink-2">{t(`dashboard.kind.${f.kind}`)}</span>
              </span>
              <span className="flex flex-col gap-1.5">
                <span className="flex items-baseline gap-2 tabular-nums">
                  {f.capacity != null
                    ? `${formatCount(f.headcount ?? 0, lang)} / ${formatCount(f.capacity, lang)}`
                    : f.headcount != null
                      ? t('staff.people', { count: f.headcount })
                      : '—'}
                  <FacilityStatusFlag status={status} />
                </span>
                {f.capacity != null && f.capacity > 0 && (
                  <SpaceBar
                    headcount={f.headcount ?? 0}
                    capacity={f.capacity}
                    full={status === 'full'}
                  />
                )}
              </span>
              <span>
                {short.length > 0 ? (
                  <SupplyList supplies={short} />
                ) : (
                  <span className="text-sm text-ink-2">
                    {f.supplies?.length ? t('report.suppliesOk') : t('report.suppliesNone')}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
