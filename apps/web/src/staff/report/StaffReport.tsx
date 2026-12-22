import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer, TriangleAlert, WifiOff } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { LABEL } from '../../components/bulletin';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useReference } from '../../hooks/useReference';
import { fetchFacilities, fetchIncidents, fetchSummary } from '../../lib/admin';
import { formatDateTime } from '../../lib/format';
import { useStaffRequests, useStaffSession } from '../hooks';
import { PageTitle, primaryButton, useErrorMessage, useServerData } from '../ui';
import { Figures, PerHour, AckTimes } from './charts';
import { ByBarangay, ByNeed, Centers } from './tables';

/**
 * The situation report: one page an LGU can print or forward after (or during) an incident.
 * Its numbers come from the live summary and the request list on this device; nothing is typed
 * in. Laid out as the bulletin's ruled tables, and printable on A4 (the app's frame drops away).
 */
export default function StaffReport() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const online = useConnectivity();
  const errorMessage = useErrorMessage();
  const { session } = useStaffSession();
  const { meta, barangays } = useReference();
  const requests = useStaffRequests();

  const [incidentId, setIncidentId] = useState<number | ''>('');
  const incidents = useServerData(fetchIncidents, []);
  const summary = useServerData(() => fetchSummary(incidentId || undefined), [incidentId]);
  const facilities = useServerData(fetchFacilities, []);
  const data = summary.data;

  // The requests this report covers: the summary's incident, or the period it looks back on.
  const covered = useMemo(() => {
    if (!data) return [];
    const from = Date.parse(data.from);
    const to = data.incident?.closedAt ? Date.parse(data.incident.closedAt) : Infinity;
    return requests.filter((r) => {
      if (r.duplicateOf !== null) return false;
      if (data.incident) return r.incidentId === data.incident.id;
      const at = Date.parse(r.receivedAt);
      return at >= from && at <= to;
    });
  }, [requests, data]);

  const barangayName = (id: number | null) =>
    barangays.find((b) => b.id === id)?.name ?? t('staff.noBarangay');

  return (
    <div className="flex flex-col gap-8 print:gap-5">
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

      {(incidents.data ?? []).length > 1 && (
        <label className="flex flex-col gap-1 sm:w-80 print:hidden">
          <span className="text-sm font-semibold">{t('dashboard.showIncident')}</span>
          <select
            value={incidentId}
            onChange={(e) => setIncidentId(e.target.value ? Number(e.target.value) : '')}
            className={inputClass}
          >
            <option value="">{t('dashboard.currentIncident')}</option>
            {(incidents.data ?? [])
              .filter((i) => i.status === 'closed')
              .map((incident) => (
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
      {online && summary.error != null && (
        <Alert tone="warning" icon={TriangleAlert}>
          {errorMessage(summary.error)}
        </Alert>
      )}
      {!data && summary.loading && (
        <p className="text-base text-chart-2">{t('dashboard.loading')}</p>
      )}

      {data && (
        <article className="flex flex-col gap-8 print:gap-5" aria-labelledby="report-heading">
          {/* The report's own head: who, what, when — what a printed copy needs to stand alone. */}
          <header className="flex flex-col gap-1 border-b-2 border-chart pb-3">
            <p className={`${LABEL} text-chart-2`}>
              {meta?.org.name} · {t('report.kind')}
            </p>
            <h3
              id="report-heading"
              className="font-display text-3xl leading-none uppercase lg:text-[2.5rem]"
            >
              {data.incident
                ? `${t(`incident.type.${data.incident.type}`)}: ${data.incident.name}`
                : t('report.lastDays')}
            </h3>
            <p className="text-base text-chart-2 tabular-nums">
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

          <Figures data={data} covered={covered} />

          <div className="grid gap-8 [&>*]:min-w-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12 print:grid-cols-[3fr_2fr] print:gap-6">
            <PerHour data={data} covered={covered} />
            <AckTimes covered={covered} />
          </div>

          <div className="grid gap-8 [&>*]:min-w-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12 print:grid-cols-[3fr_2fr] print:gap-6">
            <ByBarangay data={data} barangayName={barangayName} />
            <ByNeed covered={covered} />
          </div>

          <Centers centers={(facilities.data ?? []).filter((f) => !f.archived)} />

          <p className="border-t border-rule pt-3 text-sm text-chart-2">{t('report.footer')}</p>
        </article>
      )}
    </div>
  );
}
