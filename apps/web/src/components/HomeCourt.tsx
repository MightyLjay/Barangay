import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  ArrowRight,
  Flame,
  House,
  Mountain,
  Siren,
  Tornado,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { BootstrapResponse } from '@barangay/shared';
import { COURT_ID, useCourtTransition } from '../lib/courtTransition';
import { CourtLines, paintProps } from './Court';
import { ALERTS_ID } from './HomeAlerts';

type Incident = NonNullable<BootstrapResponse['incident']>;

/**
 * Home's court: the two things a person opens this app to say, each half of the screen and all of
 * it a button, with the signal in the center circle on the line between them.
 */
export function HomeCourt({ incident }: { incident: Incident | null }) {
  const { t } = useTranslation();
  return (
    <div
      id={COURT_ID}
      className="grid flex-1 grid-rows-[minmax(max-content,1.25fr)_minmax(max-content,1fr)] lg:grid-cols-2 lg:grid-rows-1 low:grid-cols-2 low:grid-rows-1"
    >
      <h2 className="sr-only">{t('home.needHeading')}</h2>
      <div className="relative z-10 grid border-white max-lg:border-b-[5px] lg:border-r-[6px] low:border-r-[5px] low:border-b-0">
        <Half
          to="/help"
          paint="help"
          title={t('home.requestHelp')}
          hint={t('home.requestHelpHint')}
          more={t('home.worksOffline')}
        />
        <CenterCircle incident={incident} />
      </div>
      <Half to="/safe" paint="safe" title={t('home.imSafe')} hint={t('home.imSafeHint')} />
    </div>
  );
}

function Half({
  to,
  paint,
  title,
  hint,
  more,
}: {
  to: string;
  paint: 'help' | 'safe';
  title: string;
  hint: string;
  /** Said on laptops only, where there is room for it. */
  more?: string;
}) {
  const help = paint === 'help';
  const onClick = useCourtTransition(to);
  return (
    <Link
      to={to}
      onClick={onClick}
      {...paintProps(
        paint,
        `group relative flex flex-col overflow-hidden px-5 -outline-offset-8 transition-colors duration-150 focus-visible:shadow-none sm:px-6 lg:justify-center lg:px-10 lg:py-[3.5dvh] xl:px-14 ${
          help
            ? 'court-help pt-17 pb-[max(3.25rem,8.6dvh)] hover:bg-help-dark active:bg-help-dark low:pt-15 low:pr-16 low:pb-5'
            : 'court-safe pt-[max(3.5rem,9.2dvh)] pb-5 hover:bg-safe-dark active:bg-safe-dark lg:pl-[max(8.5rem,14vw)] xl:pl-[max(13rem,16vw)] low:pt-15 low:pl-20'
        }`,
      )}
    >
      <CourtLines side={help ? 'top' : 'bottom'} className="lg:hidden" />
      <CourtLines side={help ? 'left' : 'right'} className="max-lg:hidden" />
      <span className="relative text-paint lg:w-min low:w-min">{title}</span>{' '}
      <span className="relative mt-2.5 max-w-[min(16rem,calc(100%-3.75rem))] text-base leading-snug sm:max-w-md sm:text-lg lg:mt-[3dvh] lg:max-w-[18rem] xl:max-w-[21rem] xl:text-xl">
        {hint}
        {more && <span className="max-lg:hidden">. {more}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`flex size-[clamp(3rem,7.2dvh,3.75rem)] items-center justify-center rounded-full bg-white transition-transform duration-300 ease-court group-hover:translate-x-1.5 max-lg:absolute max-lg:right-5 max-lg:bottom-5 lg:relative lg:mt-[3.5dvh] lg:size-[clamp(3.25rem,8.5dvh,4.5rem)] ${
          help ? 'text-help' : 'text-safe'
        }`}
      >
        <ArrowRight className="size-1/2" strokeWidth={2.5} />
      </span>
    </Link>
  );
}

const TYPE_ICONS: Record<Incident['type'], LucideIcon> = {
  typhoon: Tornado,
  flood: Waves,
  earthquake: Activity,
  fire: Flame,
  landslide: Mountain,
  other: Siren,
};

/**
 * The center circle: the wind signal PAGASA raised, as the LGU relays it, or the kind of emergency
 * when it has none. It leads to the alerts below. With no emergency it is only paint.
 */
function CenterCircle({ incident }: { incident: Incident | null }) {
  const { t } = useTranslation();
  const place =
    'absolute z-10 flex size-[clamp(5.75rem,16.4dvh,7.75rem)] items-center justify-center rounded-full border-[5px] border-white max-lg:bottom-0 max-lg:left-1/2 max-lg:-translate-x-1/2 max-lg:translate-y-[calc(50%+2.5px)] lg:top-1/2 lg:right-0 lg:size-[clamp(10.5rem,min(19vw,37dvh),17rem)] lg:translate-x-[calc(50%+3px)] lg:-translate-y-1/2 lg:border-[7px] low:top-1/2 low:right-0 low:bottom-auto low:left-auto low:translate-x-[calc(50%+2.5px)] low:-translate-y-1/2';
  if (!incident) {
    return (
      <span aria-hidden="true" className={`${place} bg-safe text-white`}>
        <House className="size-1/2" strokeWidth={1.75} />
      </span>
    );
  }
  const Icon = TYPE_ICONS[incident.type] ?? Wind;
  return (
    <a
      href={`#${ALERTS_ID}`}
      // Only the size: its place must change at once when the screen does (a tablet is turned).
      className={`${place} flex-col bg-signal text-ink forced-color-adjust-none transition-[scale] duration-300 ease-court hover:scale-[1.03] focus-visible:shadow-none`}
    >
      {incident.windSignal ? (
        <span title={t('windSignal.source')} className="flex flex-col items-center">
          <span className="text-[clamp(0.7rem,1.85dvh,0.875rem)] leading-tight font-semibold lg:text-xl xl:text-2xl">
            {t('windSignal.label')}
          </span>{' '}
          <span className="text-[clamp(2.75rem,8dvh,3.75rem)] leading-[0.9] font-bold tracking-[-0.04em] lg:text-[clamp(5rem,min(9.6vw,18dvh),8.75rem)] lg:leading-[0.86]">
            {incident.windSignal}
          </span>
        </span>
      ) : (
        <>
          <Icon aria-hidden="true" className="size-9 lg:size-24" strokeWidth={2} />
          <span className="text-sm leading-tight font-bold lg:mt-1 lg:text-3xl">
            {t(`incident.type.${incident.type}`)}
          </span>
        </>
      )}
      <span className="max-w-[80%] truncate text-base max-lg:sr-only lg:mt-1 xl:mt-2 xl:text-lg">
        {incident.name}
      </span>
    </a>
  );
}
