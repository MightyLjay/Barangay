import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BUTTON_MAIN } from '../components/Field';
import { PrivacyNotice } from '../components/PrivacyNotice';
import { ProfileForm } from '../components/ProfileForm';
import { ResidentPage } from '../components/ResidentPage';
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
      <ResidentPage title={t('setup.title')} paint="safe">
        <StorageProblem />
      </ResidentPage>
    );
  }
  const step = consentAt ? 2 : 1;

  return (
    <ResidentPage
      title={t('setup.title')}
      intro={t('setup.intro')}
      paint="safe"
      form
      band={
        <ol className="flex flex-col gap-3">
          {([1, 2] as const).map((n) => (
            <li
              key={n}
              className={`flex items-center gap-3.5 text-lg ${n === step ? 'font-bold' : ''}`}
              aria-current={n === step ? 'step' : undefined}
            >
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-full border-[3px] border-white font-bold ${
                  n === step ? 'bg-signal text-ink' : n < step ? 'bg-white text-safe' : ''
                }`}
              >
                {n}
              </span>
              {t(n === 1 ? 'setup.stepPrivacy' : 'setup.stepYou')}
            </li>
          ))}
        </ol>
      }
    >
      {!consentAt ? (
        <div className="flex flex-col gap-5">
          <h3 className="text-heading">{t('privacy.title')}</h3>
          <PrivacyNotice />
          <div className="flex flex-col gap-4">
            <label className="flex min-h-14 items-center gap-3 rounded-md bg-wash px-4 py-2 text-base font-semibold">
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
              onClick={() => {
                setConsentAt(new Date().toISOString());
                // The notice is long: the next step starts at the top of the screen.
                window.scrollTo(0, 0);
              }}
              className={`${BUTTON_MAIN} min-h-16 text-xl`}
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
