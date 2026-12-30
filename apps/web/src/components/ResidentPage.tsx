import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { HOME_PATH } from '../lib/showcase';
import { CourtLines, paintProps, type Paint } from './Court';

/**
 * Every resident screen except Home and Request Help: a painted zone with the screen's name, then
 * its content on white. On phones the zone is on top; on laptops the screen is a half court, with
 * the zone filling the left side and staying in view while the content scrolls.
 */
export function ResidentPage({
  title,
  heading,
  paint = 'floor',
  intro,
  stamp,
  aside,
  band,
  bandFirst = false,
  back = HOME_PATH,
  form = false,
  children,
}: {
  /** The screen's name: in the browser's tab, and the heading unless `heading` says otherwise. */
  title: string;
  heading?: ReactNode;
  paint?: Paint;
  intro?: ReactNode;
  stamp?: ReactNode;
  /** Opposite the title: a refresh button. */
  aside?: ReactNode;
  /** The lower part of the zone: figures, steps. */
  band?: ReactNode;
  /** On phones the band comes right under the title: 911 before anything there is to read. */
  bandFirst?: boolean;
  /** Where Back goes; `null` hides it (the first-run setup has nowhere to go back to). */
  back?: string | null;
  /** A form reads better in a narrower column. */
  form?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  // The browser tab, and what a screen reader says first on a new screen. Home keeps the app's name.
  const appName = t('app.name');
  useEffect(() => {
    document.title = `${title} · ${appName}`;
    return () => {
      document.title = appName;
    };
  }, [title, appName]);

  const onPaint = paint === 'help' || paint === 'safe';
  const transition = paint === 'help' ? 'court-help' : paint === 'safe' ? 'court-safe' : '';
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(24rem,5fr)_minmax(0,7fr)]">
      <section
        aria-labelledby="page-title"
        {...paintProps(
          paint,
          `relative lg:flex lg:flex-col lg:justify-end lg:overflow-clip ${transition}`,
        )}
      >
        {/* Held by its bottom edge: when it is taller than the window, its end still comes into sight. */}
        <div className="relative flex flex-col gap-5 overflow-hidden px-5 pt-16 pb-6 sm:px-6 lg:sticky lg:bottom-0 lg:min-h-[calc(100dvh-4.5rem)] lg:gap-8 lg:px-12 lg:pt-6 lg:pb-12">
          <CourtLines side="top" faint={!onPaint} className="lg:hidden" />
          {/* On laptops the lines keep to the lower part, clear of the title and what is read. */}
          <CourtLines
            side="bottom"
            faint={!onPaint}
            className="max-lg:hidden lg:top-auto lg:bottom-0 lg:h-[56%]"
          />
          {back !== null && (
            <Link
              to={back}
              className="relative -mb-3 flex min-h-11 items-center gap-2 self-start rounded-md pr-2 text-base font-semibold underline-offset-4 hover:underline lg:mb-[4dvh]"
            >
              <ArrowLeft aria-hidden="true" className="size-6" strokeWidth={2.25} />
              {t('common.back')}
            </Link>
          )}
          <div
            className={`relative flex items-start justify-between gap-4 ${back === null ? 'pt-3 lg:pt-[8dvh]' : ''}`}
          >
            <h2 id="page-title" className="min-w-0 text-title">
              {heading ?? title}
            </h2>
            {aside}
          </div>
          {(stamp || intro) && (
            <div
              className={`relative -mt-2 flex flex-col gap-3 lg:-mt-3 lg:gap-5 ${bandFirst ? 'max-lg:order-last max-lg:mt-0' : ''}`}
            >
              {stamp && <div className="text-base leading-snug">{stamp}</div>}
              {intro && <p className="max-w-prose text-base leading-relaxed lg:text-lg">{intro}</p>}
            </div>
          )}
          {band && <div className="relative lg:mt-auto">{band}</div>}
        </div>
      </section>
      <div className="flex-1 px-5 py-7 sm:px-6 lg:px-14 lg:py-12">
        <div className={form ? 'mx-auto w-full max-w-xl lg:mx-0 lg:max-w-2xl' : ''}>{children}</div>
      </div>
    </div>
  );
}

/** A figure in the zone: a big number over what it counts. */
export function ZoneFigure({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 max-tiny:flex-row max-tiny:items-baseline max-tiny:gap-2">
      <span className="text-4xl leading-none font-bold tracking-[-0.035em] max-tiny:text-2xl lg:text-5xl">
        {value}
      </span>
      <span className="text-sm leading-tight lg:text-base">{label}</span>
    </div>
  );
}

/** A round button on a zone, in the zone's own ink: Refresh. */
export const ZONE_BUTTON =
  'flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-current transition-colors duration-150 hover:bg-white/15 disabled:opacity-60';
