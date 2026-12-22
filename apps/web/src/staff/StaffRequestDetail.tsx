import { useEffect, useState } from 'react';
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
import { LABEL } from '../components/bulletin';
import { HELP_TYPE_ICONS } from '../components/HelpFields';
import { RequestTrack } from '../components/RequestTrack';
import { useConnectivity } from '../hooks/useConnectivity';
import { useNow, useReference } from '../hooks/useReference';
import { directionsUrl, formatRelativeTime, intlLocale, telHref } from '../lib/format';
import { fetchDetail, sendStaffEvent } from '../lib/staff';
import { useStaffOutbox, useStaffRequest, useStaffSession, useStaffTimeline } from './hooks';
import { CloseAndNotes } from './request/CloseAndNotes';
import { PossibleDuplicate } from './request/PossibleDuplicate';
import { staffSteps } from './request/steps';
import { Timeline } from './request/Timeline';
import { StaffPhoto } from './StaffPhoto';
import { StatusBadge, effectiveStatus } from './StatusBadge';
import { TextThread } from './TextThread';
import { primaryButton, secondaryButton, usePause } from './ui';

const POLL_MS = 30_000;

/** The white main button on the sea, and its quiet companions (apps/web/DESIGN.md, buttons). */
const SEA_PRIMARY =
  'flex min-h-14 items-center justify-center gap-3 rounded-md border-2 border-white bg-white px-5 text-lg font-bold text-chart transition-colors duration-150 ease-out hover:border-signal-amber hover:bg-signal-amber focus-visible:shadow-none focus-visible:outline-white';
const SEA_QUIET =
  'flex min-h-14 items-center justify-center gap-3 rounded-md border-2 border-white/70 px-5 text-lg font-semibold text-white transition-colors duration-150 ease-out hover:border-white hover:bg-white/12 focus-visible:shadow-none focus-visible:outline-white';

/**
 * One request, as a bulletin: a sea band with what it is, its progress as a dated track and the
 * next step as one big white button; below, who and where, the text conversation, and what
 * happened. Status changes are queued on the phone (work without signal); merging and texting
 * need the server.
 */
export function StaffRequestDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const { session } = useStaffSession();
  const { loaded, request } = useStaffRequest(id);
  const timeline = useStaffTimeline(id);
  const outbox = useStaffOutbox();
  const { barangays } = useReference();
  const online = useConnectivity();
  useNow(30_000);

  const [notFound, setNotFound] = useState(false);
  const [paused, pause] = usePause();

  const canFetch = online && Boolean(session && !session.expired) && Boolean(id);
  useEffect(() => {
    if (!canFetch || !id) return;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      fetchDetail(id).then(
        () => setNotFound(false),
        (error: unknown) => {
          if ((error as { status?: number }).status === 404) setNotFound(true);
        },
      );
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
  }, [canFetch, id]);

  if (!loaded) return null;
  if (!request) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 lg:px-8 lg:py-10">
        <BackLink />
        <p className="text-base">{notFound || !online ? t('help.notFound') : '…'}</p>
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
  const barangay = barangays.find((b) => b.id === request.barangayId)?.name;
  const time = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  const clock = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), { timeStyle: 'short' }).format(
      new Date(iso),
    );
  const canMerge = online && Boolean(session && !session.expired);
  const mergedRef = timeline?.events.findLast((e) => e.kind === 'merged')?.note ?? '…';

  /** The next step takes this one's place, so hold the buttons until a double tap is over. */
  async function setStatus(to: Exclude<HelpRequestStatus, 'new'>) {
    if (!request || paused) return;
    pause();
    await sendStaffEvent(request.id, { toStatus: to });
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
      [barangay ?? t('staff.noBarangay'), request.landmark].filter(Boolean).join(' — '),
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
            className={`${secondaryButton} min-h-11 px-3`}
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
        <span>{request.reporterName ?? '—'}</span>
        {request.reporterPhone ? (
          <a href={telHref(request.reporterPhone)} className={`${primaryButton} min-h-11 px-3`}>
            <Phone aria-hidden="true" className="size-5" />
            {t('staff.call', { phone: request.reporterPhone })}
          </a>
        ) : (
          <span className="text-chart-2">{t('staff.noPhone')}</span>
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

  return (
    <div className="flex flex-col">
      <section aria-labelledby="request-title" className="bulletin-sea text-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-2 pb-6 lg:gap-6 lg:px-8 lg:pt-4 lg:pb-8">
          <BackLink onSea />
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <h2
                id="request-title"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 font-display text-[1.75rem] leading-none uppercase sm:text-3xl lg:text-[2.5rem]"
              >
                <span className="flex size-11 items-center justify-center rounded-md bg-white/15">
                  <Icon aria-hidden="true" className="size-7" />
                </span>
                {t(`help.type.${request.type}`)}
                <span className="tabular-nums text-sea-ink">#{request.refCode}</span>
                <StatusBadge status={status} />
              </h2>
              <p className="mt-2 text-base text-sea-ink">
                {t('staff.received', {
                  time: formatRelativeTime(Date.parse(request.receivedAt), i18n.language),
                })}{' '}
                ({time(request.receivedAt)})
                {request.assignedToName
                  ? ` · ${t('staff.assigned', { name: request.assignedToName })}`
                  : ''}
              </p>
            </div>
          </div>
          <div className="max-w-3xl">
            <RequestTrack
              steps={staffSteps(request, status, clock, {
                received: t('staff.track.received'),
                acknowledged: t('staff.track.acknowledged'),
                en_route: t('staff.track.en_route'),
                resolved: t('staff.track.resolved'),
                cancelled: t('staff.track.cancelled'),
              })}
            />
          </div>
          {!request.duplicateOf && open && next.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {next.map((step, index) => (
                <button
                  key={step.to}
                  type="button"
                  aria-disabled={paused}
                  onClick={() => void setStatus(step.to)}
                  className={index === 0 ? SEA_PRIMARY : SEA_QUIET}
                >
                  <step.icon aria-hidden="true" className="size-6" />
                  {step.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12 lg:px-8 lg:py-10 [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          {pending.length > 0 && (
            <Alert tone="warning" icon={Clock}>
              {t('staff.pendingUpdate')}
            </Alert>
          )}
          {refused.map((op) => (
            <Alert key={op.opId} tone="warning" icon={TriangleAlert}>
              {t('staff.rejectedUpdate', { reason: op.reason ?? '—' })}
            </Alert>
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
                  className={`${secondaryButton} min-h-11 px-3`}
                >
                  {t('staff.openOther', { ref: mergedRef })}
                </Link>
              }
            >
              {t('staff.mergedInto', { ref: mergedRef })}
            </Alert>
          )}

          {request.possibleDuplicateOf && request.possibleDuplicateRef && !request.duplicateOf && (
            <PossibleDuplicate
              key={`duplicate-${request.id}`}
              requestId={request.id}
              other={{ id: request.possibleDuplicateOf, ref: request.possibleDuplicateRef }}
              canMerge={canMerge}
            />
          )}

          <section aria-labelledby="who-where" className="flex flex-col gap-3">
            <h3
              id="who-where"
              className="border-b-2 border-chart pb-2 font-display text-2xl leading-none uppercase"
            >
              {t('staff.detailsHeading')}
            </h3>
            <dl>
              {details.map(([term, value]) => (
                <div
                  key={term}
                  className="grid gap-1 border-b border-rule py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4"
                >
                  <dt className={`${LABEL} pt-0.5 text-chart-2`}>{term}</dt>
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
              <h3 className="border-b-2 border-chart pb-2 font-display text-2xl leading-none uppercase">
                {t('staff.duplicatesHeading')}
              </h3>
              <ul className="flex flex-wrap gap-2">
                {timeline.duplicates.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/staff/requests/${d.id}`}
                      className="flex min-h-11 items-center rounded-md border border-rule bg-white px-3 text-base font-semibold text-sea"
                    >
                      #{d.refCode}
                      {d.hasPhoto && (
                        <span className="ml-2 flex items-center gap-1 text-sm font-medium text-ink-soft">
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

          <Timeline timeline={timeline} online={online} time={time} />
        </div>
      </div>
    </div>
  );
}

function BackLink({ onSea }: { onSea?: boolean }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/staff"
      className={`-ml-1 flex min-h-11 items-center gap-2 self-start rounded-md px-1 text-base font-semibold underline-offset-4 hover:underline ${
        onSea ? 'text-white focus-visible:shadow-none focus-visible:outline-white' : 'text-sea'
      }`}
    >
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t('staff.backToList')}
    </Link>
  );
}
