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
      {/* On a phone the strip keeps to one line in every font: "made-up data" goes to a second line when
          it doesn't fit beside the switch, and that line is out of view, only read aloud. */}
      <p className="min-w-0 text-xs leading-tight max-sm:flex max-sm:h-[1lh] max-sm:flex-wrap max-sm:overflow-hidden sm:text-sm">
        <span className="font-semibold text-signal">{t('demo.label')}</span>
        <span className="whitespace-nowrap sm:hidden low:inline">
          <span aria-hidden="true">{'\u00a0·\u00a0'}</span>
          {t('demo.bannerShort')}
        </span>
        <span className="hidden sm:inline low:hidden">
          <span aria-hidden="true"> · </span>
          {t('demo.banner')}
        </span>
      </p>
      <SignalSwitch />
    </aside>
  );
}
