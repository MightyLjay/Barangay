import { useTranslation } from 'react-i18next';
import { CloudUpload } from 'lucide-react';
import { usePendingOutbox } from '../hooks/useProfile';
import { useConnectivity } from '../hooks/useConnectivity';
import { useNow } from '../hooks/useReference';
import { Alert } from './Alert';

/**
 * "N updates on this phone are still waiting to be sent" — on every screen, so people know their
 * request or check-in hasn't reached anyone yet. Hidden for the first seconds, so a normal send
 * doesn't flash a warning.
 */
export function PendingBanner() {
  const { t } = useTranslation();
  const { count, oldest } = usePendingOutbox();
  const online = useConnectivity();
  const now = useNow(5_000);

  if (count === 0 || oldest === null) return null;
  // Without signal the strip above says it (ConnectivityBanner).
  if (!online || now - oldest < 15_000) return null;
  return (
    <Alert tone="info" icon={CloudUpload}>
      {t('outbox.waiting', { count })}
    </Alert>
  );
}
