import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  CircleCheck,
  Clock,
  LogOut,
  Plus,
  RefreshCw,
  TriangleAlert,
  WifiOff,
  MessageSquareText,
  SlidersHorizontal,
  ChevronRight,
} from 'lucide-react';
import {
  HELP_REQUEST_TYPES,
  OPEN_HELP_STATUSES,
  type HelpRequestStatus,
  type HelpRequestType,
  type StaffHelpRequest,
} from '@barangay/shared';
import { Alert } from '../components/Alert';
import { inputClass } from '../components/formStyles';
import { useConnectivity } from '../hooks/useConnectivity';
import { useIsPhone } from '../hooks/useIsPhone';
import { useNow, useReference } from '../hooks/useReference';
import { formatElapsed, formatRelativeTime } from '../lib/format';
import { refreshAfterChange, refreshStaffList, signOut } from '../lib/staff';
import { useBarangayName, useStaffOutbox, useStaffRequests, useStaffSession } from './hooks';
import { RefusedLog } from './request/RefusedLog';
import { RefusedUpdate } from './request/RefusedUpdate';
import { RequestRow } from './request/RequestRow';
import { HearAboutNew } from './request/HearAboutNew';
import { byLastChange, byUrgency } from './order';
import { useNameScreen } from './screenName';
import { STATUS_PAINT, effectiveStatus } from './StatusBadge';
import { card, choice, choices, primaryButton, secondaryButton } from './ui';

/** Rows drawn at a time: hundreds of them freeze a cheap phone. */
const PAGE = 100;

/** Kept while someone looks at a request and comes back; another sign-in starts over. */
let lastLimit = { token: '', limit: PAGE };

function useLimit(token = ''): [number, (limit: number) => void] {
  const [current, setCurrent] = useState(lastLimit);
  function setLimit(limit: number) {
    lastLimit = { token, limit };
    setCurrent(lastLimit);
  }
  return [current.token === token ? current.limit : PAGE, setLimit];
}

const LANES = OPEN_HELP_STATUSES;

/** Closed on this phone but not yet at the server: it stays in the last lane until then. */
function laneOf(status: HelpRequestStatus): (typeof LANES)[number] {
  return LANES.find((lane) => lane === status) ?? 'en_route';
}

function isOpen(request: StaffHelpRequest) {
  return (OPEN_HELP_STATUSES as readonly string[]).includes(request.status);
}

/**
 * The responder's worklist. Reads only from the copy on the phone, refreshed every 30 s
 * (newRequests.ts), so it keeps working in a dead zone. New requests first, the most urgent need on
 * top (order.ts).
 */
export function StaffRequests() {
  const { t, i18n } = useTranslation();
  const { session } = useStaffSession();
  const requests = useStaffRequests();
  const outbox = useStaffOutbox();
  const { barangays } = useReference();
  const online = useConnectivity();
  useNow(30_000); // keeps "waiting 12 min" current
  useNameScreen(t('staff.listTitle'));
  const navigate = useNavigate();
  const arrival = (useLocation().state as { logged?: string } | null)?.logged;
  const [logged] = useState(arrival);
  const barangayName = useBarangayName([
    ...requests.map((r) => r.barangayId),
    ...outbox.logs.map((op) => op.data.barangayId),
  ]);
  useEffect(() => {
    // Said once: a reload of the page must not say "saved" again.
    if (arrival) navigate('.', { replace: true, state: null });
  }, [arrival, navigate]);

  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [type, setType] = useState<HelpRequestType | ''>('');
  const [barangayId, setBarangayId] = useState<number | ''>('');
  const [limit, setLimit] = useLimit(session?.token);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const phone = useIsPhone();

  const canRefresh = online && Boolean(session && !session.expired);
  useEffect(() => {
    // Up to date as soon as it opens; from then on the staff frame refreshes it (newRequests.ts).
    if (canRefresh) void refreshStaffList().catch(() => {});
  }, [canRefresh]);

  const pendingByRequest = useMemo(() => {
    const map = new Map<string, typeof outbox.events>();
    for (const op of outbox.events) {
      if (op.state !== 'pending') continue;
      map.set(op.data.helpRequestId, [...(map.get(op.data.helpRequestId) ?? []), op]);
    }
    return map;
  }, [outbox.events]);

  const visible = requests.filter((r) => r.duplicateOf === null);
  const withStatus = visible.map((r) => ({
    request: r,
    status: effectiveStatus(
      r.status,
      (pendingByRequest.get(r.id) ?? []).map((op) => op.data.toStatus),
    ),
  }));
  const openItems = withStatus.filter(({ request }) => isOpen(request));
  const closedItems = withStatus.filter(({ request }) => !isOpen(request));
  const shown = (tab === 'open' ? openItems : closedItems)
    .filter(({ request }) => !type || request.type === type)
    .filter(({ request }) => barangayId === '' || request.barangayId === barangayId)
    .sort(tab === 'open' ? byUrgency : byLastChange);

  if (!session) return null;
  // The open requests this person is on are always drawn, whatever the limit.
  const others =
    tab === 'open'
      ? shown.filter(
          ({ request }) =>
            request.assignedTo !== session.user.id && !pendingByRequest.has(request.id),
        )
      : shown;
  const hidden = new Set(others.slice(limit));
  const drawn = shown.filter((item) => !hidden.has(item));
  const isAdmin = session.user.role === 'admin';
  const myBarangays = isAdmin
    ? barangays
    : barangays.filter((b) => session.user.barangayIds.includes(b.id));
  const waitingOps = [...outbox.events, ...outbox.logs].filter((op) => op.state === 'pending');
  const refusedEvents = outbox.events.filter((op) => op.state === 'rejected');
  const refusedLogs = outbox.logs.filter((op) => op.state === 'rejected');
  // Signing out deletes these too, and for a refused request this phone has the only copy.
  const unsent = waitingOps.length + refusedEvents.length + refusedLogs.length;

  async function refresh() {
    setRefreshing(true);
    try {
      await refreshAfterChange();
    } catch {
      // The banner already says we're offline; nothing else to do.
    } finally {
      setRefreshing(false);
    }
  }

  const barangayOf = ({ request }: (typeof shown)[number]) => barangayName(request.barangayId);
  const pendingLogs = outbox.logs.filter((op) => op.state === 'pending');
  const row = (item: (typeof shown)[number], listed: boolean) => (
    <RequestRow
      key={item.request.id}
      request={item.request}
      open={isOpen(item.request)}
      status={item.status}
      pending={pendingByRequest.has(item.request.id)}
      barangay={barangayOf(item)}
      listed={listed}
      since={
        tab === 'open'
          ? t('staff.waiting', { time: formatElapsed(item.request.receivedAt, i18n.language) })
          : t('staff.received', {
              time: formatRelativeTime(item.request.receivedAt, i18n.language),
            })
      }
    />
  );

  const account = (
    <div className="flex flex-wrap items-center gap-x-2.5">
      <p className="text-base">
        {session.user.name} ·{' '}
        {isAdmin ? t('staff.scopeAll') : myBarangays.map((b) => b.name).join(', ') || '—'}
      </p>
      <button
        type="button"
        onClick={() => {
          if (unsent === 0) return void signOut();
          setConfirmSignOut(true);
          window.scrollTo(0, 0); // the question is at the top
        }}
        className="flex min-h-11 items-center gap-2 rounded-md text-base font-semibold text-safe underline-offset-4 hover:underline"
      >
        <LogOut aria-hidden="true" className="size-5" />
        {t('staff.signOut')}
      </button>
    </div>
  );
  const filtering = type !== '' || barangayId !== '';
  const stamp = (
    <p className="flex items-center gap-2 text-sm text-ink-2 sm:min-h-11 lg:flex-1 lg:basis-96">
      {!online && <WifiOff aria-hidden="true" className="size-4 shrink-0" />}
      <span>
        {/* A phone has the strip that says so at the top, and no room for it here. */}
        {!online && !phone && <>{t('staff.offlineList')} </>}
        {session.listFetchedAt
          ? t('staff.updated', { time: formatRelativeTime(session.listFetchedAt, i18n.language) })
          : t('staff.notUpdated')}
        {!phone && tab === 'open' && shown.length > 0 && <> · {t('staff.orderHint')}</>}
        {/* On a phone the filters are folded away, so say what they leave out. */}
        {phone && filtering && (
          <strong className="font-semibold text-ink">
            {' · '}
            {t('staff.showingOnly', {
              what: [type && t(`help.type.${type}`), barangayId !== '' && barangayName(barangayId)]
                .filter(Boolean)
                .join(', '),
            })}
          </strong>
        )}
      </span>
    </p>
  );
  const filters = (
    <div className="flex w-full gap-2.5 max-sm:flex-col sm:w-auto sm:[&>label]:w-56">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">
        <span className="sr-only">{t('staff.filterType')}</span>
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value as HelpRequestType | '');
            setLimit(PAGE);
          }}
          className={`${inputClass} min-h-12 font-normal`}
        >
          <option value="">{t('staff.allTypes')}</option>
          {HELP_REQUEST_TYPES.map((value) => (
            <option key={value} value={value}>
              {t(`help.type.${value}`)}
            </option>
          ))}
        </select>
      </label>
      {myBarangays.length > 1 && (
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">
          <span className="sr-only">{t('staff.filterBarangay')}</span>
          <select
            value={barangayId}
            onChange={(e) => {
              setBarangayId(e.target.value ? Number(e.target.value) : '');
              setLimit(PAGE);
            }}
            className={`${inputClass} min-h-12 font-normal`}
          >
            <option value="">{t('staff.allBarangays')}</option>
            {myBarangays.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
  return (
    // On a phone the requests come first; what is only needed now and then is behind Options.
    <div className="flex flex-col gap-3 sm:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col max-sm:w-full sm:flex-1 sm:basis-80">
          <h2 className="text-screen">{t('staff.listTitle')}</h2>
          {!phone && account}
        </div>
        <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2.5 sm:w-auto">
          <Link to="/staff/new" title={t('staff.logHint')} className={`${primaryButton} min-h-13`}>
            <Plus aria-hidden="true" className="size-6 shrink-0" />
            {t('staff.logRequest')}
          </Link>
          <button
            type="button"
            onClick={refresh}
            disabled={!canRefresh || refreshing}
            aria-label={t('staff.refresh')}
            className={`${secondaryButton} max-sm:w-13 max-sm:px-0`}
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-5 ${refreshing ? 'motion-safe:animate-spin' : ''}`}
            />
            <span className="max-sm:hidden">{t('staff.refresh')}</span>
          </button>
        </div>
      </div>

      {confirmSignOut && (
        <Alert
          tone="warning"
          icon={TriangleAlert}
          actions={
            <>
              <button
                type="button"
                onClick={() => void signOut()}
                className={`${primaryButton} min-h-11`}
              >
                {t('staff.signOutYes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSignOut(false)}
                className={`${secondaryButton} min-h-11`}
              >
                {t('staff.cancel')}
              </button>
            </>
          }
        >
          {t('staff.signOutConfirm', { count: unsent })}
        </Alert>
      )}

      {session.expired && (
        <Alert
          tone="warning"
          icon={TriangleAlert}
          actions={
            <Link
              to="/staff/login"
              className="flex min-h-11 items-center rounded-full bg-ink px-4 text-base sm:px-5 font-semibold text-white hover:bg-ink-2"
            >
              {t('staff.signInAgain')}
            </Link>
          }
        >
          {waitingOps.length > 0
            ? t('staff.expiredPending', { count: waitingOps.length })
            : t('staff.expired')}
        </Alert>
      )}
      {!isAdmin && session.user.barangayIds.length === 0 && (
        <Alert tone="info" icon={TriangleAlert}>
          {t('staff.noBarangays')}
        </Alert>
      )}
      {/* Texts nobody could read may be emergencies in other words: keep them in view. */}
      {online && (session.textsWaiting ?? 0) > 0 && (
        <div role="status">
          <Link
            to="/staff/texts"
            className="group flex min-h-13 items-center gap-3 rounded-md bg-signal px-4 py-2 text-base leading-snug font-semibold"
          >
            <MessageSquareText aria-hidden="true" className="size-6 shrink-0" strokeWidth={2.25} />
            <span className="flex-1">
              {t('texts.waiting', { count: session.textsWaiting ?? 0 })}
            </span>
            <span className="underline underline-offset-4 max-sm:sr-only">
              {t('texts.openInbox')}
            </span>
            <ChevronRight aria-hidden="true" className="size-6 shrink-0" strokeWidth={2.25} />
          </Link>
        </div>
      )}
      {logged && !refusedLogs.some((op) => op.data.id === logged) && (
        <Alert tone="success" icon={CircleCheck}>
          {t('staff.logged')}
        </Alert>
      )}
      {refusedLogs.map((op) => (
        <RefusedLog key={op.opId} op={op} barangay={barangayName(op.data.barangayId)} />
      ))}
      {refusedEvents.map((op) => (
        <RefusedUpdate
          key={op.opId}
          op={op}
          refCode={requests.find((r) => r.id === op.data.helpRequestId)?.refCode}
        />
      ))}

      <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-3 sm:gap-x-6">
        <div role="tablist" className={`${choices} bg-white max-sm:w-full`}>
          {(['open', 'closed'] as const).map((value) => (
            <button
              key={value}
              role="tab"
              type="button"
              aria-selected={tab === value}
              onClick={() => {
                setTab(value);
                setLimit(PAGE);
              }}
              className={`${choice(tab === value)} max-sm:px-2.5 sm:px-7`}
            >
              {value === 'open'
                ? t('staff.tabOpen', { count: openItems.length })
                : t('staff.tabClosed', { count: closedItems.length })}
            </button>
          ))}
        </div>
        {phone ? (
          // Under the two lists, not beside them: Tagalog words leave no room for all three. On the
          // smallest phones the button goes below the note too.
          <>
            <div className="min-w-32 flex-1">{stamp}</div>
            <button
              type="button"
              aria-expanded={optionsOpen}
              onClick={() => setOptionsOpen(!optionsOpen)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border-2 border-ink px-3.5 text-base font-semibold ${
                filtering ? 'bg-ink text-white' : 'bg-white'
              }`}
            >
              <SlidersHorizontal aria-hidden="true" className="size-5 shrink-0" />
              {t('staff.options')}
            </button>
          </>
        ) : (
          filters
        )}
      </div>
      {phone && optionsOpen && (
        <div className={`${card} flex flex-col gap-4`}>
          {filters}
          <HearAboutNew />
          {account}
        </div>
      )}
      {!phone && (
        <div className="-my-1 flex flex-wrap items-start justify-between gap-x-6">
          {stamp}
          <HearAboutNew />
        </div>
      )}

      {shown.length === 0 && (tab === 'closed' || pendingLogs.length === 0) ? (
        <p className={`${card} text-center text-lg text-ink-2`}>
          {tab === 'open' ? t('staff.emptyOpen') : t('staff.emptyClosed')}
        </p>
      ) : tab === 'closed' ? (
        <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {drawn.map((item) => row(item, false))}
        </ul>
      ) : (
        // One lane for each step a request goes through: side by side on a wide screen, one under
        // the other on a phone, in the same order.
        <div className="grid items-start gap-4 xl:grid-cols-3">
          {LANES.map((lane) => {
            const inLane = ({ status }: { status: HelpRequestStatus }) => laneOf(status) === lane;
            const count = shown.filter(inLane).length;
            const logs = lane === 'new' ? pendingLogs : [];
            const empty = count + logs.length === 0;
            return (
              <section
                key={lane}
                aria-labelledby={`lane-${lane}`}
                className={`flex flex-col overflow-hidden rounded-md bg-white ${empty ? 'max-xl:hidden' : ''}`}
              >
                <h3
                  id={`lane-${lane}`}
                  className={`flex min-h-13 items-center justify-between gap-3 px-5 text-lg font-bold ${STATUS_PAINT[lane]}`}
                >
                  {t(`staff.status.${lane}`)}
                  <span className="text-2xl">{count + logs.length}</span>
                </h3>
                {logs.map((op) => (
                  <div
                    key={op.opId}
                    className="flex items-center gap-3.5 border-b-2 border-dashed border-ink/40 px-4 py-4"
                  >
                    <span className="flex size-12 shrink-0 items-center justify-center">
                      <Clock aria-hidden="true" className="size-7" />
                    </span>
                    <span className="flex flex-col">
                      <span className="text-base font-bold">
                        {t(`help.type.${op.data.type}`)} · {barangayName(op.data.barangayId)}
                      </span>
                      <span className="text-sm">{t('staff.pendingLog')}</span>
                    </span>
                  </div>
                ))}
                {empty ? (
                  <p className="px-5 py-6 text-base text-ink-2">{t('staff.laneEmpty')}</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-rule">
                    {drawn.filter(inLane).map((item) => row(item, item.status === lane))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {hidden.size > 0 && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE)}
          className={`${secondaryButton} self-center`}
        >
          {t('staff.showMore', { count: Math.min(PAGE, hidden.size) })}
        </button>
      )}
    </div>
  );
}
