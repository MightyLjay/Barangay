import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CopyPlus, ShieldQuestion, Timer } from 'lucide-react';
import { OPEN_HELP_STATUSES, type DashboardSummary } from '@barangay/shared';
import { formatCount, formatElapsed } from '../../lib/format';

/** A section's title, with a note or a link beside it. */
export function SectionHead({
  id,
  title,
  aside,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 id={id} className="text-heading">
        {title}
      </h3>
      {aside}
    </div>
  );
}

// ── The scoreboard ───────────────────────────────────────────────────────────────────────────

function Tile({
  label,
  value,
  sub,
  paint,
  children,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  paint: 'signal' | 'safe';
  children?: ReactNode;
}) {
  return (
    <div
      className={`relative flex min-w-0 flex-col gap-1.5 px-4 pt-4 pb-6 break-words max-[22.4rem]:px-3 max-[18.7rem]:px-2 lg:px-8 lg:pt-6 lg:pb-7 ${
        paint === 'signal' ? 'bg-signal' : 'bg-safe text-white'
      }`}
    >
      <p className="text-sm leading-tight font-semibold lg:text-base">{label}</p>
      <p className="mt-auto text-[clamp(3rem,6vw,5.5rem)] leading-[0.9] font-bold tracking-[-0.04em]">
        {value}
      </p>
      {sub && (
        <p className="text-sm leading-snug max-[18.7rem]:text-[0.8rem] lg:text-base">{sub}</p>
      )}
      {children}
    </div>
  );
}

/** The four numbers that matter, across the whole screen: yellow while someone is waiting. */
export function KpiRow({ data }: { data: DashboardSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const h = data.helpRequests;
  const open = OPEN_HELP_STATUSES.reduce((sum, s) => sum + h.byStatus[s], 0);
  const c = data.evacuationCenters;
  const share = c.capacity > 0 ? Math.min(1, c.headcount / c.capacity) : 0;

  return (
    <div className="grid grid-cols-2 gap-1.5 max-tiny:grid-cols-1 border-y-[6px] border-white bg-white xl:grid-cols-4">
      <Tile
        paint={h.byStatus.new > 0 ? 'signal' : 'safe'}
        label={t('dashboard.kpiWaiting')}
        value={formatCount(h.byStatus.new, lang)}
        sub={
          h.oldestWaitingAt
            ? t('dashboard.longestWait', { time: formatElapsed(h.oldestWaitingAt, lang) })
            : t('dashboard.noneWaiting')
        }
      />
      <Tile
        paint="safe"
        label={t('dashboard.kpiOpen')}
        value={formatCount(open, lang)}
        sub={t('dashboard.peopleInOpen', { count: h.peopleWaiting })}
      />
      <Tile
        paint="safe"
        label={t('dashboard.kpiCheckedIn')}
        value={formatCount(data.checkIns.safe + data.checkIns.evacuated, lang)}
        sub={t('dashboard.safeEvacuated', {
          safe: formatCount(data.checkIns.safe, lang),
          evacuated: formatCount(data.checkIns.evacuated, lang),
        })}
      />
      <Tile
        paint="safe"
        label={t('dashboard.kpiCenters')}
        value={formatCount(c.headcount, lang)}
        sub={
          c.capacity > 0
            ? t('dashboard.capacity', {
                capacity: formatCount(c.capacity, lang),
                full: c.full,
              })
            : t('dashboard.noCapacity')
        }
      >
        {c.capacity > 0 && <Meter share={share} label={t('dashboard.kpiCenters')} onPaint />}
      </Tile>
    </div>
  );
}

/**
 * How full, as an 8px bar drawn in SVG (width by attribute: the CSP forbids inline styles). Along the
 * bottom of a painted tile it is white; on white it is green, and ink once nearly full.
 */
export function Meter({
  share,
  label,
  onPaint,
}: {
  share: number;
  label: string;
  onPaint?: boolean;
}) {
  const nearlyFull = share >= 0.9;
  const pct = `${Math.max(share > 0 ? 2 : 0, share * 100)}%`;
  return (
    <svg
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      className={
        onPaint
          ? 'absolute inset-x-4 bottom-2.5 block h-1.5 w-[calc(100%-2rem)] lg:inset-x-8 lg:w-[calc(100%-4rem)]'
          : 'my-1 h-2 w-full'
      }
    >
      <rect width="100%" height="100%" rx="4" className={onPaint ? 'fill-white/30' : 'fill-rule'} />
      <rect
        width={pct}
        height="100%"
        rx="4"
        className={onPaint ? 'fill-white' : nearlyFull ? 'fill-ink' : 'fill-safe'}
      />
    </svg>
  );
}

export function Attention({ data }: { data: DashboardSummary }) {
  const { t } = useTranslation();
  const h = data.helpRequests;
  const items = [
    h.medianAckMinutes != null && {
      icon: Timer,
      text: t('dashboard.medianAck', { minutes: h.medianAckMinutes }),
    },
    h.possibleDuplicates > 0 && {
      icon: CopyPlus,
      text: t('dashboard.possibleDuplicates', { count: h.possibleDuplicates }),
    },
    h.unverified > 0 && {
      icon: ShieldQuestion,
      text: t('dashboard.unverified', { count: h.unverified }),
    },
  ].filter(Boolean) as { icon: typeof Timer; text: string }[];
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-7 gap-y-2">
      {items.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-2 text-base text-ink">
          <Icon aria-hidden="true" className="size-5 shrink-0 text-safe" />
          {text}
        </li>
      ))}
      {(h.possibleDuplicates > 0 || h.unverified > 0) && (
        <li>
          <Link
            to="/staff"
            className="inline-flex min-h-11 items-center text-base font-semibold text-safe underline underline-offset-4"
          >
            {t('dashboard.reviewRequests')}
          </Link>
        </li>
      )}
    </ul>
  );
}
