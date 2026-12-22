import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { HOME_PATH } from '../lib/showcase';

/**
 * Every resident screen except Home: a sea band with the screen's title (the bulletin's head, as
 * on Home), then the content on paper. `band` adds a row inside the band (figures, a stamp);
 * `aside` sits opposite the title (a refresh button). Forms read in a narrower column on laptops,
 * so an 18 px line stays under about 90 characters.
 */
export function ResidentPage({
  title,
  intro,
  stamp,
  aside,
  band,
  back = HOME_PATH,
  form = false,
  children,
}: {
  title: string;
  intro?: ReactNode;
  stamp?: ReactNode;
  aside?: ReactNode;
  band?: ReactNode;
  /** Where Back goes; `null` hides it (the first-run setup has nowhere to go back to). */
  back?: string | null;
  form?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const column = form ? 'lg:max-w-3xl' : '';

  // The browser tab, and what a screen reader says first on a new screen. Home keeps the app's name.
  const appName = t('app.name');
  useEffect(() => {
    document.title = `${title} · ${appName}`;
    return () => {
      document.title = appName;
    };
  }, [title, appName]);

  return (
    <>
      <section aria-labelledby="page-title" className="bulletin-sea text-white">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-4 pt-2 pb-5 sm:pb-6 lg:max-w-6xl lg:gap-4 lg:px-8 lg:pt-4 lg:pb-8">
          {back !== null && (
            <Link
              to={back}
              className="-ml-1 flex min-h-11 items-center gap-2 self-start rounded-md px-1 text-base font-semibold text-white underline-offset-4 hover:underline focus-visible:shadow-none focus-visible:outline-white"
            >
              <ArrowLeft aria-hidden="true" className="size-5" />
              {t('common.back')}
            </Link>
          )}
          <div
            className={`flex items-start justify-between gap-x-4 gap-y-3 ${back === null ? 'pt-3 lg:pt-4' : ''}`}
          >
            <div className={`min-w-0 ${column}`}>
              <h2
                id="page-title"
                className="font-display text-[1.75rem] leading-none text-balance uppercase sm:text-3xl lg:text-[2.5rem]"
              >
                {title}
              </h2>
              {stamp && (
                <div className="mt-1.5 text-base text-sea-ink tabular-nums lg:mt-2">{stamp}</div>
              )}
              {intro && (
                <p className="mt-2.5 max-w-2xl text-base text-sea-ink lg:text-lg">{intro}</p>
              )}
            </div>
            {aside}
          </div>
          {band}
        </div>
      </section>
      <div className="mx-auto w-full max-w-xl px-4 py-6 lg:max-w-6xl lg:px-8 lg:py-10">
        <div className={column}>{children}</div>
      </div>
    </>
  );
}

/** A figure in the band: a big condensed number over its label (the bulletin's readings). */
export function BandFigure({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 border-l border-white/25 pl-3 first:border-l-0 first:pl-0 sm:pl-5">
      <span className="font-display text-[1.75rem] leading-none tabular-nums sm:text-4xl">
        {value}
      </span>
      <span className="font-display text-sm leading-tight tracking-[0.08em] text-sea-ink uppercase">
        {label}
      </span>
    </div>
  );
}

/** A quiet button on the sea (white outline), as Home's Refresh. */
export const SEA_BUTTON =
  'flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border-2 border-white/70 text-base font-semibold text-white transition-colors duration-150 ease-out hover:border-white hover:bg-white/12 focus-visible:shadow-none focus-visible:outline-white disabled:opacity-60 sm:px-4';
