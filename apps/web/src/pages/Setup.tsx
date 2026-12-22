import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BUTTON_INK } from '../components/Field';
import { PrivacyNotice } from '../components/PrivacyNotice';
import { ProfileForm } from '../components/ProfileForm';
import { BandFigure, ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useReference } from '../hooks/useReference';
import { useProfile } from '../hooks/useProfile';
import { saveProfile } from '../lib/resident';
import { HOME_PATH } from '../lib/showcase';

/** Only same-app paths, so a crafted link can't send people elsewhere after registering. */
function safeNext(value: string | null): string {
  return value && /^\/[a-z/-]*$/i.test(value) ? value : HOME_PATH;
}

/**
 * One-time registration: 1) privacy notice and consent, 2) name, barangay, household.
 * Works offline: it is saved on the phone and sent when there is signal.
 */
export function Setup() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const { loaded, profile, noStorage } = useProfile();
  const { barangays } = useReference();
  const [consentAt, setConsentAt] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);

  if (loaded && profile) return <Navigate to={next} replace />;
  if (noStorage) {
    return (
      <ResidentPage title={t('setup.title')}>
        <StorageProblem />
      </ResidentPage>
    );
  }
  const step = consentAt ? 2 : 1;

  return (
    <ResidentPage
      title={t('setup.title')}
      intro={t('setup.intro')}
      form
      band={
        // Two steps, as the bulletin numbers its readings: the current one in white.
        <ol className="mt-1 grid max-w-md grid-cols-2 gap-3 border-t border-white/25 pt-4">
          {([1, 2] as const).map((n) => (
            <li
              key={n}
              className={n === step ? '' : 'opacity-60'}
              aria-current={n === step ? 'step' : undefined}
            >
              <BandFigure value={n} label={t(n === 1 ? 'setup.stepPrivacy' : 'setup.stepYou')} />
            </li>
          ))}
        </ol>
      }
    >
      {!consentAt ? (
        <div className="flex flex-col gap-5">
          <h3 className="font-display text-2xl leading-none uppercase">{t('privacy.title')}</h3>
          <PrivacyNotice />
          <div className="flex flex-col gap-4 border-t-2 border-chart pt-6">
            <label className="flex min-h-12 items-center gap-3 rounded-md border border-rule bg-white px-3 text-base font-semibold">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="size-6 shrink-0"
              />
              {t('privacy.agree')}
            </label>
            <button
              type="button"
              disabled={!agreed}
              onClick={() => setConsentAt(new Date().toISOString())}
              className={`${BUTTON_INK} min-h-14 text-lg`}
            >
              {t('privacy.continue')}
            </button>
          </div>
        </div>
      ) : (
        <ProfileForm
          barangays={barangays}
          submitLabel={t('privacy.continue')}
          onSubmit={async (values) => {
            await saveProfile(values, consentAt);
            void navigate(next, { replace: true });
          }}
        />
      )}
    </ResidentPage>
  );
}
