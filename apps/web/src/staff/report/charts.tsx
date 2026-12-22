import { useTranslation } from 'react-i18next';
import { OPEN_HELP_STATUSES, type DashboardSummary, type StaffHelpRequest } from '@barangay/shared';
import { LABEL } from '../../components/bulletin';
import { formatCount } from '../../lib/format';

const HOUR = 3_600_000;

export function Head({ id, title, note }: { id: string; title: string; note?: string }) {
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

export function Figures({
  data,
  covered,
}: {
  data: DashboardSummary;
  covered: StaffHelpRequest[];
}) {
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

export function PerHour({
  data,
  covered,
}: {
  data: DashboardSummary;
  covered: StaffHelpRequest[];
}) {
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

export function AckTimes({ covered }: { covered: StaffHelpRequest[] }) {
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
