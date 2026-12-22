import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileText, Trash2, UserRoundPen } from 'lucide-react';
import { BUTTON_INK, BUTTON_OUTLINE, FieldError, LINK_SEA } from '../components/Field';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { ProfileForm } from '../components/ProfileForm';
import { DeliveryStatus } from '../components/DeliveryStatus';
import { useProfile } from '../hooks/useProfile';
import { useReference } from '../hooks/useReference';
import { useConnectivity } from '../hooks/useConnectivity';
import { HOME_PATH } from '../lib/showcase';
import { eraseMyData, profileDelivery, saveProfile, UnsentHelpError } from '../lib/resident';

const SAVED_LABELS = {
  queued: 'profile.savedPending',
  sent: 'profile.savedSent',
  rejected: 'safe.rejected',
} as const;

/** View and change the profile and household; remove everything (Data Privacy Act). */
export function MyInfo() {
  const { t } = useTranslation();
  const { loaded, profile, hasDevice, noStorage } = useProfile();
  const { barangays } = useReference();
  const online = useConnectivity();
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removeError, setRemoveError] = useState<'failed' | 'unsent' | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removed, setRemoved] = useState(false);
  const delivery = useLiveQuery(profileDelivery) ?? 'queued';

  if (!loaded) return null;
  if (noStorage) {
    return (
      <ResidentPage title={t('nav.myInfo')}>
        <StorageProblem />
      </ResidentPage>
    );
  }
  const nothingHere = !profile && !hasDevice;
  // After removal, go home and say so (not to the registration screen). Something may be left: a
  // request for help made meanwhile.
  if (removed && (nothingHere || !removing)) {
    return <Navigate to={HOME_PATH} replace state={{ removed: true }} />;
  }
  if (nothingHere) return <Navigate to="/setup?next=/me" replace />;

  async function remove() {
    setRemoving(true);
    setRemoveError(null);
    try {
      setRemoved(true);
      await eraseMyData();
    } catch (error) {
      setRemoved(false);
      setRemoveError(error instanceof UnsentHelpError ? 'unsent' : 'failed');
    } finally {
      setRemoving(false);
    }
  }

  // Asked for help without registering: nothing to edit here, but that can be removed too.
  return (
    <ResidentPage
      title={t('nav.myInfo')}
      intro={t(profile ? 'profile.intro' : 'profile.introHelpOnly')}
      form
    >
      <div className="flex flex-col gap-8">
        {saved && (
          <div className="rounded-md border border-sea/40 bg-sea-wash px-4 py-3">
            <DeliveryStatus state={delivery} label={t(SAVED_LABELS[delivery])} />
          </div>
        )}

        {profile ? (
          <ProfileForm
            key={profile.id}
            barangays={barangays}
            initial={profile}
            submitLabel={t('profile.save')}
            onSubmit={async (values) => {
              await saveProfile(values);
              setSaved(true);
              window.scrollTo({ top: 0 });
            }}
          />
        ) : (
          <Link to="/setup?next=/me" className={LINK_SEA}>
            <UserRoundPen aria-hidden="true" className="size-5" />
            {t('setup.title')}
          </Link>
        )}

        <Link to="/privacy" className={LINK_SEA}>
          <FileText aria-hidden="true" className="size-5" />
          {t('privacy.read')}
        </Link>

        <section
          aria-labelledby="remove-heading"
          className="flex flex-col gap-3 border-t border-rule pt-6"
        >
          <h3 id="remove-heading" className="font-display text-2xl leading-none uppercase">
            {t('profile.removeHeading')}
          </h3>
          <p className="text-base text-chart-2">{t('profile.removeHint')}</p>
          {!online ? (
            <FieldError>{t('profile.removeOffline')}</FieldError>
          ) : !confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={`${BUTTON_OUTLINE} self-start`}
            >
              <Trash2 aria-hidden="true" className="size-5" />
              {t('profile.removeHeading')}
            </button>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={remove}
                disabled={removing}
                className={`${BUTTON_INK} flex-1`}
              >
                {t('profile.removeConfirm')}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className={`${BUTTON_OUTLINE} flex-1`}
              >
                {t('profile.cancel')}
              </button>
            </div>
          )}
          {removeError && (
            <div role="alert">
              <FieldError>
                {t(removeError === 'unsent' ? 'profile.removeUnsent' : 'profile.removeFailed')}
              </FieldError>
            </div>
          )}
        </section>
      </div>
    </ResidentPage>
  );
}
