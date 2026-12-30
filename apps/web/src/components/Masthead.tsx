import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Phone } from 'lucide-react';
import { LanguageSwitcher } from './LanguageSwitcher';

/**
 * The header of every screen. On phones it lies on the screen's own paint, so the zone below runs
 * to the top (a zone starts with 4rem of space for it) and its words turn white on red and green.
 * On laptops it is a white bar that stays in view, with the menu and 911.
 */
export function Masthead({
  home,
  subtitle,
  className = '',
  children,
}: {
  home: string;
  subtitle?: string;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header
      className={`relative z-20 -mb-16 flex h-16 items-center justify-between gap-2 px-4 sm:gap-3 group-has-data-paint/frame:text-white sm:px-6 lg:sticky lg:top-0 lg:mb-0 lg:h-18 lg:gap-6 lg:border-b lg:border-rule lg:bg-white lg:px-8 lg:group-has-data-paint/frame:text-ink print:hidden ${className}`}
    >
      <Link
        to={home}
        className="flex min-h-11 min-w-0 items-center gap-2 rounded-md text-base font-semibold max-[18.7rem]:text-sm sm:gap-2.5 lg:shrink-0"
      >
        {/* On the narrowest phones the staff's title needs the room: 911 is up here as well. Below
            300 px (a small phone set to large text) neither fits beside the buttons but the logo. */}
        <img
          src="/logo.svg"
          alt=""
          className={`size-9 shrink-0 lg:size-10 ${children ? '' : 'max-[23.4rem]:size-8 max-[22.4rem]:hidden max-[18.7rem]:block'}`}
        />
        <span
          className={`flex min-w-0 flex-col leading-tight ${children ? 'max-tiny:sr-only lg:max-xl:sr-only' : ''}`}
        >
          <h1 className={`tracking-[-0.01em] ${subtitle ? 'max-sm:sr-only' : ''}`}>
            {t('app.name')}
          </h1>
          {subtitle && (
            // On two lines when it has to ("Mga responder"): never cut short.
            <span className="text-sm leading-tight max-[18.7rem]:sr-only sm:text-xs sm:font-normal sm:opacity-80">
              {subtitle}
            </span>
          )}
        </span>
      </Link>
      {children}
      <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
        <LanguageSwitcher />
        {/* Residents have 911 in the phone's menu; staff screens have it here. */}
        {!children && (
          <a
            href="tel:911"
            aria-label={t('emergency.callAria')}
            className="flex min-h-11 items-center gap-1.5 rounded-full bg-help px-3 text-base font-semibold text-white ring-2 ring-white sm:px-3.5 lg:hidden"
          >
            <Phone aria-hidden="true" className="size-5 max-[26.8rem]:hidden" strokeWidth={2.25} />
            911
          </a>
        )}
        <a
          href="tel:911"
          aria-label={t('emergency.callAria')}
          className="hidden min-h-11 items-center gap-2 rounded-full bg-help px-5 text-base font-semibold whitespace-nowrap text-white transition-colors duration-150 hover:bg-help-dark lg:flex"
        >
          <Phone aria-hidden="true" className="size-5" strokeWidth={2.25} />
          <span>
            {/* From 1360 px: a 1280 px laptop has no room for "Tumawag" beside the menu. */}
            <span className="max-[85rem]:sr-only">{t('emergency.call')} </span>911
          </span>
        </a>
      </div>
    </header>
  );
}
