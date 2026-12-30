import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import type { AuditLogEntry } from '@barangay/shared';
import { useReference } from '../../hooks/useReference';
import { AUDIT_PAGE_SIZE, fetchAuditLog, fetchBarangays, fetchFacilities } from '../../lib/admin';
import { formatClock, formatLongDay, sameDay } from '../../lib/format';
import { LoadProblem, LoadState, PageTitle, secondaryButton, useServerData } from '../ui';
import { auditAction, auditChanges, auditSubject, type AuditNames } from './auditWords';

/**
 * Who changed what, newest first (Data Privacy Act: accountability). Read-only — nobody, admins
 * included, can edit or delete entries from the app.
 */
export default function ManageAudit() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { barangays, facilities } = useReference();
  // The lists on this device leave archived places out; the log still names them.
  const allBarangays = useServerData(fetchBarangays, []).data ?? [];
  const allCenters = useServerData(fetchFacilities, []).data ?? [];
  const first = useServerData(() => fetchAuditLog(), []);
  const [older, setOlder] = useState<AuditLogEntry[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const entries = [...(first.data ?? []), ...older];
  const names: AuditNames = {
    barangays: new Map([...barangays, ...allBarangays].map((b) => [b.id, b.name])),
    centers: new Map([...facilities, ...allCenters].map((f) => [f.id, f.name])),
  };
  const days: AuditLogEntry[][] = [];
  for (const entry of entries) {
    const day = days.at(-1);
    if (day && sameDay(Date.parse(day[0]!.createdAt), Date.parse(entry.createdAt))) day.push(entry);
    else days.push([entry]);
  }

  async function loadOlder() {
    const last = entries.at(-1);
    if (!last) return;
    setBusy(true);
    setError(null);
    try {
      const page = await fetchAuditLog(last.id);
      setOlder((current) => [...current, ...page]);
      if (page.length < AUDIT_PAGE_SIZE) setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const more = !done && (first.data?.length ?? 0) >= AUDIT_PAGE_SIZE;
  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.auditTitle')}
        hint={t('manage.auditLongHint')}
      />
      <LoadState from={first} />
      {error != null && <LoadProblem error={error} onRetry={() => void loadOlder()} />}
      {days.map((day) => (
        <section key={day[0]!.id} className="flex flex-col gap-2">
          <h3 className="text-lg font-semibold">{formatLongDay(day[0]!.createdAt, language)}</h3>
          <ol className="divide-y divide-rule rounded-md bg-white">
            {day.map((entry) => (
              <Entry key={entry.id} entry={entry} names={names} />
            ))}
          </ol>
        </section>
      ))}
      {more && (
        <button
          type="button"
          onClick={() => void loadOlder()}
          disabled={busy}
          className={`${secondaryButton} self-start`}
        >
          {t('manage.auditOlder')}
        </button>
      )}
    </div>
  );
}

function Entry({ entry, names }: { entry: AuditLogEntry; names: AuditNames }) {
  const { t, i18n } = useTranslation();
  const subject = auditSubject(entry, names);
  const changes = auditChanges(entry, names, t, i18n.language);
  // Who removed their information is known only by number, and only the record says it.
  const about = entry.entityId !== null && entry.entityId !== entry.actorUserId;
  const hasRecord = about || entry.before != null || entry.after != null;
  return (
    <li className="grid gap-x-6 gap-y-0.5 px-5 py-3.5 lg:grid-cols-[5.5rem_12rem_minmax(0,1fr)]">
      {/* One small line over the entry on a phone, two columns of their own on a laptop. */}
      <p className="flex flex-wrap gap-x-2 text-sm text-ink-2 lg:contents lg:text-base">
        <span className="tabular-nums">{formatClock(entry.createdAt, i18n.language)}</span>
        <span className="min-w-0 break-words">{entry.actorName ?? t('staff.actorSystem')}</span>
      </p>
      <div className="flex min-w-0 flex-col gap-1 break-words">
        <p>
          <strong className="font-semibold">{auditAction(entry, t)}</strong>
          {subject && <span>: {subject}</span>}
        </p>
        {changes.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-sm">
            {changes.map(({ field, before, after }) => (
              <li key={field}>
                <span className="text-ink-2">{field}: </span>
                {before !== null && (
                  <>
                    {before}{' '}
                    <ArrowRight
                      role="img"
                      aria-label={t('manage.auditTo')}
                      className="inline size-4 align-[-0.15em] text-ink-2"
                    />{' '}
                  </>
                )}
                <span className="font-semibold">{after}</span>
              </li>
            ))}
          </ul>
        )}
        {entry.entityType === 'help_request' && entry.entityId && (
          <Link
            to={`/staff/requests/${entry.entityId}`}
            className="self-start text-sm font-semibold text-court underline"
          >
            {t('manage.auditOpenRequest')}
          </Link>
        )}
        {hasRecord && (
          <details className="text-sm">
            <summary className="w-fit cursor-pointer py-1 text-ink-2">
              {t('manage.auditRecord')}
            </summary>
            <pre className="mt-1 max-h-80 overflow-auto rounded-md bg-wash p-3 text-xs text-ink">
              {JSON.stringify(
                {
                  action: entry.action,
                  id: entry.entityId,
                  before: entry.before,
                  after: entry.after,
                },
                null,
                2,
              )}
            </pre>
          </details>
        )}
      </div>
    </li>
  );
}
