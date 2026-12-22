import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CopyPlus, ShieldQuestion, Timer } from 'lucide-react';
import { OPEN_HELP_STATUSES, type DashboardSummary } from '@barangay/shared';
import { formatCount, formatElapsed } from '../../lib/format';

/** A section title in the condensed face over the bulletin's 2px ink rule. */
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
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 border-chart pb-2">
      <h3 id={id} className="font-display text-2xl leading-none uppercase lg:text-3xl">
        {title}
      </h3>
      {aside}
    </div>
  );
}

// ── Readings in the band ─────────────────────────────────────────────────────────────────────

function Tile({
  label,
  value,
  sub,
  children,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 border-t border-white/25 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5 sm:first:border-l-0 sm:first:pl-0">
      <p className="font-display text-sm leading-tight tracking-[0.08em] text-sea-ink uppercase">
        {label}
      </p>
      <p className="font-display text-4xl leading-none tabular-nums lg:text-5xl">{value}</p>
      {children}
      {sub && <p className="text-sm text-sea-ink lg:text-base">{sub}</p>}
    </div>
  );
}

export function KpiRow({ data }: { data: DashboardSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const h = data.helpRequests;
  const open = OPEN_HELP_STATUSES.reduce((sum, s) => sum + h.byStatus[s], 0);
  const c = data.evacuationCenters;
  const share = c.capacity > 0 ? Math.min(1, c.headcount / c.capacity) : 0;

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/25 pt-4 lg:grid-cols-4 lg:pt-6">
      <Tile
        label={t('dashboard.kpiWaiting')}
        value={formatCount(h.byStatus.new, lang)}
        sub={
          h.oldestWaitingAt
            ? t('dashboard.longestWait', { time: formatElapsed(h.oldestWaitingAt, lang) })
            : t('dashboard.noneWaiting')
        }
      />
      <Tile
        label={t('dashboard.kpiOpen')}
        value={formatCount(open, lang)}
        sub={t('dashboard.peopleInOpen', { count: h.peopleWaiting })}
      />
      <Tile
        label={t('dashboard.kpiCheckedIn')}
        value={formatCount(data.checkIns.safe + data.checkIns.evacuated, lang)}
        sub={t('dashboard.safeEvacuated', {
          safe: formatCount(data.checkIns.safe, lang),
          evacuated: formatCount(data.checkIns.evacuated, lang),
        })}
      />
      <Tile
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
        {c.capacity > 0 && <Meter share={share} label={t('dashboard.kpiCenters')} onSea />}
      </Tile>
    </div>
  );
}

/**
 * How full, as a 6px bar drawn in SVG (width by attribute: the CSP forbids inline styles). On the
 * sea it is white on a faint track; on paper, sea on a hairline track, ink once nearly full.
 */
export function Meter({ share, label, onSea }: { share: number; label: string; onSea?: boolean }) {
  const nearlyFull = share >= 0.9;
  const pct = `${Math.max(share > 0 ? 2 : 0, share * 100)}%`;
  return (
    <svg
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      className="my-1 h-1.5 w-full"
    >
      <rect width="100%" height="6" rx="3" className={onSea ? 'fill-white/25' : 'fill-rule'} />
      <rect
        width={pct}
        height="6"
        rx="3"
        className={onSea ? 'fill-white' : nearlyFull ? 'fill-chart' : 'fill-sea'}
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
    <ul className="flex flex-wrap gap-x-6 gap-y-2">
      {items.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-2 text-base text-chart">
          <Icon aria-hidden="true" className="size-5 text-chart-2" />
          {text}
        </li>
      ))}
      {(h.possibleDuplicates > 0 || h.unverified > 0) && (
        <li>
          <Link to="/staff" className="text-base font-semibold text-sea underline">
            {t('dashboard.reviewRequests')}
          </Link>
        </li>
      )}
    </ul>
  );
}
