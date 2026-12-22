import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CopyPlus } from 'lucide-react';
import { FieldError } from '../../components/Field';
import { ApiError } from '../../lib/api';
import { markNotDuplicate, mergeInto } from '../../lib/staff';
import { primaryButton, secondaryButton, useErrorMessage } from '../ui';

/**
 * "This may be the same emergency as #1002": a person decides, never the app. Merging needs the
 * server's current view of both requests, so it is online only.
 */
export function PossibleDuplicate({
  requestId,
  other,
  blocked = null,
}: {
  requestId: string;
  other: { id: string; ref: number };
  /** Why the buttons can't be used now, if they can't. */
  blocked?: string | null;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function runOnline(action: () => Promise<void>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      setActionError(
        code === 'target_closed'
          ? t('staff.mergeClosed', { ref: other.ref })
          : code === 'target_is_duplicate'
            ? t('staff.mergeMoved', { ref: other.ref })
            : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-md border-2 border-chart bg-white p-4">
      <h3 className="flex items-center gap-2 text-lg font-bold">
        <CopyPlus aria-hidden="true" className="size-5" />
        {t('staff.duplicateHeading')}
      </h3>
      <p className="text-base">{t('staff.duplicateText', { ref: other.ref })}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Link to={`/staff/requests/${other.id}`} className={`${secondaryButton} min-h-11 px-3`}>
          {t('staff.openOther', { ref: other.ref })}
        </Link>
        <button
          type="button"
          disabled={blocked !== null || busy}
          onClick={() => runOnline(() => mergeInto(requestId, other.id))}
          className={`${primaryButton} min-h-11 px-3`}
        >
          {t('staff.merge', { ref: other.ref })}
        </button>
        <button
          type="button"
          disabled={blocked !== null || busy}
          onClick={() => runOnline(() => markNotDuplicate(requestId))}
          className={`${secondaryButton} min-h-11 border-rule px-3`}
        >
          {t('staff.notDuplicate')}
        </button>
      </div>
      {blocked !== null ? (
        <p className="text-sm text-chart-2">{blocked}</p>
      ) : (
        actionError && <FieldError>{actionError}</FieldError>
      )}
    </section>
  );
}
