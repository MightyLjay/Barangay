import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FileBarChart, RefreshCw, WifiOff } from 'lucide-react';
import { WindSignalTag } from './WindSignalTag';
import { OPEN_HELP_STATUSES, effectiveFacilityStatus } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useNow, useReference } from '../../hooks/useReference';
import { fetchFacilities, fetchIncidents, fetchSummary } from '../../lib/admin';
import { formatDateTime, formatElapsed, formatRelativeTime } from '../../lib/format';
import { refreshStaffList } from '../../lib/staff';
import { useBarangayName, useMyCenters, useStaffRequests } from '../hooks';
import {
  LoadProblem,
  card,
  primaryButton,
  secondaryButton,
  usePolling,
  useServerData,
} from '../ui';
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
      {/* The incident and when it was read, then the scoreboard: the four numbers that matter. */}
      <section aria-labelledby="dashboard-title" className="flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 lg:px-8 lg:py-6">
          <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1.5">
            <h2 id="dashboard-title" className="text-screen">
              {/* The heading shows the incident; the screen's name is for screen readers, and for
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
            <p className="text-base text-ink-2">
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
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {data?.incident?.windSignal && <WindSignalTag signal={data.incident.windSignal} />}
            <Link to="/staff/report" className={primaryButton}>
              <FileBarChart aria-hidden="true" className="size-5" />
              {t('report.open')}
            </Link>
            <button
              type="button"
              onClick={refreshAll}
              disabled={!online || summary.loading}
              aria-label={t('staff.refresh')}
              title={t('staff.refresh')}
              className={`${secondaryButton} w-12 px-0!`}
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-5 ${summary.loading ? 'motion-safe:animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>
        {data && <KpiRow data={data} />}
      </section>

      <div className="flex flex-col gap-4 px-4 py-5 lg:gap-5 lg:px-8 lg:py-6">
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
          <p className="text-base text-ink-2">{t('dashboard.loading')}</p>
        )}

        {data && (
          <>
            <Attention data={data} />

            <div className="grid gap-4 [&>*]:min-w-0 lg:gap-5 xl:grid-cols-[minmax(0,8fr)_minmax(0,5fr)]">
              <section className={`${card} flex flex-col gap-4`} aria-labelledby="map-heading">
                <SectionHead
                  id="map-heading"
                  title={t('dashboard.mapTitle')}
                  aside={
                    noGps > 0 && (
                      <p className="text-sm text-ink-2">{t('dashboard.noGps', { count: noGps })}</p>
                    )
                  }
                />
                {online ? (
                  <Suspense
                    fallback={<div className="h-[26rem] rounded-md bg-wash lg:h-[34rem]" />}
                  >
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
                  <p className="text-base text-ink-2">{t('dashboard.mapOffline')}</p>
                )}
                <MapLegend />
              </section>
              <div className="flex flex-col gap-4 *:flex-1 lg:gap-5">
                <StatusSplit data={data} />
                <ByNeed data={data} />
              </div>
            </div>

            {/* The table needs the whole width of a laptop to show its six columns. */}
            <div className="grid items-start gap-4 [&>*]:min-w-0 lg:gap-5 2xl:grid-cols-[minmax(0,8fr)_minmax(0,5fr)]">
              <BarangayTable data={data} barangayName={barangayName} />
              <CenterList centers={centers} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
