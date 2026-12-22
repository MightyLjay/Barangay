import { useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  LoaderCircle,
  LocateFixed,
  MapPin,
  MessageSquareText,
  Send,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  buildHelpSms,
  distanceKm,
  normalizePhMobile,
  type HelpRequestType,
} from '@barangay/shared';
import { Alert } from '../components/Alert';
import { BUTTON_OUTLINE, FieldError, useFieldStyles } from '../components/Field';
import { HelpTypePicker, PeopleStepper } from '../components/HelpFields';
import { PhotoPicker } from '../components/Photo';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useOpenHelpRequests } from '../hooks/useHelpRequests';
import { useProfile } from '../hooks/useProfile';
import { useReference } from '../hooks/useReference';
import { createHelpRequest, type HelpForm } from '../lib/help';
import { getPosition, type Position } from '../lib/location';
import type { PreparedPhoto } from '../lib/photos';

type LocationState =
  | { kind: 'none' }
  | { kind: 'locating' }
  | { kind: 'found'; position: Position }
  | { kind: 'failed' };

type Errors = Partial<Record<'type' | 'barangayId' | 'phone', string>>;

/**
 * Request Help. Designed for someone frightened, on a cheap phone, maybe in the dark:
 * - Only two things are required: what you need, and your barangay. Everything else helps but
 *   never blocks sending.
 * - No registration and no signal needed: it is saved on the phone and sent automatically.
 * - Location is asked for only when the person taps the button.
 */
export function RequestHelp() {
  const { t, i18n } = useTranslation();
  const ids = useId();
  const navigate = useNavigate();
  const styles = useFieldStyles();
  const { loaded, profile, noStorage } = useProfile();
  const { meta, barangays } = useReference();
  const open = useOpenHelpRequests();

  const [type, setType] = useState<HelpRequestType | null>(null);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [barangayId, setBarangayId] = useState<number | '' | null>(null);
  const [landmark, setLandmark] = useState('');
  const [location, setLocation] = useState<LocationState>({ kind: 'none' });
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  // `busy` shows on screen only after a redraw; on a slow phone a second tap can come before it.
  const sending = useRef(false);

  if (!loaded) return null;
  if (noStorage) {
    return (
      <ResidentPage title={t('home.requestHelp')}>
        <StorageProblem />
      </ResidentPage>
    );
  }

  // Prefilled from the profile when there is one; the person can still change anything.
  const people = peopleCount ?? 1 + (profile?.household.length ?? 0);
  const activeBarangays = barangays.filter((b) => !b.archived);
  // Not in the list any more (archived by the LGU): it has to be chosen again. With no list on the
  // phone at all, the profile's is good enough: that must never block a request.
  const listed = activeBarangays.some((b) => b.id === profile?.barangayId);
  const ownBarangayId = listed || barangays.length === 0 ? profile?.barangayId : undefined;
  const brgy = barangayId ?? ownBarangayId ?? '';
  const reporterName = name ?? profile?.displayName ?? '';
  const reporterPhone = phone ?? profile?.phone ?? '';
  const sameType = type ? open.find((r) => r.type === type) : undefined;

  async function locate() {
    setLocation({ kind: 'locating' });
    try {
      const position = await getPosition();
      setLocation({ kind: 'found', position });
      // No barangay chosen yet: suggest the nearest one. The person can still change it. Asked
      // again here, not when the button was pressed: they may have chosen one while it searched.
      const nearest = activeBarangays
        .filter((b) => b.centerLat !== null && b.centerLng !== null)
        .map((b) => ({
          id: b.id,
          km: distanceKm(position, { lat: b.centerLat!, lng: b.centerLng! }),
        }))
        .sort((a, b) => a.km - b.km)[0];
      if (nearest) setBarangayId((chosen) => (chosen ?? ownBarangayId) || nearest.id);
    } catch {
      setLocation({ kind: 'failed' });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    const next: Errors = {};
    if (!type) next.type = t('help.typeRequired');
    if (brgy === '') next.barangayId = t('help.barangayRequired');
    const normalizedPhone = reporterPhone.trim() ? normalizePhMobile(reporterPhone) : null;
    if (reporterPhone.trim() && !normalizedPhone) next.phone = t('profile.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length > 0 || !type || brgy === '') {
      // Move to the first problem once the messages are on screen.
      requestAnimationFrame(() => {
        const target = next.type ? 'input[name="type"]' : '[aria-invalid="true"]';
        document.querySelector<HTMLElement>(target)?.focus();
      });
      return;
    }

    sending.current = true;
    setBusy(true);
    setNotSaved(false);
    const found = location.kind === 'found' ? location.position : null;
    const form: HelpForm = {
      type,
      peopleCount: people,
      barangayId: brgy,
      landmark: landmark.trim() || null,
      lat: found?.lat ?? null,
      lng: found?.lng ?? null,
      accuracyM: found?.accuracyM ?? null,
      notes: notes.trim() || null,
      reporterName: reporterName.trim() || null,
      reporterPhone: normalizedPhone,
    };
    try {
      let photoLost = false;
      const id = await createHelpRequest(form, photo ?? undefined).catch((error: unknown) => {
        if (!photo) throw error;
        // Perhaps only the photo doesn't fit any more: the request matters more.
        photoLost = true;
        return createHelpRequest(form);
      });
      // The button stays off: this screen is about to go.
      navigate(`/help/${id}`, { replace: true, state: { photoLost } });
    } catch (error) {
      console.error('Request for help not saved', error);
      setNotSaved(true);
      sending.current = false;
      setBusy(false);
    }
  }

  const smsNumber = meta?.org.smsNumber;
  const smsBody =
    type &&
    buildHelpSms({
      language: i18n.language,
      type,
      peopleCount: people,
      barangayName: barangays.find((b) => b.id === brgy)?.name ?? '',
      landmark,
    });

  // Each part of the form opens with a hairline, as the bulletin separates its sections.
  const part = 'flex flex-col gap-4 border-t border-rule pt-6';

  return (
    <ResidentPage title={t('home.requestHelp')} intro={t('help.intro')}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,48rem)_minmax(0,19rem)] lg:justify-between lg:gap-12">
        <div className="flex flex-col gap-6">
          {open.length > 0 && (
            <Alert
              tone="warning"
              icon={TriangleAlert}
              actions={
                <Link to={`/help/${open[0]!.id}`} className={`${BUTTON_OUTLINE} min-h-11 px-3`}>
                  {t('help.view')}
                </Link>
              }
            >
              {t('help.alreadyOpen', { count: open.length })}
            </Alert>
          )}

          <form onSubmit={submit} noValidate className="flex flex-col gap-6">
            <HelpTypePicker value={type} onChange={setType} error={errors.type}>
              {sameType && (
                <p className="flex items-start gap-1.5 text-base font-semibold">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  {t('help.sameTypeOpen', { type: t(`help.type.${sameType.type}`) })}
                </p>
              )}
            </HelpTypePicker>

            <div className={part}>
              <PeopleStepper value={people} onChange={setPeopleCount} />
            </div>

            <fieldset className={part}>
              <legend className={`${styles.legend} float-left w-full`}>
                {t('help.whereHeading')}
              </legend>

              <div className="flex flex-col gap-2">
                {location.kind === 'found' ? (
                  <div className="flex items-center gap-3 rounded-md border border-sea/40 bg-sea-wash px-3 py-2">
                    <MapPin aria-hidden="true" className="size-6 shrink-0 text-sea" />
                    <p className="min-w-0 flex-1 text-base font-semibold">
                      {t('help.locationAdded', { meters: location.position.accuracyM })}
                    </p>
                    <button
                      type="button"
                      onClick={() => setLocation({ kind: 'none' })}
                      aria-label={t('help.locationRemove')}
                      className="flex size-11 shrink-0 items-center justify-center rounded-md text-chart-2 hover:bg-white"
                    >
                      <X aria-hidden="true" className="size-5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={locate}
                    disabled={location.kind === 'locating'}
                    className={`${BUTTON_OUTLINE} min-h-14`}
                  >
                    {location.kind === 'locating' ? (
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-6 motion-safe:animate-spin"
                      />
                    ) : (
                      <LocateFixed aria-hidden="true" className="size-6" />
                    )}
                    {location.kind === 'locating' ? t('help.locating') : t('help.locationAdd')}
                  </button>
                )}
                <p className={styles.hint} role="status">
                  {location.kind === 'failed' ? t('help.locationFailed') : t('help.locationHint')}
                </p>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor={`${ids}-brgy`} className={styles.label}>
                  {t('profile.barangay')}
                </label>
                <select
                  id={`${ids}-brgy`}
                  value={brgy}
                  onChange={(e) => setBarangayId(e.target.value ? Number(e.target.value) : '')}
                  aria-invalid={Boolean(errors.barangayId)}
                  className={styles.input}
                >
                  <option value="">{t('profile.chooseBarangay')}</option>
                  {activeBarangays.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {errors.barangayId && <FieldError>{errors.barangayId}</FieldError>}
                {activeBarangays.length === 0 && (
                  <FieldError>{t('profile.noBarangays')}</FieldError>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor={`${ids}-landmark`} className={styles.label}>
                  {t('help.landmark')}
                </label>
                <p id={`${ids}-landmark-hint`} className={styles.hint}>
                  {t('help.landmarkHint')}
                </p>
                <input
                  id={`${ids}-landmark`}
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  maxLength={200}
                  aria-describedby={`${ids}-landmark-hint`}
                  className={styles.input}
                />
              </div>
            </fieldset>

            <fieldset className={part}>
              <legend className={`${styles.legend} float-left w-full`}>
                {t('help.contactHeading')}
              </legend>
              <p className={`${styles.hint} -mt-2`}>{t('help.contactHint')}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor={`${ids}-name`} className={styles.label}>
                    {t('help.name')}
                  </label>
                  <input
                    id={`${ids}-name`}
                    value={reporterName}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    maxLength={80}
                    className={styles.input}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={`${ids}-phone`} className={styles.label}>
                    {t('help.phone')}
                  </label>
                  <input
                    id={`${ids}-phone`}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={reporterPhone}
                    onChange={(e) => setPhone(e.target.value)}
                    aria-invalid={Boolean(errors.phone)}
                    className={styles.input}
                  />
                  {errors.phone && <FieldError>{errors.phone}</FieldError>}
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${ids}-notes`} className={styles.label}>
                  {t('help.notes')}
                </label>
                <p id={`${ids}-notes-hint`} className={styles.hint}>
                  {t('help.notesHint')}
                </p>
                <textarea
                  id={`${ids}-notes`}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={300}
                  rows={3}
                  aria-describedby={`${ids}-notes-hint`}
                  className={`${styles.input} py-2`}
                />
              </div>
            </fieldset>

            <fieldset className={part}>
              <legend className={`${styles.legend} float-left w-full`}>
                {t('help.photoHeading')}
              </legend>
              <p className={`${styles.hint} -mt-2`}>{t('help.photoHint')}</p>
              <PhotoPicker value={photo} onChange={setPhoto} onBusyChange={setPhotoBusy} />
            </fieldset>

            <div className="flex flex-col gap-4 border-t-2 border-chart pt-6">
              <p className={styles.hint}>
                {t('help.privacy', { org: meta?.org.name ?? t('privacy.yourLgu') })}{' '}
                <Link to="/privacy" className="font-semibold text-sea underline underline-offset-4">
                  {t('help.privacyLink')}
                </Link>
              </p>

              {notSaved && (
                <StorageProblem
                  more={
                    smsNumber &&
                    smsBody && (
                      <a
                        href={`sms:${smsNumber}?body=${encodeURIComponent(smsBody)}`}
                        className={BUTTON_OUTLINE}
                      >
                        <MessageSquareText aria-hidden="true" className="size-5" />
                        {t('help.bySms')}
                      </a>
                    )
                  }
                >
                  {t('help.notSaved')}
                </StorageProblem>
              )}

              <button
                type="submit"
                disabled={busy || photoBusy}
                className="flex min-h-16 items-center justify-center gap-3 rounded-md bg-help px-4 font-display text-2xl leading-none text-white uppercase transition-colors duration-150 ease-out hover:bg-help-dark disabled:opacity-60 lg:min-h-18 lg:text-[1.75rem]"
              >
                <Send aria-hidden="true" className="size-7" />
                {t('help.send')}
              </button>
            </div>
          </form>
        </div>
        <WhatHappens smsNumber={meta?.org.smsNumber ?? null} />
      </div>
    </ResidentPage>
  );
}

/**
 * Beside the form on laptops (after it on phones): the path a request takes, the same five
 * points as its status track, and the text-message route for a phone with no data.
 */
function WhatHappens({ smsNumber }: { smsNumber: string | null }) {
  const { t } = useTranslation();
  const steps = ['saved', 'sent', 'acknowledged', 'en_route', 'resolved'] as const;
  return (
    <aside
      aria-labelledby="what-happens"
      className="flex flex-col gap-3 lg:sticky lg:top-6 lg:self-start"
    >
      <h3 id="what-happens" className="font-display text-2xl leading-none uppercase">
        {t('help.nextHeading')}
      </h3>
      <ol className="border-t-2 border-chart">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-3 border-b border-rule py-3">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full font-display text-base text-white tabular-nums ${
                i === 0 ? 'bg-signal-amber text-chart' : 'bg-chart'
              }`}
            >
              {i + 1}
            </span>
            <span className="flex flex-col">
              <span className="font-semibold">{t(`help.trackShort.${step}`)}</span>
              <span className="text-sm text-chart-2">{t(`help.next.${step}`)}</span>
            </span>
          </li>
        ))}
      </ol>
      {smsNumber && (
        <p className="rounded-md border border-sea/40 bg-sea-wash p-3 text-base">
          {t('help.nextSms', { number: smsNumber })}
        </p>
      )}
    </aside>
  );
}
