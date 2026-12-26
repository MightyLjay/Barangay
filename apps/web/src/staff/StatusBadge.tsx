import { useTranslation } from 'react-i18next';
import type { HelpRequestStatus } from '@barangay/shared';

// Yellow while nobody has taken it, then green, stronger as help comes closer; closed ones are
// plain. The label always says the status, so color is never the only way to read it. Red stays
// for asking for help and 911.
export const STATUS_PAINT: Record<HelpRequestStatus, string> = {
  new: 'bg-signal text-ink',
  acknowledged: 'bg-safe-wash text-safe-dark',
  en_route: 'bg-safe text-white',
  resolved: 'border-2 border-safe bg-white text-safe-dark',
  cancelled: 'bg-rule/60 text-ink-2',
};

export function StatusBadge({ status }: { status: HelpRequestStatus }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded-full px-3 text-sm leading-none font-semibold whitespace-nowrap ${STATUS_PAINT[status]}`}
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
