import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Camera,
  CircleCheck,
  Clock,
  Eye,
  Info,
  Navigation,
  Phone,
  TriangleAlert,
  Truck,
} from 'lucide-react';
import { OPEN_HELP_STATUSES, canTransition, type HelpRequestStatus } from '@barangay/shared';
import { Alert } from '../components/Alert';
import { CourtLines, paintProps, type Paint } from '../components/Court';
import { LABEL } from '../components/formStyles';
import { HELP_TYPE_ICONS } from '../components/HelpFields';
import { RequestTrack } from '../components/RequestTrack';
import { useConnectivity } from '../hooks/useConnectivity';
import { useNow } from '../hooks/useReference';
import {
  directionsUrl,
  formatClock,
  formatDateTime,
  formatPhone,
  formatRelativeTime,
  telHref,
} from '../lib/format';
import { ApiError } from '../lib/api';
import { serverNow } from '../lib/clock';
import { fetchDetail, sendStaffEvent } from '../lib/staff';
import {
  useBarangayName,
  useStaffOutbox,
  useStaffRequest,
  useStaffSession,
  useStaffTimeline,
} from './hooks';
import { CloseAndNotes } from './request/CloseAndNotes';
import { PossibleDuplicate } from './request/PossibleDuplicate';
import { RefusedUpdate } from './request/RefusedUpdate';
import { staffSteps } from './request/steps';
import { Timeline } from './request/Timeline';
import { useNameScreen } from './screenName';
import { StaffPhoto } from './StaffPhoto';
import { effectiveStatus } from './StatusBadge';
import { TextThread } from './TextThread';
import {
  LoadProblem,
  Loading,
  primaryButton,
  secondaryButton,
  usePause,
  useSaveOnPhone,
  useNoAnswer,
} from './ui';

const POLL_MS = 30_000;
const SIGNED_OUT = new ApiError(401, 'unauthorized', 'Session ended', null);

const STEP =
  'flex min-h-16 items-center justify-center gap-3 rounded-full px-6 text-xl leading-tight font-semibold transition-colors duration-150 aria-disabled:opacity-60';

/** The next step as the zone's strongest button, the one after it outlined. */
const STEP_BUTTONS: Record<'signal' | 'safe', { next: string; after: string }> = {
  signal: {
    next: `${STEP} bg-ink text-white hover:bg-ink-2`,
    after: `${STEP} border-2 border-ink hover:bg-ink/10`,
  },
  safe: {
    next: `${STEP} bg-white text-safe hover:bg-signal hover:text-ink`,
    after: `${STEP} border-2 border-white hover:bg-white/15`,
  },
};

/**
 * One request: a zone with what it is, its progress and the next step as one big button, yellow
 * while nobody has taken it and green from then on; then who and where, the text conversation, and
 * what happened. On laptops the zone stays in view beside them. Status changes are queued on the phone (work without signal); merging and texting
 * need the server.
 */
export function StaffRequestDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const { session } = useStaffSession();
  const { loaded, request } = useStaffRequest(id);
  const timeline = useStaffTimeline(id);
  const outbox = useStaffOutbox();
  const barangayName = useBarangayName(request ? [request.barangayId] : []);
  const online = useConnectivity();
  const noAnswer = useNoAnswer();
  useNow(30_000);

  const [failed, setFailed] = useState<{ id: string; error: unknown } | null>(null);
  const [paused, pause] = usePause();
  const { save, notSaved } = useSaveOnPhone(id);

  const load = useCallback(() => {
    if (!id || document.visibilityState !== 'visible') return;
    fetchDetail(id).then(
      () => setFailed(null),
      (error: unknown) => setFailed({ id, error }),
    );
  }, [id]);
  const canFetch = online && Boolean(session && !session.expired) && Boolean(id);
  useEffect(() => {
    if (!canFetch) return;
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
  }, [canFetch, load]);
  useNameScreen(request ? `${t(`help.type.${request.type}`)} #${request.refCode}` : '');
  const problem = session?.expired ? SIGNED_OUT : failed?.id === id ? failed?.error : null;

  if (!loaded) return null;
  if (!request) {
    return (
      <div className="flex flex-col gap-4 px-4 py-6 lg:px-8 lg:py-8">
        <BackLink />
        {!online || (problem instanceof ApiError && problem.status === 404) ? (
          <p className="text-base">{t('help.notFound')}</p>
        ) : problem == null ? (
          <Loading />
        ) : (
          <LoadProblem
            error={problem}
            onRetry={() => {
              setFailed(null);
              load();
            }}
          />
        )}
      </div>
    );
  }

  const mine = outbox.events.filter((op) => op.data.helpRequestId === request.id);
  const pending = mine.filter((op) => op.state === 'pending');
  const refused = mine.filter((op) => op.state === 'rejected');
  const status = effectiveStatus(
    request.status,
    pending.map((op) => op.data.toStatus),
  );
  const open = (OPEN_HELP_STATUSES as readonly string[]).includes(status);
  const Icon = HELP_TYPE_ICONS[request.type];
  const time = (iso: string) => formatDateTime(iso, i18n.language);
  const clock = (iso: string) => formatClock(iso, i18n.language);
  const leftAt = timeline?.events.findLast(
    (e) => e.kind === 'status' && e.toStatus === 'en_route',
  )?.at;
  const mergedRef = timeline?.events.findLast((e) => e.kind === 'merged')?.note ?? '…';

  /** The next step takes this one's place, so hold the buttons until a double tap is over. */
  async function setStatus(to: Exclude<HelpRequestStatus, 'new'>) {
    if (!request || paused) return;
    pause();
    await save(() => sendStaffEvent(request.id, { toStatus: to }));
    pause();
  }

  // The next step is one big button; the step after it is offered too, for responders who
  // go straight out without acknowledging first.
  const next: { to: Exclude<HelpRequestStatus, 'new'>; label: string; icon: typeof Eye }[] = [];
  if (canTransition(status, 'acknowledged', 'staff'))
    next.push({ to: 'acknowledged', label: t('staff.acknowledge'), icon: Eye });
  if (canTransition(status, 'en_route', 'staff'))
    next.push({ to: 'en_route', label: t('staff.enRoute'), icon: Truck });
  if (status === 'en_route')
    next.push({ to: 'resolved', label: t('staff.resolve'), icon: CircleCheck });

  const details: [string, React.ReactNode][] = [
    [
      t('staff.detailPeople'),
      <strong key="p">{t('staff.people', { count: request.peopleCount })}</strong>,
    ],
    [
      t('staff.detailWhere'),
      [barangayName(request.barangayId), request.landmark].filter(Boolean).join(' — '),
    ],
    [
      t('staff.detailGps'),
      request.lat !== null && request.lng !== null ? (
        <span key="g" className="flex flex-col items-start gap-2">
          <span>
            {request.accuracyM !== null
              ? t('staff.gpsAccuracy', { meters: Math.round(request.accuracyM) })
              : `${request.lat.toFixed(5)}, ${request.lng.toFixed(5)}`}
          </span>
          <a
            href={directionsUrl({
              lat: request.lat,
              lng: request.lng,
              name: request.landmark ?? '',
            })}
            target="_blank"
            rel="noreferrer"
            className={`${secondaryButton} min-h-11 px-4`}
          >
            <Navigation aria-hidden="true" className="size-5" />
            {t('staff.directions')}
          </a>
        </span>
      ) : (
        t('staff.noGps')
      ),
    ],
    [
      t('staff.detailReporter'),
      <span key="r" className="flex flex-col items-start gap-2">
        <span className="max-w-full">{request.reporterName ?? '—'}</span>
        {request.reporterPhone ? (
          <a href={telHref(request.reporterPhone)} className={`${primaryButton} min-h-11 px-4`}>
            <Phone aria-hidden="true" className="size-5" />
            {t('staff.call', { phone: formatPhone(request.reporterPhone) })}
          </a>
        ) : (
          <span className="text-ink-2">{t('staff.noPhone')}</span>
        )}
      </span>,
    ],
    ...(request.notes
      ? ([[t('staff.detailNotes'), request.notes]] as [string, React.ReactNode][])
      : []),
    [
      t('staff.detailSource'),
      `${t(`staff.source.${request.source}`)}${!request.verified ? ` · ${t('staff.flagUnverified')}` : ''}`,
    ],
  ];

  const paint: Paint = !open ? 'floor' : status === 'new' ? 'signal' : 'safe';
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(21rem,5fr)_minmax(0,8fr)]">
      <section
        aria-labelledby="request-title"
        {...paintProps(
          paint,
          'relative lg:flex lg:flex-col lg:justify-end lg:overflow-clip lg:border-l-[6px] lg:border-white',
        )}
      >
        <div className="relative flex flex-col gap-6 overflow-hidden px-4 pt-3 pb-6 lg:sticky lg:bottom-0 lg:min-h-[calc(100dvh-4.5rem)] lg:px-9 lg:pt-5 lg:pb-14">
          <CourtLines side="top" faint={paint !== 'safe'} />
          <div className="relative flex flex-col gap-3">
            <BackLink />
            <h2 id="request-title" className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Icon aria-hidden="true" className="size-10 lg:size-12" strokeWidth={2} />
              <span className="text-title">{t(`help.type.${request.type}`)}</span>
              <span className="text-2xl font-semibold lg:text-3xl">#{request.refCode}</span>
            </h2>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base leading-snug">
              <span className="inline-flex min-h-7 items-center rounded-full bg-white px-3 text-sm font-semibold text-ink">
                {t(`staff.status.${status}`)}
              </span>
              <span>
                {t('staff.received', {
                  time: formatRelativeTime(request.receivedAt, i18n.language, serverNow()),
                })}{' '}
                ({time(request.receivedAt)})
                {request.assignedToName
                  ? ` · ${t('staff.assigned', { name: request.assignedToName })}`
                  : ''}
              </span>
            </p>
          </div>
          {/* The next step is what a responder comes for: in a low window it goes before the track. */}
          <div className="relative short:order-last">
            <RequestTrack
              paint={paint}
              steps={staffSteps(request, status, leftAt, clock, {
                received: t('staff.track.received'),
                acknowledged: t('staff.track.acknowledged'),
                en_route: t('staff.track.en_route'),
                resolved: t('staff.track.resolved'),
                cancelled: t('staff.track.cancelled'),
              }).map((step) =>
                step.key === 'acknowledged' || step.key === 'en_route' || step.key === 'resolved'
                  ? { ...step, waiting: t(`staff.trackWaiting.${step.key}`) }
                  : step,
              )}
            />
          </div>
          {!request.duplicateOf && open && next.length > 0 && (
            <div className="relative flex flex-col gap-3 sm:flex-row lg:mt-auto lg:flex-col short:mt-0">
              {next.map((step, index) => (
                <button
                  key={step.to}
                  type="button"
                  aria-disabled={paused}
                  onClick={() => void setStatus(step.to)}
                  className={
                    STEP_BUTTONS[paint === 'signal' ? 'signal' : 'safe'][
                      index === 0 ? 'next' : 'after'
                    ]
                  }
                >
                  <step.icon aria-hidden="true" className="size-7 shrink-0" />
                  {step.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* What people typed can hold a pasted map link: every column may shrink, so it breaks. */}
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-10 bg-white px-4 py-7 lg:px-10 lg:py-9 2xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] 2xl:gap-14 [&>*]:min-w-0">
        <div className="flex flex-col gap-8">
          {notSaved}
          {pending.length > 0 && (
            <Alert tone="warning" icon={Clock}>
              {t('staff.pendingUpdate')}
            </Alert>
          )}
          {refused.map((op) => (
            <RefusedUpdate key={op.opId} op={op} refCode={request.refCode} />
          ))}
          {request.cancelRequested && open && (
            <Alert tone="warning" icon={TriangleAlert}>
              {t('staff.event.cancel_requested')}
            </Alert>
          )}
          {request.duplicateOf && (
            <Alert
              tone="info"
              icon={Info}
              actions={
                <Link
                  to={`/staff/requests/${request.duplicateOf}`}
                  className={`${secondaryButton} min-h-11 px-4`}
                >
                  {t('staff.openOther', { ref: mergedRef })}
                </Link>
              }
            >
              {t('staff.mergedInto', { ref: mergedRef })}
            </Alert>
          )}

          {open &&
            request.possibleDuplicateOf &&
            request.possibleDuplicateRef &&
            !request.duplicateOf && (
              <PossibleDuplicate
                key={`duplicate-${request.id}`}
                requestId={request.id}
                other={{ id: request.possibleDuplicateOf, ref: request.possibleDuplicateRef }}
                blocked={!online ? noAnswer : session?.expired ? t('staff.expired') : null}
              />
            )}

          <section aria-labelledby="who-where" className="flex flex-col gap-1">
            <h3 id="who-where" className="text-heading">
              {t('staff.detailsHeading')}
            </h3>
            <dl>
              {details.map(([term, value]) => (
                <div
                  key={term}
                  className="grid grid-cols-[minmax(0,1fr)] gap-1 border-b border-rule py-4 sm:max-lg:grid-cols-[9rem_minmax(0,1fr)] sm:max-lg:gap-4 xl:grid-cols-[9rem_minmax(0,1fr)] xl:gap-4"
                >
                  <dt className={`${LABEL} pt-0.5 text-ink-2`}>{term}</dt>
                  <dd className="text-base break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <StaffPhoto request={request} />

          {/* Keyed: moving to another request must not bring along what was typed for this one. Each
              key in this column is its own: with two the same, React keeps old copies on screen. */}
          {!request.duplicateOf && (
            <CloseAndNotes key={`notes-${request.id}`} requestId={request.id} open={open} />
          )}
        </div>

        <div className="flex flex-col gap-8">
          <TextThread key={request.id} requestId={request.id} online={online} />

          {timeline && timeline.duplicates.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-heading">{t('staff.duplicatesHeading')}</h3>
              <ul className="flex flex-wrap gap-2">
                {timeline.duplicates.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/staff/requests/${d.id}`}
                      className="flex min-h-11 items-center rounded-full bg-wash px-4 text-base font-semibold text-safe hover:bg-safe-wash"
                    >
                      #{d.refCode}
                      {d.hasPhoto && (
                        <span className="ml-2 flex items-center gap-1 text-sm font-medium text-ink-2">
                          <Camera aria-hidden className="size-4" />
                          {t('staff.flagPhoto')}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Timeline timeline={timeline} online={online} problem={problem} time={time} />
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/staff"
      className="-ml-1 flex min-h-11 items-center gap-2 self-start rounded-md px-1 text-base font-semibold underline-offset-4 hover:underline"
    >
      <ArrowLeft aria-hidden="true" className="size-6" />
      {t('staff.backToList')}
    </Link>
  );
}
