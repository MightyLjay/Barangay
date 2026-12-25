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
} from 'lucide-react';
import {
  HELP_REQUEST_TYPES,
  OPEN_HELP_STATUSES,
  type HelpRequestType,
  type StaffHelpRequest,
} from '@barangay/shared';
import { Alert } from '../components/Alert';
import { inputClass } from '../components/formStyles';
import { useConnectivity } from '../hooks/useConnectivity';
import { useNow, useReference } from '../hooks/useReference';
import { formatElapsed, formatRelativeTime } from '../lib/format';
import { refreshStaffList, signOut } from '../lib/staff';
import { useBarangayName, useStaffOutbox, useStaffRequests, useStaffSession } from './hooks';
import { RefusedLog } from './request/RefusedLog';
import { RefusedUpdate } from './request/RefusedUpdate';
import { RequestRow } from './request/RequestRow';
import { SoundButton, useSound } from './request/SoundButton';
import { byLastChange, byUrgency } from './order';
import { effectiveStatus } from './StatusBadge';
import { linkButton, secondaryButton } from './ui';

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
  const sound = useSound();
  useNow(30_000); // keeps "waiting 12 min" current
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
      await refreshStaffList();
    } catch {
      // The banner already says we're offline; nothing else to do.
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold tracking-wide text-chart-2 uppercase">
          {t('staff.area')}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold text-chart">{t('staff.listTitle')}</h2>
          <button
            type="button"
            onClick={() => (unsent > 0 ? setConfirmSignOut(true) : void signOut())}
            className="flex min-h-11 items-center gap-2 rounded-md px-2 text-base font-semibold text-sea hover:underline"
          >
            <LogOut aria-hidden="true" className="size-5" />
            {t('staff.signOut')}
          </button>
        </div>
        <p className="text-base text-chart">
          {session.user.name} ·{' '}
          {isAdmin ? t('staff.scopeAll') : myBarangays.map((b) => b.name).join(', ') || '—'}
        </p>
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
                className="min-h-11 rounded-md bg-chart px-3 text-base font-semibold text-white"
              >
                {t('staff.signOutYes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSignOut(false)}
                className="min-h-11 rounded-md border-2 border-rule bg-white px-3 text-base font-semibold text-chart"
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
              className="flex min-h-11 items-center rounded-md bg-chart px-3 text-base font-semibold text-white"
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
        <Alert
          tone="warning"
          icon={MessageSquareText}
          actions={
            <Link
              to="/staff/texts"
              className="flex min-h-11 items-center rounded-md bg-chart px-3 text-base font-semibold text-white"
            >
              {t('texts.openInbox')}
            </Link>
          }
        >
          {t('texts.waiting', { count: session.textsWaiting ?? 0 })}
        </Alert>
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

      <div className="-mb-3 flex flex-col">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-chart-2">
            {!online && <WifiOff aria-hidden="true" className="size-4 shrink-0" />}
            {!online
              ? t('staff.offlineList')
              : session.listFetchedAt
                ? t('staff.updated', {
                    time: formatRelativeTime(session.listFetchedAt, i18n.language),
                  })
                : t('staff.notUpdated')}
          </p>
          <SoundButton className={`${linkButton} shrink-0`} />
        </div>
        {sound !== 'off' && (
          <p className="pb-2 text-sm text-chart-2">
            {t(sound === 'on' ? 'staff.soundOnHint' : 'staff.soundBlocked')}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link
          to="/staff/new"
          title={t('staff.logHint')}
          className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-chart px-3 text-base font-semibold text-white hover:bg-chart-2"
        >
          <Plus aria-hidden="true" className="size-5 shrink-0" />
          {t('staff.logRequest')}
        </Link>
        <button
          type="button"
          onClick={refresh}
          disabled={!canRefresh || refreshing}
          className="flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-chart bg-white px-3 text-base font-semibold text-chart hover:bg-paper disabled:opacity-50"
        >
          <RefreshCw aria-hidden="true" className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
          {t('staff.refresh')}
        </button>
      </div>

      <div role="tablist" className="grid grid-cols-2 rounded-md border border-rule bg-white p-1">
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
            className={`min-h-11 rounded-md text-base font-semibold ${
              tab === value ? 'bg-chart text-white' : 'text-chart hover:bg-paper'
            }`}
          >
            {value === 'open'
              ? t('staff.tabOpen', { count: openItems.length })
              : t('staff.tabClosed', { count: closedItems.length })}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold text-chart">
          {t('staff.filterType')}
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as HelpRequestType | '');
              setLimit(PAGE);
            }}
            className={inputClass}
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
          <label className="flex flex-col gap-1 text-sm font-semibold text-chart">
            {t('staff.filterBarangay')}
            <select
              value={barangayId}
              onChange={(e) => {
                setBarangayId(e.target.value ? Number(e.target.value) : '');
                setLimit(PAGE);
              }}
              className={inputClass}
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

      {tab === 'open' &&
        outbox.logs
          .filter((op) => op.state === 'pending')
          .map((op) => (
            <div
              key={op.opId}
              className="flex items-center gap-3 rounded-md border-2 border-dashed border-chart bg-white px-4 py-3"
            >
              <Clock aria-hidden="true" className="size-6 shrink-0 text-chart" />
              <span className="flex flex-col">
                <span className="text-base font-bold text-chart">
                  {t(`help.type.${op.data.type}`)} · {barangayName(op.data.barangayId)}
                </span>
                <span className="text-sm text-chart">{t('staff.pendingLog')}</span>
              </span>
            </div>
          ))}

      {tab === 'open' && shown.length > 0 && (
        <p className="-mb-2 text-sm text-chart-2">{t('staff.orderHint')}</p>
      )}
      {shown.length === 0 ? (
        <p className="rounded-md border border-rule bg-white px-4 py-6 text-center text-base text-chart-2">
          {tab === 'open' ? t('staff.emptyOpen') : t('staff.emptyClosed')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {drawn.map(({ request, status }) => (
            <RequestRow
              key={request.id}
              request={request}
              open={isOpen(request)}
              status={status}
              pending={pendingByRequest.has(request.id)}
              barangay={barangayName(request.barangayId)}
              since={
                tab === 'open'
                  ? t('staff.waiting', { time: formatElapsed(request.receivedAt, i18n.language) })
                  : t('staff.received', {
                      time: formatRelativeTime(request.receivedAt, i18n.language),
                    })
              }
            />
          ))}
        </ul>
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
