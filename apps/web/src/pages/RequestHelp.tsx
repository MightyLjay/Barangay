import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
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
import { paintProps } from '../components/Court';
import { BUTTON_HELP, BUTTON_OUTLINE, FieldError } from '../components/Field';
import { hintClass, inputClass, labelClass } from '../components/formStyles';
import { PeopleCounter } from '../components/HelpFields';
import { PhotoPicker } from '../components/Photo';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useOpenHelpRequests } from '../hooks/useHelpRequests';
import { useProfile } from '../hooks/useProfile';
import { useReference } from '../hooks/useReference';
import { formatPhone } from '../lib/format';
import { createHelpRequest, type HelpForm } from '../lib/help';
import { getPosition, type Position } from '../lib/location';
import type { PreparedPhoto } from '../lib/photos';
import { HelpScreen } from './help/HelpScreen';
import { NeedList } from './help/NeedList';

type LocationState =
  | { kind: 'none' }
  | { kind: 'locating' }
  | { kind: 'found'; position: Position }
  | { kind: 'failed' };

type Errors = Partial<Record<'barangayId' | 'phone', string>>;

const NEED = 1;
const PEOPLE = 2;
const WHERE = 3;
const CONTACT = 4;

/** After a failed check: to the first field with a message, once the messages are on screen. */
function focusProblem() {
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
  );
}

/**
 * Request Help. Designed for someone frightened, on a cheap phone, maybe in the dark:
 * - One question on the screen at a time: what, how many, where, and how to reach them.
 * - Only two answers are required: what you need, and your barangay. Everything else helps but
 *   never blocks sending.
 * - No registration and no signal needed: it is saved on the phone and sent automatically.
 * - Location is asked for only when the person taps the button.
 *
 * Each question is a step in the browser's history (`?step=`), so the phone's own Back button goes
 * to the question before. The answers live here, in memory.
 */
export function RequestHelp() {
  const { t, i18n } = useTranslation();
  const ids = useId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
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

  // Send stays in view while the answers scroll, so what went wrong may be out of sight.
  const problem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notSaved) problem.current?.scrollIntoView({ block: 'nearest' });
  }, [notSaved]);

  const appName = t('app.name');
  const title = t('home.requestHelp');
  useEffect(() => {
    document.title = `${title} · ${appName}`;
    return () => {
      document.title = appName;
    };
  }, [title, appName]);

  // Before the phone's storage is read: the zone only, so Home's red half has a screen to grow into.
  if (!loaded) return <div {...paintProps('help', 'court-help flex-1')} />;
  if (noStorage) {
    return (
      <ResidentPage title={title} paint="help">
        <StorageProblem />
      </ResidentPage>
    );
  }

  // After a reload the answers are gone, so it starts over whatever the address says.
  // While it is being sent the last question stays up, also when the address moves (rewind, below).
  const asked = busy ? CONTACT : Number(params.get('step') ?? NEED);
  const step = type && asked >= NEED && asked <= CONTACT ? asked : NEED;

  // Prefilled from the profile when there is one; the person can still change anything.
  const people = peopleCount ?? 1 + (profile?.household.length ?? 0);
  const activeBarangays = barangays.filter((b) => !b.archived);
  // Not in the list any more (archived by the LGU): it has to be chosen again. With no list on the
  // phone at all, the profile's is good enough: that must never block a request.
  const listed = activeBarangays.some((b) => b.id === profile?.barangayId);
  const ownBarangayId = listed || barangays.length === 0 ? profile?.barangayId : undefined;
  const brgy = barangayId ?? ownBarangayId ?? '';
  const reporterName = name ?? profile?.displayName ?? '';
  const reporterPhone = phone ?? formatPhone(profile?.phone ?? '');
  const sameType = type ? open.find((r) => r.type === type) : undefined;

  function goTo(next: number) {
    // The second half of a double tap: already there.
    if (new URLSearchParams(window.location.search).get('step') === String(next)) return;
    void navigate(`/help?step=${next}`);
  }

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

  function placed(event: FormEvent) {
    event.preventDefault();
    if (brgy === '') {
      setErrors({ barangayId: t('help.barangayRequired') });
      focusProblem();
      return;
    }
    setErrors({});
    goTo(CONTACT);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current || !type || brgy === '') return;
    const normalizedPhone = reporterPhone.trim() ? normalizePhMobile(reporterPhone) : null;
    if (reporterPhone.trim() && !normalizedPhone) {
      setErrors({ phone: t('profile.phoneInvalid') });
      focusProblem();
      return;
    }
    setErrors({});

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
      // The button stays off: this screen is about to go. Back from the next one must lead to
      // where they came from, not into the questions again.
      await rewind(CONTACT - NEED);
      void navigate(`/help/${id}`, { replace: true, state: { photoLost } });
    } catch (error) {
      console.error('Request for help not saved', error);
      setNotSaved(true);
      sending.current = false;
      setBusy(false);
    }
  }

  const back = step > NEED ? () => void navigate(-1) : undefined;

  if (step === NEED) {
    return (
      <HelpScreen step={NEED} steps={CONTACT} question={t('help.typeHeading')}>
        <div className="flex flex-1 flex-col">
          {open.length > 0 && (
            <Link
              to={`/help/${open[0]!.id}`}
              className="flex min-h-16 items-center gap-3 bg-signal px-5 py-2.5 text-base leading-snug font-medium text-ink -outline-offset-4 focus-visible:shadow-none sm:px-6 lg:px-12"
            >
              <TriangleAlert aria-hidden="true" className="size-6 shrink-0" strokeWidth={2.25} />
              <span className="flex-1">{t('help.alreadyOpen', { count: open.length })}</span>
              <span className="font-semibold underline underline-offset-4">{t('help.view')}</span>
            </Link>
          )}
          <NeedList
            chosen={type}
            onChoose={(need) => {
              setType(need);
              goTo(PEOPLE);
            }}
          />
        </div>
      </HelpScreen>
    );
  }

  if (step === PEOPLE) {
    return (
      <HelpScreen step={PEOPLE} steps={CONTACT} question={t('help.peopleHeading')} onBack={back}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            goTo(WHERE);
          }}
          noValidate
          {...paintProps(
            'help',
            'flex flex-1 flex-col gap-6 px-5 sm:px-6 lg:border-l-[6px] lg:border-white low:border-l-[5px] low:border-white low:py-5 lg:px-14 lg:py-14',
          )}
        >
          {sameType && (
            <Alert tone="warning" icon={TriangleAlert}>
              {t('help.sameTypeOpen', { type: t(`help.type.${sameType.type}`) })}
            </Alert>
          )}
          <PeopleCounter value={people} onChange={setPeopleCount} />
          <InView onPaint>
            <NextButton onPaint />
          </InView>
        </form>
      </HelpScreen>
    );
  }

  if (step === WHERE) {
    return (
      <HelpScreen step={WHERE} steps={CONTACT} question={t('help.whereHeading')} onBack={back}>
        <Answers onSubmit={placed} action={<NextButton />}>
          <div className="flex flex-col gap-2">
            {location.kind === 'found' ? (
              <div className="flex min-h-14 items-center gap-3 rounded-md bg-safe-wash py-1 pr-1 pl-4">
                <MapPin aria-hidden="true" className="size-6 shrink-0 text-safe" />
                <p className="min-w-0 flex-1 text-base leading-snug font-semibold">
                  {t('help.locationAdded', { meters: location.position.accuracyM })}
                </p>
                <button
                  type="button"
                  onClick={() => setLocation({ kind: 'none' })}
                  aria-label={t('help.locationRemove')}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white"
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
                  <LoaderCircle aria-hidden="true" className="size-6 motion-safe:animate-spin" />
                ) : (
                  <LocateFixed aria-hidden="true" className="size-6" />
                )}
                {location.kind === 'locating' ? t('help.locating') : t('help.locationAdd')}
              </button>
            )}
            <p className={hintClass} role="status">
              {location.kind === 'failed' ? t('help.locationFailed') : t('help.locationHint')}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-brgy`} className={labelClass}>
              {t('profile.barangay')}
            </label>
            <select
              id={`${ids}-brgy`}
              value={brgy}
              onChange={(e) => {
                setBarangayId(e.target.value ? Number(e.target.value) : '');
                setErrors({});
              }}
              aria-invalid={Boolean(errors.barangayId)}
              aria-describedby={errors.barangayId ? `${ids}-brgy-error` : undefined}
              className={inputClass}
            >
              <option value="">{t('profile.chooseBarangay')}</option>
              {activeBarangays.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            {errors.barangayId && (
              <FieldError id={`${ids}-brgy-error`}>{errors.barangayId}</FieldError>
            )}
            {activeBarangays.length === 0 && <FieldError>{t('profile.noBarangays')}</FieldError>}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-landmark`} className={labelClass}>
              {t('help.landmark')}
            </label>
            <p id={`${ids}-landmark-hint`} className={hintClass}>
              {t('help.landmarkHint')}
            </p>
            <input
              id={`${ids}-landmark`}
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              maxLength={200}
              aria-describedby={`${ids}-landmark-hint`}
              className={inputClass}
            />
          </div>
        </Answers>
      </HelpScreen>
    );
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

  return (
    <HelpScreen
      step={CONTACT}
      steps={CONTACT}
      question={t('help.lastHeading')}
      hint={t('help.lastHint')}
      onBack={back}
    >
      <Answers
        onSubmit={submit}
        action={
          <button
            type="submit"
            disabled={busy || photoBusy}
            className={`${BUTTON_HELP} min-h-16 w-full text-lg leading-tight max-sm:px-4 sm:text-xl`}
          >
            <Send aria-hidden="true" className="size-6 shrink-0 sm:size-7" />
            {t('help.send')}
          </button>
        }
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-name`} className={labelClass}>
              {t('help.name')}
            </label>
            <input
              id={`${ids}-name`}
              value={reporterName}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={80}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-phone`} className={labelClass}>
              {t('help.phone')}
            </label>
            <input
              id={`${ids}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={reporterPhone}
              onChange={(e) => {
                setPhone(e.target.value);
                setErrors({});
              }}
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={errors.phone ? `${ids}-phone-error` : undefined}
              className={inputClass}
            />
            {errors.phone && <FieldError id={`${ids}-phone-error`}>{errors.phone}</FieldError>}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-notes`} className={labelClass}>
            {t('help.notes')}
          </label>
          <p id={`${ids}-notes-hint`} className={hintClass}>
            {t('help.notesHint')}
          </p>
          <textarea
            id={`${ids}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            rows={2}
            aria-describedby={`${ids}-notes-hint`}
            className={`${inputClass} py-2.5`}
          />
        </div>
        <div role="group" aria-labelledby={`${ids}-photo`} className="flex flex-col gap-1.5">
          <p id={`${ids}-photo`} className={labelClass}>
            {t('help.photoHeading')}
          </p>
          <p className={`${hintClass} mb-1.5`}>{t('help.photoHint')}</p>
          <PhotoPicker value={photo} onChange={setPhoto} onBusyChange={setPhotoBusy} />
        </div>

        <p className={hintClass}>
          {t('help.worksOffline')}{' '}
          {t('help.privacy', { org: meta?.org.name ?? t('privacy.yourLgu') })}{' '}
          <Link
            to="/privacy"
            className="font-semibold text-safe underline decoration-safe/40 underline-offset-4"
          >
            {t('help.privacyLink')}
          </Link>
        </p>

        {notSaved && (
          <div ref={problem} className={CLEAR_OF_ACTION}>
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
          </div>
        )}
      </Answers>
    </HelpScreen>
  );
}

/** Scrolled to, something stops above the button that stays in view, not only above the 911 bar. */
const CLEAR_OF_ACTION = 'scroll-mb-18 lg:scroll-mb-40';

/** The questions with fields: on white, where typing is easiest to read. */
function Answers({
  onSubmit,
  action,
  children,
}: {
  onSubmit: (event: FormEvent) => void;
  /** The button that goes on. */
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-1 flex-col bg-white px-5 pt-6 text-ink sm:px-6 lg:justify-center lg:px-14 lg:pt-12 lg:pb-8"
    >
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 lg:mx-0 lg:max-w-2xl lg:flex-none">
        <div
          // Browsers count a field under the button as in view, so typing could start unseen.
          onFocus={(event) => {
            if (event.target.matches('input, textarea')) {
              event.target.scrollIntoView({ block: 'nearest' });
            }
          }}
          className="flex flex-col gap-6 [&_:is(input,select,textarea,button,a)]:scroll-mt-8 [&_:is(input,select,textarea,button,a)]:scroll-mb-18 lg:[&_:is(input,select,textarea,button,a)]:scroll-mb-40 max-lg:[&_[aria-invalid=true]]:scroll-mb-36"
        >
          {children}
        </div>
        <InView>{action}</InView>
      </div>
    </form>
  );
}

/**
 * The button that goes on is always in view: just above the 911 bar on phones (that bar's height,
 * see Layout, less a hair so nothing shows between them), at the bottom of the screen on laptops.
 * The answers scroll away under it. Not on a very low screen (a phone on its side), where the two
 * would leave no room for the answers.
 *
 * A pinned (sticky) element can't leave the box it is in, and strips above can push that box down
 * to the 911 bar. So it takes its place 7.5rem too high, over an empty 6rem and the forms' gap of
 * 1.5rem: that is how far it can rise above the first answer when it has to.
 */
function InView({ onPaint, children }: { onPaint?: boolean; children: ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className="mt-auto h-24 shrink-0 lg:mt-0" />
      <div
        className={`relative z-10 -mx-5 -mt-30 px-5 pt-1 pb-4 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-5 before:bg-linear-to-t before:to-transparent sm:-mx-6 sm:px-6 lg:-mx-1 lg:px-1 [@media(min-height:440px)]:sticky [@media(min-height:440px)]:max-lg:bottom-17 [@media(min-height:440px)]:lg:bottom-0 ${
          onPaint ? 'bg-help before:from-help' : 'bg-white before:from-white'
        }`}
      >
        {children}
      </div>
    </>
  );
}

function NextButton({ onPaint }: { onPaint?: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      type="submit"
      className={`flex min-h-16 w-full items-center justify-center gap-3 rounded-full px-6 text-xl font-semibold transition-colors duration-150 ${
        onPaint
          ? 'bg-white text-help hover:bg-signal hover:text-ink'
          : 'bg-help text-white hover:bg-help-dark active:bg-help-dark'
      }`}
    >
      {t('help.next')}
      <ArrowRight aria-hidden="true" className="size-7" strokeWidth={2.5} />
    </button>
  );
}

/** Takes `count` steps back in the browser's history, and waits until the browser has. */
function rewind(count: number): Promise<void> {
  if (count === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 500);
    window.addEventListener(
      'popstate',
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    window.history.go(-count);
  });
}
