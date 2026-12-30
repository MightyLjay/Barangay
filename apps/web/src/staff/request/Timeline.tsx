import { useTranslation } from 'react-i18next';
import type { HelpRequestEvent } from '@barangay/shared';
import type { StaffTimeline } from '../../lib/db';
import { formatRelativeTime } from '../../lib/format';
import { LoadFailed, Loading } from '../ui';

/** Everything that happened to a request, who did it and when; the last copy seen when offline. */
export function Timeline({
  timeline,
  online,
  problem,
  time,
}: {
  timeline: StaffTimeline | undefined;
  online: boolean;
  /** Why it could not load, when it could not. */
  problem: unknown;
  time: (iso: string) => string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-heading">{t('staff.timelineHeading')}</h3>
      {timeline ? (
        <>
          {!online && (
            <p className="text-sm text-ink-2">
              {t('staff.timelineOffline', {
                time: formatRelativeTime(timeline.fetchedAt, i18n.language),
              })}
            </p>
          )}
          <ol className="flex flex-col">
            {timeline.events.map((event) => (
              <li key={event.id} className="flex flex-col gap-0.5 border-b border-rule py-3">
                <span className="text-base font-semibold">
                  <EventLabel event={event} />
                </span>
                {event.note && event.kind !== 'merged' && event.kind !== 'merged_in' && (
                  <span className="text-base break-words">“{event.note}”</span>
                )}
                <span className="text-sm text-ink-2 tabular-nums">
                  {time(event.at)} ·{' '}
                  {event.actor === 'staff'
                    ? (event.actorName ?? '—')
                    : event.actor === 'resident'
                      ? t('staff.actorResident')
                      : t('staff.actorSystem')}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : !online ? (
        <p className="text-base text-ink-2">{t('staff.timelineNone')}</p>
      ) : problem == null ? (
        <Loading />
      ) : (
        <LoadFailed error={problem} />
      )}
    </section>
  );
}

function EventLabel({ event }: { event: HelpRequestEvent }) {
  const { t } = useTranslation();
  const status = event.toStatus ? t(`staff.status.${event.toStatus}`) : '';
  switch (event.kind) {
    case 'created':
      return t('staff.event.created');
    case 'status':
      return t('staff.event.status', { status });
    case 'note':
      return t('staff.event.note');
    case 'merged':
      return t('staff.event.merged', { ref: event.note ?? '' });
    case 'merged_in':
      return t('staff.event.merged_in', { ref: event.note ?? '' });
    case 'not_duplicate':
      return t('staff.event.not_duplicate');
    case 'cancel_requested':
      return t('staff.event.cancel_requested');
    case 'status_superseded':
      return t('staff.event.status_superseded', { status });
    default:
      return event.kind;
  }
}
