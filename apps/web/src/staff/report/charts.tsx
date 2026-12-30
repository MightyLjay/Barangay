import { useTranslation } from 'react-i18next';
import { OPEN_HELP_STATUSES, type DashboardReport, type DashboardSummary } from '@barangay/shared';
import { LABEL } from '../../components/formStyles';
import { formatCount } from '../../lib/format';
import { reportHour } from './time';

export function Head({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h4 id={id} className="text-heading">
        {title}
      </h4>
      {note && <p className="text-sm text-ink-2">{note}</p>}
    </div>
  );
}

// ── Key figures ───────────────────────────────────────────────────────────────────────────────

export function Figures({ data }: { data: DashboardSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const h = data.helpRequests;
  const open = OPEN_HELP_STATUSES.reduce((sum, s) => sum + h.byStatus[s], 0);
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
      data.report && t('report.figHelped', { count: data.report.peopleHelped }),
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
    <dl className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 2xl:grid-cols-6 print:grid-cols-6 print:gap-x-3">
      {figures.map(([label, value, sub]) => (
        <div key={label} className="flex flex-col gap-1 border-t-2 border-rule py-4">
          <dt className={`${LABEL} text-ink-2`}>{label}</dt>
          <dd className="text-4xl leading-none font-bold tracking-[-0.03em] sm:text-5xl print:text-3xl">
            {value}
          </dd>
          {sub && <dd className="text-sm text-ink-2">{sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

// ── Requests per hour, with the open backlog ────────────────────────────────────────────────

export function PerHour({ periods }: { periods: DashboardReport['periods'] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { hours, items } = periods;
  const count = items.length;
  const max = Math.max(1, ...items.map((b) => Math.max(b.received, b.open)));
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
  const line = items
    .map((b, i) => `${i === 0 ? 'M' : 'L'}${left + i * colW + colW / 2},${y(b.open)}`)
    .join(' ');

  return (
    <section aria-labelledby="per-hour" className="flex flex-col gap-3">
      <Head
        id="per-hour"
        title={t(hours === 1 ? 'report.perHour' : 'report.perPeriod', { hours })}
      />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-labelledby="per-hour-desc"
      >
        <desc id="per-hour-desc">
          {t('report.perHourDesc', {
            total: items.reduce((sum, b) => sum + b.received, 0),
            peak: Math.max(...items.map((b) => b.received)),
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
              className="fill-ink-2 text-[11px] tabular-nums"
            >
              {v}
            </text>
          </g>
        ))}
        {items.map((b, i) =>
          b.received > 0 ? (
            <rect
              key={b.from}
              x={left + i * colW + colW * 0.15}
              width={colW * 0.7}
              y={y(b.received)}
              height={10 + plotH - y(b.received)}
              rx="4"
              className="fill-safe"
            />
          ) : null,
        )}
        <path
          d={line}
          fill="none"
          className="stroke-ink"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line
          x1={left}
          x2={W - 8}
          y1={10 + plotH}
          y2={10 + plotH}
          className="stroke-ink"
          strokeWidth="2"
        />
        {items.map((b, i) =>
          i % labelEvery === 0 ? (
            <text
              key={b.from}
              x={left + i * colW + colW / 2}
              y={H - 8}
              textAnchor="middle"
              className="fill-ink-2 text-[11px] tabular-nums"
            >
              {reportHour(b.from, lang, hours >= 12)}
            </text>
          ) : null,
        )}
      </svg>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-full bg-safe" />
          {t('report.legendReceived')}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-[3px] w-4 bg-ink" />
          {t('report.legendOpen')}
        </li>
      </ul>
    </section>
  );
}

// ── Time to acknowledge ─────────────────────────────────────────────────────────────────────

const ACK_GROUPS = ['under15', 'under30', 'under60', 'under120', 'over120'] as const;

export function AckTimes({
  answered,
  waiting,
}: {
  answered: DashboardReport['answered'];
  waiting: number;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = [
    ...ACK_GROUPS.map((group) => ({
      label: t(`report.ack.${group}`),
      value: answered[group],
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
            className="grid min-h-10 print:min-h-8 grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 print:grid-cols-[10rem_minmax(0,1fr)_1.5rem] border-b border-rule"
          >
            <span className="text-base">{row.label}</span>
            <svg aria-hidden="true" className="h-4 w-full">
              {row.value > 0 && (
                <rect
                  width={`${(row.value / max) * 100}%`}
                  height="100%"
                  rx="8"
                  className={row.wait ? 'fill-signal' : 'fill-safe'}
                />
              )}
            </svg>
            <span className="text-right font-bold text-xl leading-none tabular-nums">
              {formatCount(row.value, lang)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
