import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CircleAlert,
  CircleCheck,
  Clock,
  MessageSquareText,
  Phone,
  RefreshCw,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { buildHelpSms, canTransition } from '@barangay/shared';
import { Alert } from '../components/Alert';
import { LABEL } from '../components/bulletin';
import { BUTTON_INK, BUTTON_OUTLINE, FieldError, LINK_SEA } from '../components/Field';
import { RequestTrack, type TrackState, type TrackStep } from '../components/RequestTrack';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useConnectivity } from '../hooks/useConnectivity';
import { useHelpRequest } from '../hooks/useHelpRequests';
import { useNow, useReference } from '../hooks/useReference';
import { usePhotoUrl } from '../components/Photo';
import { db, type LocalHelpRequest, type LocalPhoto } from '../lib/db';
import { cancelHelpRequest, isActive, pullUpdates } from '../lib/help';
import { formatRelativeTime, intlLocale } from '../lib/format';

const POLL_MS = 30_000;
/**
 * Offer "send by SMS" if the request is still on the phone after this long, even with signal (or at
 * once when the server refused it).
 */
const SMS_FALLBACK_AFTER_MS = 60_000;

/**
 * What happened to a request for help: its progress as a dated track in the sea band (as Home
 * shows the LGU's alerts), then what to do while waiting and what was sent. Honest about
 * delivery: "saved on this phone" is never shown as "sent". While it is open and the screen is
 * visible, it checks for news every 30 seconds (a few hundred bytes each time).
 */
export function HelpStatus() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const { loaded, request, noStorage } = useHelpRequest(id);
  const photoLost = (useLocation().state as { photoLost?: boolean } | null)?.photoLost;
  const { meta, barangays } = useReference();
  const online = useConnectivity();
  const now = useNow(15_000);
  const [confirming, setConfirming] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  const [checking, setChecking] = useState(false);

  const shouldPoll = Boolean(request && request.delivery === 'sent' && isActive(request));
  useEffect(() => {
    if (!shouldPoll || !online) return;
    const poll = () => {
      if (document.visibilityState === 'visible') void pullUpdates();
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => window.clearInterval(timer);
  }, [shouldPoll, online]);

  if (!loaded) return null;
  if (!request) {
    return (
      <ResidentPage title={t('help.statusTitle')}>
        {noStorage ? <StorageProblem /> : <p className="text-base">{t('help.notFound')}</p>}
      </ResidentPage>
    );
  }

  const time = (ms: number | string) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), { timeStyle: 'short' }).format(new Date(ms));
  const barangayName = barangays.find((b) => b.id === request.barangayId)?.name ?? '';
  const steps = buildSteps(request, t, time);
  const headline = headlineFor(request);
  const canCancel =
    isActive(request) &&
    !request.cancelRequested &&
    canTransition(request.status, 'cancelled', 'resident');
  const smsNumber = meta?.org.smsNumber;
  const stuck =
    request.delivery === 'rejected' ||
    (request.delivery === 'queued' &&
      !request.cancelRequested &&
      (!online || now - request.createdAt > SMS_FALLBACK_AFTER_MS));
  const showSms = Boolean(smsNumber) && stuck;
  // The demo has no number to text (any number could be a real person's), so it shows the text.
  const showSmsPreview = !smsNumber && Boolean(meta?.demo) && stuck;
  const smsBody = buildHelpSms({
    language: i18n.language,
    type: request.type,
    peopleCount: request.peopleCount,
    barangayName,
    landmark: request.landmark,
  });

  async function cancel(requestId: string) {
    setConfirming(false);
    try {
      await cancelHelpRequest(requestId);
    } catch (error) {
      console.error('Cancellation not saved', error);
      setNotSaved(true);
    }
  }

  async function checkNow() {
    setChecking(true);
    try {
      await pullUpdates();
    } finally {
      setChecking(false);
    }
  }

  const details: [string, string][] = [
    [t('help.detailWhere'), [barangayName, request.landmark].filter(Boolean).join(' — ') || '—'],
    [
      t('help.detailGps'),
      request.lat !== null
        ? t('help.gpsShared', { meters: request.accuracyM ?? '?' })
        : t('help.gpsNone'),
    ],
    [
      t('help.detailContact'),
      [request.reporterName, request.reporterPhone].filter(Boolean).join(' · ') || '—',
    ],
    ...(request.notes ? [[t('help.notes'), request.notes] as [string, string]] : []),
    [
      t('help.detailCreated'),
      `${time(request.createdAt)} (${formatRelativeTime(request.createdAt, i18n.language)})`,
    ],
  ];

  return (
    <ResidentPage
      title={t('help.statusTitle')}
      stamp={
        <p className="flex flex-wrap gap-x-2">
          <span className="font-semibold text-white">
            {t(`help.type.${request.type}`)} ·{' '}
            {t('help.peopleCount', { count: request.peopleCount })}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {request.refCode ? t('help.ref', { ref: request.refCode }) : t('help.noRefYet')}
          </span>
        </p>
      }
      band={
        <div className="mt-1 flex flex-col gap-5 lg:mt-2 lg:gap-7" aria-live="polite">
          <p className="flex items-start gap-2.5 text-lg leading-snug font-bold lg:text-2xl">
            <headline.icon
              aria-hidden="true"
              className="mt-0.5 size-6 shrink-0 lg:mt-1 lg:size-7"
            />
            {t(headline.key)}
          </p>
          <div className="max-w-3xl">
            <RequestTrack steps={steps} />
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
        <div className="flex flex-col gap-6">
          {(request.delivery !== 'sent' || request.lostAt || shouldPoll || showSms) && (
            <section className="flex flex-col gap-3">
              {request.cancelRequested ? (
                <p className="text-base">{t('help.cancellingExplain')}</p>
              ) : (
                request.delivery === 'queued' && (
                  <p className="text-base">{t('help.queuedExplain')}</p>
                )
              )}
              {request.delivery === 'rejected' && (
                <p className="text-base">{t('help.rejectedExplain')}</p>
              )}
              {request.lostAt && <p className="text-base">{t('help.lostExplain')}</p>}
              <div className="flex flex-col gap-2 sm:flex-row">
                {showSms && (
                  <a
                    href={`sms:${smsNumber}?body=${encodeURIComponent(smsBody)}`}
                    className={`${BUTTON_INK} flex-1`}
                  >
                    <MessageSquareText aria-hidden="true" className="size-5" />
                    {t('help.bySms')}
                  </a>
                )}
                {shouldPoll && (
                  <button
                    type="button"
                    onClick={checkNow}
                    disabled={checking || !online}
                    className={`${BUTTON_OUTLINE} flex-1`}
                  >
                    <RefreshCw
                      aria-hidden="true"
                      className={`size-5 ${checking ? 'motion-safe:animate-spin' : ''}`}
                    />
                    {t('help.checkNow')}
                  </button>
                )}
              </div>
              {showSms && <p className="text-sm text-chart-2">{t('help.bySmsHint')}</p>}
              {showSmsPreview && <SmsPreview body={smsBody} />}
            </section>
          )}

          {photoLost && (
            <Alert tone="warning" icon={CircleAlert}>
              {t('help.photoState.rejected')}
            </Alert>
          )}

          {/* The refusal itself doesn't say why; the status that comes after it does. */}
          {request.cancelRefused && isActive(request) && (
            <Alert tone="warning" icon={CircleAlert}>
              {t(request.status === 'en_route' ? 'help.cancelRefused' : 'help.cancelFailed')}
            </Alert>
          )}

          {isActive(request) && (
            <section aria-labelledby="wait-heading" className="flex flex-col gap-3">
              <h3 id="wait-heading" className="font-display text-2xl leading-none uppercase">
                {t('help.waitHeading')}
              </h3>
              <ol className="border-t-2 border-chart">
                {(['wait1', 'wait2', 'wait3', 'wait4'] as const).map((key, i) => (
                  <li key={key} className="flex gap-3 border-b border-rule py-3 text-base">
                    <span className="font-display text-lg leading-snug text-chart-2 tabular-nums">
                      {i + 1}
                    </span>
                    {t(`help.${key}`)}
                  </li>
                ))}
              </ol>
              <Link to="/hotlines" className={LINK_SEA}>
                <Phone aria-hidden="true" className="size-5" />
                {t('help.callBarangay')}
              </Link>
            </section>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="sent-heading" className="flex flex-col gap-3">
            <h3 id="sent-heading" className="font-display text-2xl leading-none uppercase">
              {t('help.detailsHeading')}
            </h3>
            <dl className="border-t-2 border-chart">
              {details.map(([term, value]) => (
                <div
                  key={term}
                  className="grid grid-cols-[minmax(0,1fr)] gap-1 border-b border-rule py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4"
                >
                  <dt className={`${LABEL} pt-0.5 text-chart-2`}>{term}</dt>
                  <dd className="text-base break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <RequestPhoto helpRequestId={request.id} />

          {canCancel && (
            <section className="flex flex-col gap-3">
              {notSaved && (
                <div role="alert">
                  <FieldError>{t('common.notSaved')}</FieldError>
                </div>
              )}
              {confirming ? (
                <>
                  <p className="text-base font-semibold">{t('help.cancelConfirmText')}</p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => cancel(request.id)}
                      className={`${BUTTON_INK} flex-1`}
                    >
                      {t('help.cancelYes')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(false)}
                      className={`${BUTTON_OUTLINE} flex-1`}
                    >
                      {t('help.cancelNo')}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(true);
                    setNotSaved(false);
                  }}
                  className={`${BUTTON_OUTLINE} self-start border-rule`}
                >
                  <XCircle aria-hidden="true" className="size-5" />
                  {t('help.cancel')}
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </ResidentPage>
  );
}

/** Demo only: the text "Send by SMS instead" would write, for a phone with no data at all. */
function SmsPreview({ body }: { body: string }) {
  const { t } = useTranslation();
  return (
    <figure className="flex flex-col gap-3 rounded-md border border-rule bg-white p-4">
      <figcaption className="flex items-start gap-2.5 text-base font-semibold">
        <MessageSquareText aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        {t('help.smsPreviewTitle')}
      </figcaption>
      <p className="max-w-full self-end rounded-lg rounded-br-none bg-sea px-3.5 py-2.5 text-base break-words text-white">
        {body}
      </p>
      <p className="text-sm text-chart-2">{t('help.smsPreviewNote')}</p>
    </figure>
  );
}

const PHOTO_STATE_ICONS: Record<LocalPhoto['state'], LucideIcon> = {
  pending: Clock,
  sent: CircleCheck,
  rejected: CircleAlert,
};

/** The photo kept on this phone with the request, and whether it has gone yet. */
function RequestPhoto({ helpRequestId }: { helpRequestId: string }) {
  const { t } = useTranslation();
  const photo = useLiveQuery(() => db.photos.get(helpRequestId), [helpRequestId]);
  const url = usePhotoUrl(photo?.bytes);
  if (!photo || !url) return null;
  const Icon = PHOTO_STATE_ICONS[photo.state];
  return (
    <section aria-labelledby="photo-heading" className="flex flex-col gap-3">
      <h3 id="photo-heading" className="font-display text-2xl leading-none uppercase">
        {t('help.photoHeading')}
      </h3>
      <figure className="flex flex-col gap-2 border-t-2 border-chart pt-3">
        <img
          src={url}
          width={photo.width}
          height={photo.height}
          alt={t('help.photoAlt')}
          className="max-h-72 w-auto max-w-full self-start rounded-md border border-rule bg-paper object-contain"
        />
        <figcaption className="flex items-start gap-2 text-base" aria-live="polite">
          <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-chart-2" />
          {t(`help.photoState.${photo.state}`)}
        </figcaption>
      </figure>
    </section>
  );
}

type Translate = TFunction<'translation'>;

function headlineFor(request: LocalHelpRequest): {
  key:
    | 'help.state.queued'
    | 'help.state.rejected'
    | 'help.state.lost'
    | 'help.state.cancelling'
    | `help.status.${LocalHelpRequest['status']}`;
  icon: LucideIcon;
} {
  if (request.delivery === 'rejected') return { key: 'help.state.rejected', icon: CircleAlert };
  if (request.lostAt) return { key: 'help.state.lost', icon: CircleAlert };
  if (request.cancelRequested) return { key: 'help.state.cancelling', icon: Clock };
  if (request.delivery === 'queued') return { key: 'help.state.queued', icon: Clock };
  return { key: `help.status.${request.status}`, icon: CircleCheck };
}

/** The track's points: saved, sent, then the responders' steps (or "cancelled"). */
function buildSteps(
  request: LocalHelpRequest,
  t: Translate,
  time: (ms: number | string) => string,
): TrackStep[] {
  const sent = request.delivery === 'sent';
  const rank = { new: 0, acknowledged: 1, en_route: 2, resolved: 3, cancelled: -1 }[request.status];
  const state = (reached: boolean, next: boolean): TrackState =>
    reached ? 'done' : next && !request.lostAt ? 'current' : 'todo';

  const steps: TrackStep[] = [
    {
      key: 'saved',
      label: t('help.trackShort.saved'),
      state: 'done',
      time: time(request.createdAt),
    },
    {
      key: 'sent',
      label: t('help.trackShort.sent'),
      state: state(sent, request.delivery === 'queued'),
      time: request.refCode ? `#${request.refCode}` : undefined,
    },
  ];
  if (request.status === 'cancelled') {
    steps.push({
      key: 'cancelled',
      label: t('help.trackShort.cancelled'),
      state: 'done',
      time: request.resolvedAt ? time(request.resolvedAt) : undefined,
    });
    return steps;
  }
  steps.push(
    {
      key: 'acknowledged',
      label: t('help.trackShort.acknowledged'),
      state: state(sent && rank >= 1, sent && rank === 0),
      time: request.acknowledgedAt ? time(request.acknowledgedAt) : undefined,
    },
    {
      key: 'en_route',
      label: t('help.trackShort.en_route'),
      state: state(sent && rank >= 2, sent && rank === 1),
    },
    {
      key: 'resolved',
      label: t('help.trackShort.resolved'),
      state: state(sent && rank >= 3, sent && rank === 2),
      time: request.resolvedAt ? time(request.resolvedAt) : undefined,
    },
  );
  return steps;
}
