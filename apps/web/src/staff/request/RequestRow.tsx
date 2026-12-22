import { memo } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Camera, ChevronRight, CopyPlus, type LucideIcon } from 'lucide-react';
import type { HelpRequestStatus, StaffHelpRequest } from '@barangay/shared';
import { HELP_TYPE_ICONS } from '../../components/HelpFields';
import { StatusBadge } from '../StatusBadge';

type Props = {
  request: StaffHelpRequest;
  open: boolean;
  /** Including updates still on this phone. */
  status: HelpRequestStatus;
  pending: boolean;
  barangay: string;
  /** "Waiting 12 min": worked out by the list, so a row is drawn again only when it changes. */
  since: string;
};

/** One request in the worklist. */
export const RequestRow = memo(function RequestRow({
  request,
  open,
  status,
  pending,
  barangay,
  since,
}: Props) {
  const { t } = useTranslation();
  const Icon = HELP_TYPE_ICONS[request.type];
  const cancelRequested = request.cancelRequested && open;
  return (
    <li>
      <Link
        to={`/staff/requests/${request.id}`}
        className={`flex items-start gap-3 rounded-md border bg-white px-4 py-3 hover:bg-paper ${
          status === 'new' ? 'border-2 border-chart' : 'border-rule'
        }`}
      >
        <Icon aria-hidden="true" className="mt-1 size-7 shrink-0 text-chart" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-lg font-bold text-chart">{t(`help.type.${request.type}`)}</span>
            <span className="text-base text-chart-2">#{request.refCode}</span>
            <StatusBadge status={status} />
          </span>
          <span className="text-base text-chart">
            {t('staff.people', { count: request.peopleCount })} · {barangay}
            {request.landmark ? ` — ${request.landmark}` : ''}
          </span>
          <span className="text-sm text-chart-2">
            {since}
            {request.assignedToName
              ? ` · ${t('staff.assigned', { name: request.assignedToName })}`
              : ''}
          </span>
          {(pending ||
            request.possibleDuplicateRef ||
            cancelRequested ||
            !request.verified ||
            request.hasPhoto) && (
            <span className="flex flex-wrap gap-1">
              {pending && <Flag tone="amber">{t('staff.pendingUpdate')}</Flag>}
              {request.possibleDuplicateRef && (
                <Flag tone="amber" icon={CopyPlus}>
                  {t('staff.flagDuplicate', { ref: request.possibleDuplicateRef })}
                </Flag>
              )}
              {cancelRequested && <Flag tone="amber">{t('staff.flagCancel')}</Flag>}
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
