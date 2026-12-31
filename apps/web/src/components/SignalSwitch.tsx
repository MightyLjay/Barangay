import { useTranslation } from 'react-i18next';
import { Wifi, WifiOff } from 'lucide-react';
import { useNoSignal } from '../hooks/useConnectivity';
import { setNoSignal } from '../lib/connectivity';

/**
 * The public demo's "No signal" switch, in the demo strip. Pressed, the app behaves as on a phone
 * with no network: a help request waits on the phone, and it goes out by itself when the signal
 * is switched back. It is the offline design made visible in one click.
 */
export function SignalSwitch() {
  const { t } = useTranslation();
  const noSignal = useNoSignal();
  const Icon = noSignal ? Wifi : WifiOff;

  // The label says what a press will do; the yellow says the signal is off. The strip is slim, so
  // the touch area reaches a little below it.
  return (
    <button
      type="button"
      onClick={() => setNoSignal(!noSignal)}
      className={`relative inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-left text-xs leading-tight font-semibold transition-colors duration-150 after:absolute after:inset-x-0 after:top-0 after:-bottom-2 max-tiny:shrink max-tiny:px-2 sm:text-sm [&:lang(tl)]:max-[19rem]:shrink [&:lang(tl)]:max-[19rem]:px-2 ${
        noSignal ? 'bg-signal text-ink' : 'text-white hover:bg-white/15'
      }`}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0 sm:size-5" strokeWidth={2.25} />
      {noSignal ? (
        t('connectivity.signalBack')
      ) : (
        <>
          <span className="sm:hidden">{t('demo.noSignalShort')}</span>
          <span className="hidden sm:inline">{t('demo.noSignal')}</span>
        </>
      )}
    </button>
  );
}
