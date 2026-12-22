import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  ChevronRight,
  CircleCheck,
  Clock,
  CopyPlus,
  LogOut,
  Plus,
  RefreshCw,
  TriangleAlert,
  WifiOff,
  MessageSquareText,
  type LucideIcon,
} from 'lucide-react';
import {
  HELP_REQUEST_TYPES,
  OPEN_HELP_STATUSES,
  type HelpRequestType,
  type StaffHelpRequest,
} from '@barangay/shared';
import { Alert } from '../components/Alert';
import { HELP_TYPE_ICONS } from '../components/HelpFields';
import { inputClass } from '../components/formStyles';
import { useConnectivity } from '../hooks/useConnectivity';
import { useNow, useReference } from '../hooks/useReference';
import { formatElapsed, formatRelativeTime } from '../lib/format';
import { refreshStaffList, signOut } from '../lib/staff';
import { useStaffOutbox, useStaffRequests, useStaffSession } from './hooks';
import { RefusedLog } from './request/RefusedLog';
import { STATUS_RANK, StatusBadge, effectiveStatus } from './StatusBadge';
import { useRefusal } from './ui';

const POLL_MS = 30_000;

function isOpen(request: StaffHelpRequest) {
  return (OPEN_HELP_STATUSES as readonly string[]).includes(request.status);
}

/**
 * The responder's worklist. Reads only from the copy on the phone, refreshed every 30 s while
 * visible and online, so it keeps working in a dead zone. Oldest-waiting new requests first.
 */
export function StaffRequests() {
  const { t, i18n } = useTranslation();
  const { session } = useStaffSession();
  const requests = useStaffRequests();
  const outbox = useStaffOutbox();
  const refusal = useRefusal();
  const { barangays } = useReference();
  const online = useConnectivity();
  useNow(30_000); // keeps "waiting 12 min" current
  const navigate = useNavigate();
  const arrival = (useLocation().state as { logged?: string } | null)?.logged;
  const [logged] = useState(arrival);
  useEffect(() => {
    // Said once: a reload of the page must not say "saved" again.
    if (arrival) navigate('.', { replace: true, state: null });
  }, [arrival, navigate]);

  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [type, setType] = useState<HelpRequestType | ''>('');
  const [barangayId, setBarangayId] = useState<number | ''>('');
  const [refreshing, setRefreshing] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const canRefresh = online && Boolean(session && !session.expired);
  useEffect(() => {
    if (!canRefresh) return;
    const poll = () => {
      if (document.visibilityState === 'visible') void refreshStaffList().catch(() => {});
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => window.clearInterval(timer);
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
    .sort((a, b) =>
      tab === 'open'
        ? STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
          a.request.receivedAt.localeCompare(b.request.receivedAt)
        : b.request.updatedAt.localeCompare(a.request.updatedAt),
    );

  if (!session) return null;
  const isAdmin = session.user.role === 'admin';
  const myBarangays = isAdmin
    ? barangays
    : barangays.filter((b) => session.user.barangayIds.includes(b.id));
  const barangayName = (id: number | null) =>
    barangays.find((b) => b.id === id)?.name ?? t('staff.noBarangay');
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
        <Alert key={op.opId} tone="warning" icon={TriangleAlert}>
          {t('staff.rejectedUpdate', { reason: refusal(op.reason) })}
        </Alert>
      ))}

      <p className="-mb-2 flex items-center gap-2 text-sm text-chart-2">
        {!online && <WifiOff aria-hidden="true" className="size-4 shrink-0" />}
        {!online
          ? t('staff.offlineList')
          : session.listFetchedAt
            ? t('staff.updated', { time: formatRelativeTime(session.listFetchedAt, i18n.language) })
            : t('staff.notUpdated')}
      </p>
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
            onClick={() => setTab(value)}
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
            onChange={(e) => setType(e.target.value as HelpRequestType | '')}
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
              onChange={(e) => setBarangayId(e.target.value ? Number(e.target.value) : '')}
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

      {shown.length === 0 ? (
        <p className="rounded-md border border-rule bg-white px-4 py-6 text-center text-base text-chart-2">
          {tab === 'open' ? t('staff.emptyOpen') : t('staff.emptyClosed')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map(({ request, status }) => {
            const Icon = HELP_TYPE_ICONS[request.type];
            const pending = pendingByRequest.has(request.id);
            return (
              <li key={request.id}>
                <Link
                  to={`/staff/requests/${request.id}`}
                  className={`flex items-start gap-3 rounded-md border bg-white px-4 py-3 hover:bg-paper ${
                    status === 'new' ? 'border-2 border-chart' : 'border-rule'
                  }`}
                >
                  <Icon aria-hidden="true" className="mt-1 size-7 shrink-0 text-chart" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-lg font-bold text-chart">
                        {t(`help.type.${request.type}`)}
                      </span>
                      <span className="text-base text-chart-2">#{request.refCode}</span>
                      <StatusBadge status={status} />
                    </span>
                    <span className="text-base text-chart">
                      {t('staff.people', { count: request.peopleCount })} ·{' '}
                      {barangayName(request.barangayId)}
                      {request.landmark ? ` — ${request.landmark}` : ''}
                    </span>
                    <span className="text-sm text-chart-2">
                      {tab === 'open'
                        ? t('staff.waiting', {
                            time: formatElapsed(request.receivedAt, i18n.language),
                          })
                        : t('staff.received', {
                            time: formatRelativeTime(Date.parse(request.receivedAt), i18n.language),
                          })}
                      {request.assignedToName
                        ? ` · ${t('staff.assigned', { name: request.assignedToName })}`
                        : ''}
                    </span>
                    {(pending ||
                      request.possibleDuplicateRef ||
                      (request.cancelRequested && isOpen(request)) ||
                      !request.verified ||
                      request.hasPhoto) && (
                      <span className="flex flex-wrap gap-1">
                        {pending && <Flag tone="amber">{t('staff.pendingUpdate')}</Flag>}
                        {request.possibleDuplicateRef && (
                          <Flag tone="amber" icon={CopyPlus}>
                            {t('staff.flagDuplicate', { ref: request.possibleDuplicateRef })}
                          </Flag>
                        )}
                        {request.cancelRequested && isOpen(request) && (
                          <Flag tone="amber">{t('staff.flagCancel')}</Flag>
                        )}
                        {!request.verified && <Flag tone="slate">{t('staff.flagUnverified')}</Flag>}
                        {request.hasPhoto && (
                          <Flag tone="slate" icon={Camera}>
                            {t('staff.flagPhoto')}
                          </Flag>
                        )}
                      </span>
                    )}
                  </span>
                  <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-chart-2" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Flag({
  tone,
  icon: Icon,
  children,
}: {
  tone: 'amber' | 'slate';
  icon?: LucideIcon;
  children: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-sm font-medium ${
        tone === 'amber' ? 'bg-white text-chart' : 'bg-paper text-chart-2'
      }`}
    >
      {Icon && <Icon aria-hidden="true" className="size-4" />}
      {children}
    </span>
  );
}
