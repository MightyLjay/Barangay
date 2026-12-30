import { useTranslation } from 'react-i18next';
import { OPEN_HELP_STATUSES, type DashboardReport, type DashboardSummary } from '@barangay/shared';
import { LABEL } from '../../components/formStyles';
import { formatCount } from '../../lib/format';
import { reportDay, reportHour } from './time';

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
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  // Everything is placed in percent of the room there is, so the letters keep their size when the
  // chart gets narrow: they are never part of a picture that shrinks.
  const x = (column: number) => `${(column / count) * 100}%`;
  const y = (v: number) => `${100 - (v / max) * 100}%`;
  const line = items.map((b, i) => `${i === 0 ? 'M' : 'L'}${i + 0.5},${max - b.open}`).join(' ');
  // Eight times fit under a wide chart and four under a narrow one, or two when each has its day
  // and on the smallest phones.
  const labelEvery = Math.ceil(count / 8);
  const shownFrom = (label: number) =>
    label % 2 === 1
      ? 'hidden @min-[560px]:block'
      : label % 4 === 2
        ? hours > 1
          ? 'hidden @min-[220px]:block'
          : 'hidden @min-[190px]:block'
        : '';

  return (
    <section aria-labelledby="per-hour" className="flex flex-col gap-3">
      <Head
        id="per-hour"
        title={t(hours === 1 ? 'report.perHour' : 'report.perPeriod', { hours })}
      />
      <div
        className={`@container pt-2 pr-2 ${max < 1000 ? 'pl-10' : 'pl-14'} ${hours > 1 ? 'pb-13' : 'pb-8'}`}
      >
        <svg
          className="h-44 w-full overflow-visible sm:h-52 print:h-40"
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
              <line x1="0" x2="100%" y1={y(v)} y2={y(v)} className="stroke-rule" />
              <text
                x="-8"
                y={y(v)}
                dy="0.35em"
                textAnchor="end"
                className="fill-ink-2 text-sm tabular-nums"
              >
                {formatCount(v, lang)}
              </text>
            </g>
          ))}
          {items.map((b, i) =>
            b.received > 0 ? (
              <rect
                key={b.from}
                x={x(i + 0.15)}
                width={x(0.7)}
                y={y(b.received)}
                height={`${(b.received / max) * 100}%`}
                rx="4"
                className="fill-safe"
              />
            ) : null,
          )}
          <svg
            viewBox={`0 0 ${count} ${max}`}
            preserveAspectRatio="none"
            className="overflow-visible"
          >
            <path
              d={line}
              fill="none"
              vectorEffect="non-scaling-stroke"
              className="stroke-ink"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>
          <line x1="0" x2="100%" y1="100%" y2="100%" className="stroke-ink" strokeWidth="2" />
          {items.map((b, i) =>
            i % labelEvery === 0 ? (
              <text
                key={b.from}
                x={x(i + 0.5)}
                y="100%"
                textAnchor="middle"
                className={`fill-ink-2 text-sm tabular-nums ${shownFrom(i / labelEvery)}`}
              >
                <tspan x={x(i + 0.5)} dy="1.7em">
                  {reportHour(b.from, lang)}
                </tspan>
                {/* Longer periods: the chart covers several days. */}
                {hours > 1 && (
                  <tspan x={x(i + 0.5)} dy="1.3em">
                    {reportDay(b.from, lang)}
                  </tspan>
                )}
              </text>
            ) : null,
          )}
        </svg>
      </div>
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
