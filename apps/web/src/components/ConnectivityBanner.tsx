import { useTranslation } from 'react-i18next';
import { CloudOff, WifiOff } from 'lucide-react';
import { useConnectivity, useDeviceOnline, useNoSignal } from '../hooks/useConnectivity';
import { usePendingOutbox } from '../hooks/useProfile';
import { Alert } from './Alert';

/**
 * Calm, not alarming: being offline is expected during a typhoon and the app still works. One strip
 * says it all, also how much is waiting on this phone (PendingBanner speaks up once there is signal).
 */
export function ConnectivityBanner() {
  const online = useConnectivity();
  const noSignal = useNoSignal();
  const deviceOnline = useDeviceOnline();
  const { count } = usePendingOutbox();
  const { t } = useTranslation();

  if (online) return null;
  // The phone has a network but our server doesn't answer: don't blame the person's internet.
  if (deviceOnline) {
    return (
      <Alert tone="warning" icon={CloudOff}>
        {count > 0 ? (
          t('connectivity.unreachableWaiting', { count })
        ) : (
          <>
            {t('connectivity.unreachable')}
            {/* A phone has room for the first half only. */}
            <span className="max-sm:hidden"> {t('connectivity.unreachableWhy')}</span>
          </>
        )}
      </Alert>
    );
  }
  return (
    <Alert tone="warning" icon={WifiOff}>
      {/* The demo's switch is on: say what to try (the switch in the demo strip brings it back). */}
      {count > 0
        ? t('connectivity.waiting', { count })
        : t(noSignal ? 'connectivity.noSignal' : 'connectivity.offline')}
    </Alert>
  );
}
