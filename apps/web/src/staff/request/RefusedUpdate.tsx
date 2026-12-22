import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { discardStaffOp } from '../../lib/staff';
import type { PendingStaffOps } from '../hooks';
import { secondaryButton, useRefusal } from '../ui';

/** A status or note the server would not take: which request, why, and what was written. */
export function RefusedUpdate({
  op,
  refCode,
}: {
  op: PendingStaffOps['events'][number];
  /** Unknown when the request is no longer on this phone. */
  refCode?: number;
}) {
  const { t } = useTranslation();
  const refusal = useRefusal();
  return (
    <Alert
      tone="warning"
      icon={TriangleAlert}
      actions={
        <button
          type="button"
          onClick={() => void discardStaffOp(op.opId)}
          className={`${secondaryButton} min-h-11 px-3`}
        >
          {t('staff.gotIt')}
        </button>
      }
    >
      {refCode && `#${refCode}: `}
      {t('staff.rejectedUpdate', { reason: refusal(op.reason) })}
      {op.data.note && ` “${op.data.note}”`}
    </Alert>
  );
}
