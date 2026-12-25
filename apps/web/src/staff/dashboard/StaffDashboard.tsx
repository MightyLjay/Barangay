import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FileBarChart, RefreshCw, WifiOff } from 'lucide-react';
import { SEA_BUTTON } from '../../components/ResidentPage';
import { WindSignalTag } from '../../components/WindSignal';
import { OPEN_HELP_STATUSES, effectiveFacilityStatus } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useNow, useReference } from '../../hooks/useReference';
import { fetchFacilities, fetchIncidents, fetchSummary } from '../../lib/admin';
import { formatDateTime, formatElapsed, formatRelativeTime } from '../../lib/format';
import { refreshStaffList } from '../../lib/staff';
import { useBarangayName, useMyCenters, useStaffRequests } from '../hooks';
import { LoadProblem, usePolling, useServerData } from '../ui';
import type { MapPin } from './DashboardMap';
import { SectionHead, KpiRow, Attention } from './figures';
import { StatusSplit, ByNeed, MapLegend, BarangayTable, CenterList } from './tables';

const DashboardMap = lazy(() => import('./DashboardMap'));

const POLL_MS = 30_000;

const OPEN: readonly string[] = OPEN_HELP_STATUSES;

/**
 * The coordinator's overview: what is waiting, where, and how full the evacuation centers are.
 * Online only, refreshed every 30 s. Responders see the same view for their barangays.
 */
export default function StaffDashboard() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const online = useConnectivity();
  const { barangays } = useReference();
  const requests = useStaffRequests();
  useNow(POLL_MS);

  const [incidentId, setIncidentId] = useState<number | ''>('');
  const incidents = useServerData(fetchIncidents, []);
  const summary = useServerData(() => fetchSummary(incidentId || undefined), [incidentId]);
  const facilities = useServerData(fetchFacilities, []);

  function refreshAll() {
    void summary.reload();
    void facilities.reload();
  }
  usePolling(refreshAll, POLL_MS, online);
  // The map's request pins come from the request list on this phone: bring it up to date now (the
  // staff frame keeps it so, request/newRequests.ts).
  useEffect(() => {
    if (online) void refreshStaffList().catch(() => {});
  }, [online]);

  // The list on this phone changed after the numbers were counted (a new request was just
  // announced): count again now, or the two would disagree until the next refresh.
  const { data: counted, reload: recount } = summary;
  const lastChange = requests.reduce((last, r) => (r.updatedAt > last ? r.updatedAt : last), '');
  const outdated = counted !== undefined && lastChange > counted.generatedAt;
  useEffect(() => {
    if (outdated) void recount();
  }, [outdated, recount]);

  const data = summary.data;
  const centers = useMyCenters(facilities.data);
  const openRequests = useMemo(
    () => requests.filter((r) => r.duplicateOf === null && OPEN.includes(r.status)),
    [requests],
  );
  const pins: MapPin[] = useMemo(
    () =>
      openRequests
        .filter((r) => r.lat != null && r.lng != null)
        .map((r) => ({ id: r.id, lat: r.lat!, lng: r.lng!, status: r.status })),
    [openRequests],
  );
  const noGps = openRequests.length - pins.length;

  const barangayName = useBarangayName([
    ...openRequests.map((r) => r.barangayId),
    ...(data?.barangays ?? []).map((row) => row.barangayId),
  ]);
  const withCenter = barangays.filter((b) => b.centerLat != null && b.centerLng != null);
  const fallbackCenter: [number, number] = withCenter.length
    ? [
        withCenter.reduce((sum, b) => sum + b.centerLat!, 0) / withCenter.length,
        withCenter.reduce((sum, b) => sum + b.centerLng!, 0) / withCenter.length,
      ]
    : [12.8797, 121.774]; // the Philippines

  const otherIncidents = (incidents.data ?? []).filter((i) => i.status === 'closed');

  return (
    <div className="flex flex-col">
      {/* The bulletin band: the incident, when it was read, and the four readings that matter. */}
      <section aria-labelledby="dashboard-title" className="bulletin-sea text-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-5 pb-6 lg:gap-6 lg:px-8 lg:pt-8 lg:pb-8">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2
                id="dashboard-title"
                className="font-display text-[1.75rem] leading-none text-balance uppercase sm:text-3xl lg:text-[2.5rem]"
              >
                {/* The band shows the incident; the screen's name is for screen readers, and for
                    everyone while the answer is still out. */}
                <span className={data ? 'sr-only' : undefined}>
                  {t('dashboard.title')}
                  {data && ': '}
                </span>
                {data &&
                  (data.incident
                    ? `${t(`incident.type.${data.incident.type}`)}: ${data.incident.name}`
                    : t('dashboard.noIncidentTitle'))}
              </h2>
              <p className="mt-1.5 text-base text-sea-ink tabular-nums lg:mt-2">
                {data?.incident
                  ? data.incident.status === 'active'
                    ? t('dashboard.since', { time: formatDateTime(data.incident.startedAt, lang) })
                    : t('dashboard.closedIncident', {
                        from: formatDateTime(data.incident.startedAt, lang),
                        to: formatDateTime(data.incident.closedAt!, lang),
                      })
                  : data
                    ? t('dashboard.noIncident')
                    : null}
                {summary.loadedAt && (
                  <>
                    {' · '}
                    {t('dashboard.updated', { time: formatRelativeTime(summary.loadedAt, lang) })}
                  </>
                )}
              </p>
              {data?.incident?.windSignal && (
                <p className="mt-2.5 lg:mt-3">
                  <WindSignalTag signal={data.incident.windSignal} />
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-2">
              <Link to="/staff/report" className={SEA_BUTTON}>
                <FileBarChart aria-hidden="true" className="size-5" />
                <span className="hidden sm:inline">{t('report.open')}</span>
              </Link>
              <button
                type="button"
                onClick={refreshAll}
                disabled={!online || summary.loading}
                aria-label={t('staff.refresh')}
                className={SEA_BUTTON}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-5 ${summary.loading ? 'motion-safe:animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">{t('staff.refresh')}</span>
              </button>
            </div>
          </div>
          {data && <KpiRow data={data} />}
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 lg:gap-10 lg:px-8 lg:py-10">
        {otherIncidents.length > 0 && (
          <label className="flex flex-col gap-1 sm:w-80">
            <span className="text-sm font-semibold">{t('dashboard.showIncident')}</span>
            <select
              value={incidentId}
              onChange={(e) => setIncidentId(e.target.value ? Number(e.target.value) : '')}
              className={inputClass}
            >
              <option value="">{t('dashboard.currentIncident')}</option>
              {otherIncidents.map((incident) => (
                <option key={incident.id} value={incident.id}>
                  {incident.name} ({formatDateTime(incident.startedAt, lang)})
                </option>
              ))}
            </select>
          </label>
        )}

        {!online && (
          <Alert tone="warning" icon={WifiOff}>
            {data ? t('dashboard.offlineStale') : t('staff.needsInternet')}
          </Alert>
        )}
        {online && summary.error != null && (
          <LoadProblem error={summary.error} onRetry={refreshAll} />
        )}
        {!data && summary.loading && (
          <p className="text-base text-chart-2">{t('dashboard.loading')}</p>
        )}

        {data && (
          <>
            <Attention data={data} />

            <div className="grid gap-8 [&>*]:min-w-0 lg:grid-cols-2 lg:gap-12">
              <StatusSplit data={data} />
              <ByNeed data={data} />
            </div>

            <section className="flex flex-col gap-3" aria-labelledby="map-heading">
              <SectionHead
                id="map-heading"
                title={t('dashboard.mapTitle')}
                aside={
                  noGps > 0 && (
                    <p className="text-sm text-chart-2">{t('dashboard.noGps', { count: noGps })}</p>
                  )
                }
              />
              {online ? (
                <Suspense fallback={<div className="h-[26rem] rounded-md bg-rule" />}>
                  <DashboardMap
                    pins={pins}
                    facilities={centers}
                    fallbackCenter={fallbackCenter}
                    label={t('dashboard.mapTitle')}
                    openLabel={t('dashboard.openRequest')}
                    onOpenRequest={(id) => navigate(`/staff/requests/${id}`)}
                    describePin={(pin) => {
                      const r = openRequests.find((x) => x.id === pin.id)!;
                      return {
                        title: `#${r.refCode} · ${t(`help.type.${r.type}`)}`,
                        lines: [
                          `${t('staff.people', { count: r.peopleCount })} · ${t(`staff.status.${r.status}`)}`,
                          r.landmark ?? barangayName(r.barangayId),
                          t('staff.waiting', { time: formatElapsed(r.receivedAt, lang) }),
                        ],
                      };
                    }}
                    describeFacility={(f) => ({
                      title: f.name,
                      lines: [
                        `${t(`dashboard.kind.${f.kind}`)} · ${t(`centers.status.${effectiveFacilityStatus(f)}`)}`,
                        f.capacity != null
                          ? t('centers.occupancy', {
                              headcount: f.headcount ?? 0,
                              capacity: f.capacity,
                            })
                          : '',
                      ].filter(Boolean),
                    })}
                  />
                </Suspense>
              ) : (
                <p className="text-base text-chart-2">{t('dashboard.mapOffline')}</p>
              )}
              <MapLegend />
            </section>

            <div className="grid gap-8 [&>*]:min-w-0 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
              <BarangayTable data={data} barangayName={barangayName} />
              <CenterList centers={centers} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
