import { useTranslation } from 'react-i18next';
import { Wind } from 'lucide-react';

/** PAGASA's Tropical Cyclone Wind Signal for the area, as the LGU relays it, in signal yellow. */
export function WindSignalTag({ signal }: { signal: number | null | undefined }) {
  const { t } = useTranslation();
  if (!signal) return null;
  return (
    <span
      title={t('windSignal.source')}
      className="inline-flex min-h-9 items-center gap-2 rounded-full bg-signal px-4 text-base font-semibold whitespace-nowrap text-ink"
    >
      <Wind aria-hidden="true" className="size-5" strokeWidth={2.5} />
      {t('windSignal.tag', { n: signal })}
    </span>
  );
}
