import { useTranslation } from 'react-i18next';
import { useReference } from '../hooks/useReference';
import { SignalSwitch } from './SignalSwitch';

/**
 * On the public demo only (the server says so): a slim strip above everything, so nobody mistakes
 * the fictional municipality for a real service and 911 stays the answer to a real emergency. It
 * also carries the "No signal" switch, so a visitor can try the app the way a typhoon leaves it.
 */
export function DemoBanner() {
  const { t } = useTranslation();
  const { meta } = useReference();
  if (!meta?.demo) return null;

  return (
    <aside
      aria-label={t('demo.label')}
      data-dark
      className="flex items-center justify-between gap-3 bg-ink py-0.5 pr-1 pl-4 text-white sm:pr-3 sm:pl-6 lg:pr-5 lg:pl-8 print:hidden"
    >
      <p className="min-w-0 text-xs leading-tight sm:text-sm">
        <span className="font-semibold text-signal">{t('demo.label')}</span>
        {/* What doesn't fit beside the switch on one line is only read aloud; Tagalog is longer. */}
        <span aria-hidden="true" className="max-[23.3rem]:hidden [&:lang(tl)]:max-[24.3rem]:hidden">
          {' '}
          ·{' '}
        </span>
        <span className="max-[23.3rem]:sr-only sm:hidden low:inline [&:lang(tl)]:max-[24.3rem]:sr-only">
          {t('demo.bannerShort')}
        </span>
        <span className="hidden sm:inline low:hidden">{t('demo.banner')}</span>
      </p>
      <SignalSwitch />
    </aside>
  );
}
