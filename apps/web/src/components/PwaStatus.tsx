import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CircleCheck, RefreshCw, X } from 'lucide-react';
import { Alert } from './Alert';

/** Long enough to read twice; then the screen is theirs again. */
const SAVED_SHOWN_MS = 10_000;

/**
 * Two messages from the service worker:
 * - "offline ready": shown once, the first time the app is fully saved on the phone.
 *   This reassurance matters — the app only helps offline if it was opened online first.
 * - "update available": we ask instead of reloading by ourselves (see vite.config.ts).
 * Both wait while someone is asking for help, where every line pushes the next question down.
 */
export function PwaStatus() {
  const { t } = useTranslation();
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  const asking = useLocation().pathname === '/help';
  const showSaved = offlineReady && !needRefresh && !asking;
  useEffect(() => {
    if (!showSaved) return;
    const timer = window.setTimeout(() => setOfflineReady(false), SAVED_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [showSaved, setOfflineReady]);

  if (asking) return null;

  if (needRefresh) {
    return (
      <Alert
        tone="info"
        icon={RefreshCw}
        actions={
          <>
            <button
              type="button"
              onClick={() => void updateServiceWorker()}
              className="min-h-11 rounded-full bg-safe px-5 text-base font-semibold text-white hover:bg-safe-dark"
            >
              {t('pwa.update')}
            </button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              className="min-h-11 rounded-full px-4 text-base font-semibold text-safe underline underline-offset-4"
            >
              {t('pwa.later')}
            </button>
          </>
        }
      >
        {t('pwa.updateAvailable')}
      </Alert>
    );
  }

  if (showSaved) {
    // One line on a phone and an icon to close it, so the first-visit notice takes little room.
    return (
      <Alert
        tone="success"
        icon={CircleCheck}
        actions={
          <button
            type="button"
            onClick={() => setOfflineReady(false)}
            aria-label={t('pwa.close')}
            className="-my-2 -mr-2 flex size-11 items-center justify-center rounded-full text-safe hover:bg-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        }
      >
        <span className="sm:hidden">{t('pwa.offlineReadyShort')}</span>
        <span className="hidden sm:inline">{t('pwa.offlineReady')}</span>
      </Alert>
    );
  }

  return null;
}
