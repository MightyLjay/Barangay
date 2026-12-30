import { useTranslation } from 'react-i18next';
import {
  effectiveFacilityStatus,
  type DashboardReport,
  type DashboardSummary,
  type Facility,
} from '@barangay/shared';
import { FacilityStatusFlag, SpaceBar } from '../../components/Facilities';
import { SupplyList } from '../../components/Supplies';
import { formatCount } from '../../lib/format';
import { NumbersTable } from '../NumbersTable';
import { Head } from './charts';

// ── Tables ────────────────────────────────────────────────────────────────────────────────

export function ByBarangay({
  data,
  barangayName,
}: {
  data: DashboardSummary;
  barangayName: (id: number | null) => string;
}) {
  const { t } = useTranslation();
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
      <NumbersTable
        dense
        labelledBy="by-barangay"
        rowHead={t('profile.barangay')}
        columns={cols}
        rows={rows.map((row) => ({
          id: row.barangayId ?? 'none',
          name: barangayName(row.barangayId),
          values: row,
        }))}
      />
    </section>
  );
}

export function ByNeed({ needs }: { needs: DashboardReport['needs'] }) {
  const { t } = useTranslation();
  const rows = needs.filter((need) => need.total > 0);
  const cols = [
    ['open', t('dashboard.colOpen')],
    ['peopleWaiting', t('dashboard.colPeople')],
    ['resolved', t('dashboard.colResolved')],
  ] as const;
  return (
    <section aria-labelledby="by-need" className="flex flex-col gap-3">
      <h4 id="by-need" className="text-heading">
        {t('report.byNeed')}
      </h4>
      <NumbersTable
        dense
        labelledBy="by-need"
        rowHead={t('report.colNeed')}
        columns={cols}
        rows={rows.map((row) => ({
          id: row.type,
          name: t(`help.type.${row.type}`),
          // People in open requests only, as in the table by barangay.
          values: { open: row.open, peopleWaiting: row.peopleOpen, resolved: row.resolved },
        }))}
      />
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
