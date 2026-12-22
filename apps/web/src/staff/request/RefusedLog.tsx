import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import { formatPhone } from '../../lib/format';
import { discardStaffOp } from '../../lib/staff';
import type { PendingStaffOps } from '../hooks';
import { primaryButton, secondaryButton, usePause, useRefusal } from '../ui';

export type LoggedOp = PendingStaffOps['logs'][number];

/**
 * A phoned-in request the server would not take. This phone holds the only copy, so everything
 * that was written down stays readable until someone sends it again or throws it away.
 */
export function RefusedLog({ op, barangay }: { op: LoggedOp; barangay: string }) {
  const { t } = useTranslation();
  const refusal = useRefusal();
  const [confirming, setConfirming] = useState(false);
  const [paused, pause] = usePause();
  const { data } = op;

  const details: [string, string | null | undefined][] = [
    [t('staff.detailPeople'), t('staff.people', { count: data.peopleCount })],
    [t('staff.detailWhere'), [barangay, data.landmark].filter(Boolean).join(' — ')],
    [t('staff.reporterName'), data.reporterName],
    [t('staff.reporterPhone'), data.reporterPhone && formatPhone(data.reporterPhone)],
    [t('staff.detailNotes'), data.notes],
  ];

  return (
    <section
      aria-labelledby={`${op.opId}-title`}
      className="flex flex-col gap-3 rounded-md border-2 border-chart bg-white px-4 py-3"
    >
      <div role="status" className="flex items-start gap-3">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-chart" />
        <p className="min-w-0 text-base text-chart">
          <strong>{t('staff.refusedLog.title')}</strong> {refusal(op.reason)}
        </p>
      </div>
      <div>
        <h3 id={`${op.opId}-title`} className="text-lg font-bold text-chart">
          {t(`help.type.${data.type}`)}
        </h3>
        <dl className="text-base text-chart">
          {details.map(
            ([term, value]) =>
              value && (
                <div key={term} className="flex flex-wrap gap-x-2">
                  <dt className="text-chart-2">{term}:</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </div>
      {confirming ? (
        <div className="flex flex-col gap-2">
          <p className="text-base font-semibold text-chart">
            {t('staff.refusedLog.discardConfirm')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-disabled={paused}
              onClick={() => {
                if (!paused) void discardStaffOp(op.opId);
              }}
              className={primaryButton}
            >
              {t('staff.refusedLog.discardYes')}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
              {t('staff.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Link
            to="/staff/new"
            state={
              { again: { opId: op.opId, data, reason: op.reason } } satisfies { again: SendAgain }
            }
            className={primaryButton}
          >
            {t('staff.refusedLog.edit')}
          </Link>
          <button
            type="button"
            onClick={() => {
              pause();
              setConfirming(true);
            }}
            className={secondaryButton}
          >
            {t('staff.refusedLog.discard')}
          </button>
        </div>
      )}
    </section>
  );
}

/** What the "Log a request" form starts from when a refused request is corrected. */
export type SendAgain = Pick<LoggedOp, 'opId' | 'data' | 'reason'>;
