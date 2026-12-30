import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { ChevronRight, CircleCheck, LifeBuoy } from 'lucide-react';
import { Alert } from '../components/Alert';
import { AlertList, AlertStrip } from '../components/HomeAlerts';
import { HomeCenters } from '../components/HomeCenters';
import { HomeCourt } from '../components/HomeCourt';
import { PrivacyChanged } from '../components/PrivacyChanged';
import { useHomeHelpRequests } from '../hooks/useHelpRequests';
import { useReference } from '../hooks/useReference';

/**
 * Home is one painted court that fills the screen: Request help and I'm safe are its two halves,
 * the signal is in the center circle, and the newest alert runs along the bottom. Whoever already
 * asked for help sees how that is going there too.
 */
export function Home() {
  const { t } = useTranslation();
  const { meta } = useReference();
  const removed = (useLocation().state as { removed?: boolean } | null)?.removed;

  return (
    <div className="flex flex-1 flex-col">
      <HomeCourt incident={meta?.incident ?? null} />
      {removed && (
        <div className="bg-safe-wash">
          <Alert tone="success" icon={CircleCheck}>
            {t('profile.removed')}
          </Alert>
        </div>
      )}
      <OpenRequests />
      <div className="grid grid-cols-1 lg:min-h-48 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <AlertStrip />
        <HomeCenters />
      </div>
    </div>
  );
}

/**
 * Under Home's first screen, for whoever scrolls: every alert. The frame puts it there (Layout), so
 * the court can fill the first screen whatever strips are above it.
 */
export function HomeBelow() {
  return (
    <>
      <PrivacyChanged />
      <AlertList />
    </>
  );
}

/** Requests for help still open on this phone, or just refused or lost, if any. */
function OpenRequests() {
  const { t } = useTranslation();
  const requests = useHomeHelpRequests();
  if (requests.length === 0) return null;
  return (
    <section aria-label={t('help.openHeading')} className="flex flex-col divide-y-2 divide-rule">
      {requests.map((request) => (
        <Link
          key={request.id}
          to={`/help/${request.id}`}
          className="flex min-h-18 items-center gap-3.5 bg-white px-5 py-3 -outline-offset-4 transition-colors duration-150 hover:bg-wash focus-visible:shadow-none sm:px-6 lg:px-14 lg:py-4"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-help text-white">
            <LifeBuoy aria-hidden="true" className="size-6" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-base leading-snug font-bold">
              {t('help.openTitle', { type: t(`help.type.${request.type}`) })}
              {request.refCode ? ` · ${t('help.ref', { ref: request.refCode })}` : ''}
            </span>{' '}
            <span className="text-base leading-snug text-ink-2">
              {request.lostAt
                ? t('help.state.lost')
                : request.delivery === 'rejected'
                  ? `${t('help.state.rejected')}. ${t('help.rejectedExplain')}`
                  : request.cancelRequested
                    ? t('help.state.cancelling')
                    : request.delivery === 'queued'
                      ? t('help.state.queued')
                      : t(`help.status.${request.status}`)}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
        </Link>
      ))}
    </section>
  );
}
