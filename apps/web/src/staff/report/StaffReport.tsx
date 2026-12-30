import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer, WifiOff } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useReference } from '../../hooks/useReference';
import { fetchFacilities, fetchIncidents, fetchSummary } from '../../lib/admin';
import { formatDateTime } from '../../lib/format';
import { useBarangayName, useMyCenters, useStaffSession } from '../hooks';
import { LoadProblem, PageTitle, card, primaryButton, useServerData } from '../ui';
import { Figures, PerHour, AckTimes } from './charts';
import { ByBarangay, ByNeed, Centers } from './tables';

/**
 * The situation report: one page an LGU can print or forward after (or during) an incident.
 * Its numbers all come from the server; nothing is typed in. For a past emergency the requests and
 * check-ins are those of the whole emergency, but the centers are as they are today. One
 * white sheet, printable on A4 (the app's frame drops away).
 */
export default function StaffReport() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const online = useConnectivity();
  const { session } = useStaffSession();
  const { meta } = useReference();

  const [incidentId, setIncidentId] = useState<number | ''>('');
  const incidents = useServerData(fetchIncidents, []);
  const summary = useServerData(() => fetchSummary(incidentId || undefined), [incidentId]);
  const facilities = useServerData(fetchFacilities, []);
  const centers = useMyCenters(facilities.data);
  const data = summary.data;
  const past = (incidents.data ?? []).filter((i) => i.status === 'closed');
  function loadAll() {
    for (const part of [incidents, summary, facilities]) void part.reload();
  }

  const barangayName = useBarangayName((data?.barangays ?? []).map((row) => row.barangayId));

  return (
    <div className="flex flex-col gap-5">
      <div className="print:hidden">
        <PageTitle
          title={t('report.title')}
          hint={t('report.hint')}
          actions={
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!data}
              className={primaryButton}
            >
              <Printer aria-hidden="true" className="size-5" />
              {t('report.print')}
            </button>
          }
        />
      </div>

      {past.length > 0 && (
        <label className="flex flex-col gap-1 sm:w-80 print:hidden">
          <span className="text-sm font-semibold">{t('dashboard.showIncident')}</span>
          <select
            value={incidentId}
            onChange={(e) => setIncidentId(e.target.value ? Number(e.target.value) : '')}
            className={inputClass}
          >
            <option value="">{t('dashboard.currentIncident')}</option>
            {past.map((incident) => (
              <option key={incident.id} value={incident.id}>
                {incident.name} ({formatDateTime(incident.startedAt, lang)})
              </option>
            ))}
          </select>
        </label>
      )}

      {!online && !data && (
        <Alert tone="warning" icon={WifiOff}>
          {t('staff.needsInternet')}
        </Alert>
      )}
      {online && summary.error != null && <LoadProblem error={summary.error} onRetry={loadAll} />}
      {!data && summary.loading && <p className="text-base text-ink-2">{t('dashboard.loading')}</p>}

      {data && (
        <article
          className={`${card} flex flex-col gap-10 xl:p-10 print:[print-color-adjust:exact] print:gap-4 print:p-0`}
          aria-labelledby="report-heading"
        >
          {/* The report's own head: who, what, when — what a printed copy needs to stand alone. */}
          <header className="flex flex-col gap-1.5">
            <h3 id="report-heading" className="text-screen">
              {data.incident
                ? `${t(`incident.type.${data.incident.type}`)}: ${data.incident.name}`
                : t('report.lastDays')}
            </h3>
            <p className="text-base text-ink-2 tabular-nums">
              {/* The printed copy has no page title above it. */}
              <span className="hidden print:inline">{t('report.kind')} · </span>
              {meta && `${meta.org.name} · `}
              {t('report.period', {
                from: formatDateTime(data.from, lang),
                to: data.incident?.closedAt
                  ? formatDateTime(data.incident.closedAt, lang)
                  : t('report.now'),
              })}{' '}
              ·{' '}
              {t('report.asOf', {
                time: formatDateTime(data.generatedAt, lang),
                name: session?.user.name ?? '',
              })}
            </p>
          </header>

          <Figures data={data} />

          {data.report && (
            <div className="grid gap-8 [&>*]:min-w-0 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12 print:grid-cols-[3fr_2fr] print:gap-6">
              <PerHour periods={data.report.periods} />
              <AckTimes answered={data.report.answered} waiting={data.helpRequests.byStatus.new} />
            </div>
          )}

          <div className="grid gap-8 [&>*]:min-w-0 min-[102rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12 print:grid-cols-[3fr_2fr] print:gap-6">
            <ByBarangay data={data} barangayName={barangayName} />
            {data.report && <ByNeed needs={data.report.needs} />}
          </div>

          <Centers centers={centers} />

          <p className="border-t border-rule pt-3 text-sm text-ink-2">{t('report.footer')}</p>
        </article>
      )}
    </div>
  );
}
