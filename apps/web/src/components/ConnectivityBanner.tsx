import { useTranslation } from 'react-i18next';
import { CloudOff, WifiOff } from 'lucide-react';
import { useConnectivity, useDeviceOnline, useNoSignal } from '../hooks/useConnectivity';
import { Alert } from './Alert';

/** Calm, not alarming: being offline is expected during a typhoon and the app still works. */
export function ConnectivityBanner() {
  const online = useConnectivity();
  const noSignal = useNoSignal();
  const deviceOnline = useDeviceOnline();
  const { t } = useTranslation();

  if (online) return null;
  // The phone has a network but our server doesn't answer: don't blame the person's internet.
  if (deviceOnline) {
    return (
      <Alert tone="warning" icon={CloudOff}>
        {t('connectivity.unreachable')}
      </Alert>
    );
  }
  return (
    <Alert tone="warning" icon={WifiOff}>
      {/* The demo's switch is on: say what to try (the switch in the demo strip brings it back). */}
      {t(noSignal ? 'connectivity.noSignal' : 'connectivity.offline')}
    </Alert>
  );
}
