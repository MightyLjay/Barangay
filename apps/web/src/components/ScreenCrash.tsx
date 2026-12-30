import { Component, type ComponentType, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Phone, RotateCw, TriangleAlert } from 'lucide-react';
import { Alert } from './Alert';
import { BUTTON_HELP, BUTTON_MAIN } from './Field';
import { ResidentPage } from './ResidentPage';
import { WaysOn } from './WaysOn';

type Props = {
  /** Another place in the app is another chance: the crash is forgotten when this changes. */
  place: string;
  Crashed: ComponentType<{ onRetry: () => void }>;
  children: ReactNode;
};

/**
 * React takes the whole page away when a screen fails while it is drawn, and 911 with it. This
 * keeps what is around the screen and says what happened. (Only a class can catch such an error.)
 */
class CatchCrash extends Component<Props, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  override componentDidUpdate(before: Props) {
    if (this.state.crashed && before.place !== this.props.place) this.tryAgain();
  }

  tryAgain = () => this.setState({ crashed: false });

  override render() {
    const { Crashed, children } = this.props;
    return this.state.crashed ? <Crashed onRetry={this.tryAgain} /> : children;
  }
}

/** `resident`: a whole screen in the residents' frame. Elsewhere it is a notice with 911 in it. */
export function ScreenCrash({ resident, children }: { resident?: boolean; children: ReactNode }) {
  return (
    <CatchCrash place={useLocation().pathname} Crashed={resident ? CrashedPage : CrashedNotice}>
      {children}
    </CatchCrash>
  );
}

function CrashedPage({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <ResidentPage title={t('pwa.crashedTitle')} intro={t('pwa.crashedBody')} form>
      <div className="flex flex-col gap-6">
        <button type="button" onClick={onRetry} className={BUTTON_MAIN}>
          <RotateCw aria-hidden="true" className="size-6" />
          {t('pwa.tryAgain')}
        </button>
        <WaysOn />
      </div>
    </ResidentPage>
  );
}

function CrashedNotice({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <Alert
        tone="warning"
        icon={TriangleAlert}
        actions={
          <>
            <a href="tel:911" aria-label={t('emergency.callAria')} className={BUTTON_HELP}>
              <Phone aria-hidden="true" className="size-5" />
              911
            </a>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-full px-4 text-base font-semibold underline"
            >
              {t('pwa.tryAgain')}
            </button>
          </>
        }
      >
        <b>{t('pwa.crashedTitle')}.</b> {t('pwa.crashedBody')}
      </Alert>
    </div>
  );
}
