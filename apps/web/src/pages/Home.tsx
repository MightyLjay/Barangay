import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import {
  ChevronRight,
  CircleCheck,
  LifeBuoy,
  Phone,
  School,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { Alert } from '../components/Alert';
import { ActionCard } from '../components/ActionCard';
import { AlertTrack } from '../components/AlertTrack';
import { CentersTable, HotlinesTable } from '../components/HomePanels';
import { PrivacyChanged } from '../components/PrivacyChanged';
import { ServiceList, ServiceRow } from '../components/ServiceList';
import { useHomeHelpRequests } from '../hooks/useHelpRequests';

/**
 * Home reads like the latest bulletin for the resident's barangay, top to bottom:
 * 1. The bulletin band: the emergency, its alerts plotted as a dated track, the newest open.
 * 2. Requests for help still open on this phone, or just refused or lost, if any.
 * 3. Request Help (solid red, the only one) beside I'm Safe (ink outline).
 * 4. A changed privacy notice to read again, if any (below the actions, never above them).
 * 5. Laptops: the centers and hotlines tables side by side. Phones: links to those screens.
 */
export function Home() {
  const { t } = useTranslation();
  const removed = (useLocation().state as { removed?: boolean } | null)?.removed;
  const openRequests = useHomeHelpRequests();

  return (
    <>
      {/* Phones: the two actions first, as tiles, so Request Help is on the first screen even on a
          small phone in Tagalog. Wider screens show the bulletin first and the cards below it. */}
      <section
        aria-labelledby="home-need-phone"
        className="mx-auto grid w-full max-w-xl grid-cols-2 gap-2 px-4 pt-4 pb-4 md:hidden"
      >
        <h2 id="home-need-phone" className="sr-only">
          {t('home.needHeading')}
        </h2>
        <ActionCard
          compact
          to="/help"
          tone="help"
          icon={LifeBuoy}
          title={t('home.requestHelp')}
          description={t('home.requestHelpHint')}
        />
        <ActionCard
          compact
          to="/safe"
          tone="safe"
          icon={ShieldCheck}
          title={t('home.imSafe')}
          description={t('home.imSafeHint')}
        />
      </section>
      <AlertTrack />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-4 pt-5 pb-8 lg:max-w-6xl lg:gap-12 lg:px-8 lg:py-10">
        {removed && (
          <Alert tone="success" icon={CircleCheck}>
            {t('profile.removed')}
          </Alert>
        )}

        {openRequests.length > 0 && (
          <section className="flex flex-col gap-2" aria-label={t('help.openHeading')}>
            {openRequests.map((request) => (
              <Link
                key={request.id}
                to={`/help/${request.id}`}
                className="flex min-h-16 items-center gap-3 rounded-md border-2 border-help bg-white px-4 py-3 transition-colors duration-150 ease-out hover:bg-red-50"
              >
                <LifeBuoy aria-hidden="true" className="size-6 shrink-0 text-help" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base font-bold text-chart">
                    {t('help.openTitle', { type: t(`help.type.${request.type}`) })}
                    {request.refCode ? ` · ${t('help.ref', { ref: request.refCode })}` : ''}
                  </span>
                  <span className="text-base text-chart-2">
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
                <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-help" />
              </Link>
            ))}
          </section>
        )}

        <PrivacyChanged className="md:hidden" />
        <section aria-labelledby="home-need" className="hidden flex-col gap-4 md:flex">
          <h2 id="home-need" className="font-display text-3xl leading-none uppercase">
            {t('home.needHeading')}
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <ActionCard
              to="/help"
              tone="help"
              icon={LifeBuoy}
              title={t('home.requestHelp')}
              description={t('home.requestHelpHint')}
            />
            <ActionCard
              to="/safe"
              tone="safe"
              icon={ShieldCheck}
              title={t('home.imSafe')}
              description={t('home.imSafeHint')}
            />
          </div>
          <PrivacyChanged />
        </section>

        <div className="lg:hidden">
          <ServiceList title={t('home.infoHeading')}>
            <ServiceRow
              to="/centers"
              icon={School}
              title={t('home.evacuationCenters')}
              description={t('home.evacuationCentersHint')}
            />
            <ServiceRow
              to="/hotlines"
              icon={Phone}
              title={t('home.hotlines')}
              description={t('home.hotlinesHint')}
            />
            <ServiceRow
              to="/me"
              icon={UserRound}
              title={t('nav.myInfo')}
              description={t('nav.myInfoHint')}
            />
          </ServiceList>
        </div>

        <div className="hidden gap-12 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <CentersTable />
          <HotlinesTable />
        </div>
      </div>
    </>
  );
}
