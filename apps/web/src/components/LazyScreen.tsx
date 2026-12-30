import { createContext, lazy, Suspense, use, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudAlert, WifiOff } from 'lucide-react';
import { Alert } from './Alert';
import { useConnectivity } from '../hooks/useConnectivity';

type Module = { default: ComponentType };

const buttonBase = 'min-h-11 rounded-full px-4 text-base font-semibold';

/** "Try again" for the screen below: builds a fresh download attempt. */
const RetryContext = createContext<() => void>(() => {});

/**
 * A screen that is a separate download (the staff screens, which residents never fetch).
 *
 * React.lazy remembers a failed download for good, and this app never reloads the page by itself,
 * so "Try again" builds a fresh lazy component instead. The message says why it failed: no signal,
 * or — with signal — most often an update on the server that replaced the files this copy of the
 * app knows about; then the "new version" notice above offers Update.
 */
export function lazyScreen(load: () => Promise<Module>): ComponentType {
  const attempt = () => lazy(() => load().catch(() => ({ default: ScreenUnavailable })));
  return function LazyScreen() {
    const [Screen, setScreen] = useState(attempt);
    return (
      <RetryContext value={() => setScreen(attempt)}>
        <Suspense fallback={<ScreenLoading />}>
          <Screen />
        </Suspense>
      </RetryContext>
    );
  };
}

function ScreenLoading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="late p-6 text-center text-base text-ink-2">
      {t('pwa.loading')}
    </p>
  );
}

function ScreenUnavailable() {
  const { t } = useTranslation();
  const online = useConnectivity();
  const onRetry = use(RetryContext);

  function retry() {
    // Ask the browser to look for a new version now, so "Update" appears if that is the cause.
    void navigator.serviceWorker
      ?.getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {});
    onRetry();
  }

  return (
    <Alert
      tone="warning"
      icon={online ? CloudAlert : WifiOff}
      actions={
        <button type="button" onClick={retry} className={`${buttonBase} underline`}>
          {t('pwa.tryAgain')}
        </button>
      }
    >
      {online ? t('pwa.screenFailed') : t('pwa.screenOffline')}
    </Alert>
  );
}
