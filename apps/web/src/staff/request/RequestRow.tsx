import { memo } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Camera, CopyPlus, type LucideIcon } from 'lucide-react';
import type { HelpRequestStatus, StaffHelpRequest } from '@barangay/shared';
import { HELP_TYPE_ICONS } from '../../components/HelpFields';
import { STATUS_PAINT, StatusBadge } from '../StatusBadge';

type Props = {
  request: StaffHelpRequest;
  open: boolean;
  /** Including updates still on this phone. */
  status: HelpRequestStatus;
  pending: boolean;
  barangay: string;
  /** "Waiting 12 min": worked out by the list, so a row is drawn again only when it changes. */
  since: string;
  /** It stands in a list of requests with this status. */
  listed?: boolean;
};

/** One request in the worklist. */
export const RequestRow = memo(function RequestRow({
  request,
  open,
  status,
  pending,
  barangay,
  since,
  listed = false,
}: Props) {
  const { t } = useTranslation();
  const Icon = HELP_TYPE_ICONS[request.type];
  const cancelRequested = request.cancelRequested && open;
  const maybeDouble = open && request.possibleDuplicateRef;
  return (
    <li>
      <Link
        to={`/staff/requests/${request.id}`}
        className="flex h-full items-start gap-3.5 rounded-md bg-white px-4 py-4 -outline-offset-4 transition-colors duration-150 hover:bg-safe-wash focus-visible:shadow-none max-[18.7rem]:gap-2.5 max-[18.7rem]:px-3"
      >
        <span
          className={`flex size-12 shrink-0 items-center justify-center rounded-full max-[18.7rem]:size-9 ${STATUS_PAINT[status]}`}
        >
          <Icon aria-hidden="true" className="size-7 max-[18.7rem]:size-6" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-xl leading-tight font-bold tracking-[-0.01em] max-tiny:text-lg">
              {t(`help.type.${request.type}`)}
            </span>
            <span className="text-base text-ink-2">#{request.refCode}</span>
            {/* In a list by status, its heading says it; a screen reader hears it here as well. */}
            <span className={listed ? 'sr-only' : ''}>
              <StatusBadge status={status} />
            </span>
          </span>
          {/* Some paste a link to a map: it breaks where it must instead of leaving the card. */}
          <span className="text-base leading-snug break-words">
            {t('staff.people', { count: request.peopleCount })} · {barangay}
            {request.landmark ? ` — ${request.landmark}` : ''}
          </span>
          <span className="text-sm text-ink-2">
            {since}
            {request.assignedToName
              ? ` · ${t('staff.assigned', { name: request.assignedToName })}`
              : ''}
          </span>
          {(pending || maybeDouble || cancelRequested || !request.verified || request.hasPhoto) && (
            <span className="mt-0.5 flex flex-wrap gap-1.5">
              {pending && <Flag tone="yellow">{t('staff.pendingUpdate')}</Flag>}
              {maybeDouble && (
                <Flag tone="yellow" icon={CopyPlus}>
                  {t('staff.flagDuplicate', { ref: request.possibleDuplicateRef })}
                </Flag>
              )}
              {cancelRequested && <Flag tone="yellow">{t('staff.flagCancel')}</Flag>}
              {!request.verified && <Flag tone="plain">{t('staff.flagUnverified')}</Flag>}
              {request.hasPhoto && (
                <Flag tone="plain" icon={Camera}>
                  {t('staff.flagPhoto')}
                </Flag>
              )}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}, sameRow);

/** Every read of the phone's copy makes new request objects, so compare what is in them. */
function sameRow(before: Props, after: Props): boolean {
  const { request: a, ...was } = before;
  const { request: b, ...is } = after;
  return sameValues(was, is) && sameValues(a, b);
}

function sameValues<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(b) as (keyof T)[];
  return keys.length === Object.keys(a).length && keys.every((key) => a[key] === b[key]);
}

function Flag({
  tone,
  icon: Icon,
  children,
}: {
  tone: 'yellow' | 'plain';
  icon?: LucideIcon;
  children: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ${
        tone === 'yellow' ? 'bg-signal-wash text-ink' : 'bg-wash text-ink-2'
      }`}
    >
      {Icon && <Icon aria-hidden="true" className="size-4" />}
      {children}
    </span>
  );
}
