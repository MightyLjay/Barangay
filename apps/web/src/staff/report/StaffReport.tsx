import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer, TriangleAlert, WifiOff } from 'lucide-react';
import {
  HELP_REQUEST_TYPES,
  OPEN_HELP_STATUSES,
  effectiveFacilityStatus,
  type DashboardSummary,
  type Facility,
  type StaffHelpRequest,
} from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { LABEL, TABLE_HEAD } from '../../components/bulletin';
import { FacilityStatusFlag, SpaceBar } from '../../components/Facilities';
import { inputClass } from '../../components/formStyles';
import { SupplyList } from '../../components/Supplies';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useReference } from '../../hooks/useReference';
import { fetchFacilities, fetchIncidents, fetchSummary } from '../../lib/admin';
import { formatCount, formatDateTime } from '../../lib/format';
import { useStaffRequests, useStaffSession } from '../hooks';
import { PageTitle, primaryButton, useErrorMessage, useServerData } from '../ui';

const HOUR = 3_600_000;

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

function Head({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b-2 border-chart pb-2">
      <h4 id={id} className="font-display text-2xl leading-none uppercase">
        {title}
      </h4>
      {note && <p className="text-sm text-chart-2">{note}</p>}
    </div>
  );
}

// ── Key figures ───────────────────────────────────────────────────────────────────────────────

function Figures({ data, covered }: { data: DashboardSummary; covered: StaffHelpRequest[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const h = data.helpRequests;
  const open = OPEN_HELP_STATUSES.reduce((sum, s) => sum + h.byStatus[s], 0);
  const helped = covered
    .filter((r) => r.status === 'resolved')
    .reduce((sum, r) => sum + r.peopleCount, 0);
  const c = data.evacuationCenters;
  const figures: [string, string, string?][] = [
    [t('report.figReceived'), formatCount(h.total, lang)],
    [
      t('report.figOpen'),
      formatCount(open, lang),
      t('report.figOpenSub', { count: h.byStatus.new }),
    ],
    [
      t('report.figResolved'),
      formatCount(h.byStatus.resolved, lang),
      t('report.figHelped', { count: helped }),
    ],
    [
      t('report.figAck'),
      h.medianAckMinutes == null
        ? '—'
        : t('report.minutes', { count: Math.round(h.medianAckMinutes) }),
    ],
    [
      t('report.figSafe'),
      formatCount(data.checkIns.safe + data.checkIns.evacuated, lang),
      t('dashboard.safeEvacuated', {
        safe: formatCount(data.checkIns.safe, lang),
        evacuated: formatCount(data.checkIns.evacuated, lang),
      }),
    ],
    [
      t('report.figCenters'),
      formatCount(c.headcount, lang),
      c.capacity > 0
        ? t('dashboard.capacity', { capacity: formatCount(c.capacity, lang), full: c.full })
        : undefined,
    ],
  ];
  return (
    <dl className="grid grid-cols-2 border-t-2 border-chart sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6">
      {figures.map(([label, value, sub]) => (
        <div key={label} className="flex flex-col gap-1 border-b border-rule py-3 pr-3">
          <dt className={`${LABEL} text-chart-2`}>{label}</dt>
          <dd className="font-display text-4xl leading-none tabular-nums">{value}</dd>
          {sub && <dd className="text-sm text-chart-2">{sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

// ── Requests per hour, with the open backlog ────────────────────────────────────────────────

function PerHour({ data, covered }: { data: DashboardSummary; covered: StaffHelpRequest[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const start = Date.parse(data.from);
  const end = data.incident?.closedAt
    ? Date.parse(data.incident.closedAt)
    : Date.parse(data.generatedAt);
  const span = Math.max(HOUR, end - start);
  // About 12 to 36 columns, whatever the incident's length.
  const step = span <= 36 * HOUR ? HOUR : span <= 108 * HOUR ? 3 * HOUR : 12 * HOUR;
  const first = Math.floor(start / step) * step;
  const count = Math.max(1, Math.ceil((end - first) / step));
  const buckets = Array.from({ length: count }, (_, i) => {
    const from = first + i * step;
    const to = from + step;
    const received = covered.filter((r) => {
      const at = Date.parse(r.receivedAt);
      return at >= from && at < to;
    }).length;
    // Open at the end of the bucket: arrived by then, not yet closed by then.
    const openAt = covered.filter((r) => {
      const at = Date.parse(r.receivedAt);
      const closed =
        r.status === 'resolved' || r.status === 'cancelled'
          ? Date.parse(r.resolvedAt ?? r.updatedAt)
          : Infinity;
      return at < to && closed >= to;
    }).length;
    return { from, received, openAt };
  });
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.received, b.openAt)));
  const W = 720;
  const H = 220;
  const left = 28;
  const bottom = 26;
  const plotW = W - left - 8;
  const plotH = H - bottom - 10;
  const colW = plotW / count;
  const y = (v: number) => 10 + plotH - (v / max) * plotH;
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  const labelEvery = Math.ceil(count / 8);
  const line = buckets
    .map((b, i) => `${i === 0 ? 'M' : 'L'}${left + i * colW + colW / 2},${y(b.openAt)}`)
    .join(' ');
  const timeLabel = (ms: number) =>
    new Intl.DateTimeFormat(lang === 'tl' ? 'fil-PH' : 'en-PH', {
      hour: 'numeric',
      ...(step >= 12 * HOUR ? { day: 'numeric', month: 'short' } : {}),
    }).format(ms);

  return (
    <section aria-labelledby="per-hour" className="flex flex-col gap-3">
      <Head
        id="per-hour"
        title={t(step === HOUR ? 'report.perHour' : 'report.perPeriod', { hours: step / HOUR })}
      />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-labelledby="per-hour-desc"
      >
        <desc id="per-hour-desc">
          {t('report.perHourDesc', {
            total: covered.length,
            peak: Math.max(...buckets.map((b) => b.received)),
          })}
        </desc>
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={left}
              x2={W - 8}
              y1={y(v)}
              y2={y(v)}
              className="stroke-rule"
              strokeWidth="1"
            />
            <text
              x={left - 6}
              y={y(v) + 4}
              textAnchor="end"
              className="fill-chart-2 text-[11px] tabular-nums"
            >
              {v}
            </text>
          </g>
        ))}
        {buckets.map((b, i) =>
          b.received > 0 ? (
            <rect
              key={b.from}
              x={left + i * colW + colW * 0.15}
              width={colW * 0.7}
              y={y(b.received)}
              height={10 + plotH - y(b.received)}
              rx="2"
              className="fill-sea"
            />
          ) : null,
        )}
        <path
          d={line}
          fill="none"
          className="stroke-chart"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line
          x1={left}
          x2={W - 8}
          y1={10 + plotH}
          y2={10 + plotH}
          className="stroke-chart"
          strokeWidth="2"
        />
        {buckets.map((b, i) =>
          i % labelEvery === 0 ? (
            <text
              key={b.from}
              x={left + i * colW + colW / 2}
              y={H - 8}
              textAnchor="middle"
              className="fill-chart-2 text-[11px] tabular-nums"
            >
              {timeLabel(b.from)}
            </text>
          ) : null,
        )}
      </svg>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-[2px] bg-sea" />
          {t('report.legendReceived')}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-[3px] w-4 bg-chart" />
          {t('report.legendOpen')}
        </li>
      </ul>
    </section>
  );
}

// ── Time to acknowledge ─────────────────────────────────────────────────────────────────────

const ACK_BUCKETS = [
  { key: 'under15', max: 15 },
  { key: 'under30', max: 30 },
  { key: 'under60', max: 60 },
  { key: 'under120', max: 120 },
  { key: 'over120', max: Infinity },
] as const;

function AckTimes({ covered }: { covered: StaffHelpRequest[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const counts = ACK_BUCKETS.map(() => 0);
  let waiting = 0;
  for (const r of covered) {
    if (!r.acknowledgedAt) {
      if (r.status === 'new') waiting++;
      continue;
    }
    const minutes = (Date.parse(r.acknowledgedAt) - Date.parse(r.receivedAt)) / 60_000;
    counts[ACK_BUCKETS.findIndex((b) => minutes < b.max)]!++;
  }
  const rows = [
    ...ACK_BUCKETS.map((b, i) => ({
      label: t(`report.ack.${b.key}`),
      value: counts[i]!,
      wait: false,
    })),
    { label: t('report.ack.waiting'), value: waiting, wait: true },
  ];
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section aria-labelledby="ack-times" className="flex flex-col gap-3">
      <Head id="ack-times" title={t('report.ackTitle')} />
      <ul className="flex flex-col">
        {rows.map((row) => (
          <li
            key={row.label}
            className="grid min-h-10 grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 border-b border-rule"
          >
            <span className="text-base">{row.label}</span>
            <svg aria-hidden="true" className="h-4 w-full">
              {row.value > 0 && (
                <rect
                  width={`${(row.value / max) * 100}%`}
                  height="16"
                  rx="2"
                  className={row.wait ? 'fill-signal-amber' : 'fill-sea'}
                />
              )}
            </svg>
            <span className="text-right font-display text-xl leading-none tabular-nums">
              {formatCount(row.value, lang)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Tables ────────────────────────────────────────────────────────────────────────────────

function ByBarangay({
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
      <h4 id="by-barangay" className="font-display text-2xl leading-none uppercase">
        {t('dashboard.byBarangay')}
      </h4>
      <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0 print:mx-0 print:overflow-visible print:px-0">
        <table className="w-full min-w-[32rem] border-collapse text-base print:min-w-0">
          <thead>
            <tr className={TABLE_HEAD}>
              <th scope="col" className="py-2 pr-3 font-normal">
                {t('profile.barangay')}
              </th>
              {cols.map(([key, label]) => (
                <th key={key} scope="col" className="px-2 py-2 text-right font-normal">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.barangayId ?? 'none'} className="border-b border-rule">
                <th scope="row" className="py-2 pr-3 text-left font-semibold">
                  {barangayName(row.barangayId)}
                </th>
                {cols.map(([key]) => (
                  <td key={key} className="px-2 py-2 text-right tabular-nums">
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

function ByNeed({ covered }: { covered: StaffHelpRequest[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = HELP_REQUEST_TYPES.map((type) => {
    const all = covered.filter((r) => r.type === type);
    const open = all.filter((r) => (OPEN_HELP_STATUSES as readonly string[]).includes(r.status));
    return {
      type,
      total: all.length,
      open: open.length,
      // Open requests only, as in the table by barangay.
      people: open.reduce((sum, r) => sum + r.peopleCount, 0),
      resolved: all.filter((r) => r.status === 'resolved').length,
    };
  }).filter((r) => r.total > 0);
  return (
    <section aria-labelledby="by-need" className="flex flex-col gap-3">
      <h4 id="by-need" className="font-display text-2xl leading-none uppercase">
        {t('report.byNeed')}
      </h4>
      <table className="w-full border-collapse text-base">
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="py-2 pr-3 font-normal">
              {t('report.colNeed')}
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              {t('dashboard.colOpen')}
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              {t('dashboard.colPeople')}
            </th>
            <th scope="col" className="py-2 pl-2 text-right font-normal">
              {t('dashboard.colResolved')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type} className="border-b border-rule">
              <th scope="row" className="py-2 pr-3 text-left font-semibold">
                {t(`help.type.${row.type}`)}
              </th>
              <td className="px-2 py-2 text-right tabular-nums">{formatCount(row.open, lang)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{formatCount(row.people, lang)}</td>
              <td className="py-2 pl-2 text-right tabular-nums">
                {formatCount(row.resolved, lang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Centers({ centers }: { centers: Facility[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  if (centers.length === 0) return null;
  const sorted = [...centers].sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
  );
  return (
    <section aria-labelledby="report-centers" className="flex flex-col gap-3">
      <Head id="report-centers" title={t('report.centersTitle')} />
      <ul className="flex flex-col">
        {sorted.map((f) => {
          const status = effectiveFacilityStatus(f);
          const short = (f.supplies ?? []).filter((s) => s.level !== 'plenty');
          return (
            <li
              key={f.id}
              className="grid gap-x-6 gap-y-2 border-b border-rule py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.4fr)] print:grid-cols-[1.3fr_1fr_1.4fr]"
            >
              <span className="flex flex-col">
                <span className="font-semibold">{f.name}</span>
                <span className="text-sm text-chart-2">{t(`dashboard.kind.${f.kind}`)}</span>
              </span>
              <span className="flex flex-col gap-1.5">
                <span className="flex items-baseline gap-2 tabular-nums">
                  {f.capacity != null
                    ? `${formatCount(f.headcount ?? 0, lang)} / ${formatCount(f.capacity, lang)}`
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
                  <span className="text-sm text-chart-2">{t('report.suppliesOk')}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
