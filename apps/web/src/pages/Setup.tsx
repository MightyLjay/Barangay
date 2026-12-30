import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown, FileText, LifeBuoy, ShieldCheck, UserRoundPen } from 'lucide-react';
import { BUTTON_MAIN } from '../components/Field';
import { PrivacyNotice } from '../components/PrivacyNotice';
import { ProfileForm } from '../components/ProfileForm';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useReference } from '../hooks/useReference';
import { useProfile } from '../hooks/useProfile';
import { db, type LocalHelpRequest } from '../lib/db';
import { saveProfile } from '../lib/resident';
import { HOME_PATH } from '../lib/showcase';

/** Only same-app paths, so a crafted link can't send people elsewhere after registering. */
function safeNext(value: string | null): string {
  return value && /^\/[a-z/-]*$/i.test(value) ? value : HOME_PATH;
}

/** The privacy notice in three lines, so agreeing fits on a phone's first screen. */
const SHORT = [
  { key: 'privacy.shortWhat', icon: FileText },
  { key: 'privacy.shortWhy', icon: LifeBuoy },
  { key: 'privacy.shortRights', icon: UserRoundPen },
] as const;

/**
 * One-time registration: 1) privacy notice and consent, 2) name and barangay. The rest of the
 * household is added later, from "I'm safe" or "My information".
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
  /** The last request for help from this phone: who asked does not type who they are twice. */
  const [asked, setAsked] = useState<LocalHelpRequest>();

  if (loaded && profile) return <Navigate to={next} replace />;
  if (noStorage) {
    return (
      <ResidentPage title={t('setup.title')} paint="safe">
        <StorageProblem />
      </ResidentPage>
    );
  }
  const step = consentAt ? 2 : 1;
  // Someone who pressed "I'm safe" is still saying that: only who they are comes first.
  const safe = next === '/safe';

  return (
    <ResidentPage
      title={t(safe ? 'home.imSafe' : 'setup.title')}
      intro={t(safe ? 'setup.introSafe' : 'setup.intro')}
      paint="safe"
      form
      band={
        <ol className="flex flex-col gap-3 max-lg:hidden">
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
        <div className="flex flex-col gap-4 lg:gap-6">
          <h3 className="flex items-center gap-2.5 text-heading">
            <ShieldCheck aria-hidden="true" className="size-6 shrink-0 text-safe" />
            {t('privacy.shortTitle')}
          </h3>
          {/* One short paragraph on a phone, a line each on a laptop. */}
          <ul className="text-base leading-snug lg:flex lg:flex-col lg:gap-4 lg:text-lg">
            {SHORT.map(({ key, icon: Icon }) => (
              <li key={key} className="max-lg:inline lg:flex lg:items-start lg:gap-3">
                <Icon
                  aria-hidden="true"
                  className="mt-0.5 size-6 shrink-0 text-ink-2 max-lg:hidden"
                />
                {t(key)}{' '}
              </li>
            ))}
          </ul>
          <details className="group rounded-md">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 self-start text-base font-semibold text-safe underline decoration-safe/40 underline-offset-4 [&::-webkit-details-marker]:hidden">
              {t('privacy.readFull')}
              <ChevronDown
                aria-hidden="true"
                className="size-5 transition-transform duration-150 group-open:rotate-180"
              />
            </summary>
            <div className="pt-3">
              <PrivacyNotice />
            </div>
          </details>
          <div className="flex flex-col gap-3">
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
              onClick={async () => {
                const agreedAt = new Date().toISOString();
                const newest = db.helpRequests.orderBy('createdAt').last();
                setAsked(await newest.catch(() => undefined));
                setConsentAt(agreedAt);
                // The notice may be open and long: the next step starts at the top of the screen.
                window.scrollTo(0, 0);
              }}
              className={`${BUTTON_MAIN} min-h-14 text-xl lg:min-h-16`}
            >
              {t('privacy.continue')}
            </button>
          </div>
        </div>
      ) : (
        <ProfileForm
          barangays={barangays}
          initial={{
            displayName: asked?.reporterName ?? '',
            barangayId: asked?.barangayId,
            phone: asked?.reporterPhone,
          }}
          submitLabel={t('privacy.continue')}
          withHousehold={false}
          onSubmit={async (values) => {
            await saveProfile(values, consentAt);
            void navigate(next, { replace: true });
          }}
        />
      )}
    </ResidentPage>
  );
}
