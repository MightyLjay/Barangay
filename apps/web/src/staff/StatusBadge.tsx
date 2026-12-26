import { useTranslation } from 'react-i18next';
import type { HelpRequestStatus } from '@barangay/shared';

// The bulletin's one-hue ramp, darker the more it needs someone (apps/web/DESIGN.md: "ramp, not
// rainbow"): new is the darkest sea, then acknowledged, then on the way; closed ones are paper.
// The label always says the status, so color is never the only way to read it. Red stays for
// Request Help and 911.
const STYLES: Record<HelpRequestStatus, string> = {
  new: 'bg-signal-3 text-white',
  acknowledged: 'bg-signal-2 text-white',
  en_route: 'bg-signal-1 text-ink',
  resolved: 'border border-ink-2/60 bg-white text-ink',
  cancelled: 'border border-rule bg-wash text-ink-2',
};

export function StatusBadge({ status }: { status: HelpRequestStatus }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded-[4px] px-2 pt-px font-bold text-base leading-none whitespace-nowrap ${STYLES[status]}`}
    >
      {t(`staff.status.${status}`)}
    </span>
  );
}

const RANK: Record<HelpRequestStatus, number> = {
  new: 0,
  acknowledged: 1,
  en_route: 2,
  resolved: 3,
  cancelled: 3,
};

/** The status after this phone's unsent updates are applied (status only moves forward). */
export function effectiveStatus(
  server: HelpRequestStatus,
  pending: (HelpRequestStatus | null)[],
): HelpRequestStatus {
  let status = server;
  for (const next of pending) {
    if (!next || status === 'resolved' || status === 'cancelled') continue;
    if (next === 'cancelled' || RANK[next] > RANK[status]) status = next;
  }
  return status;
}

export { RANK as STATUS_RANK };
