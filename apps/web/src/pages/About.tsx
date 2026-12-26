import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  LifeBuoy,
  Megaphone,
  School,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { LINK } from '../components/Field';
import { ResidentPage } from '../components/ResidentPage';
import { useReference } from '../hooks/useReference';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-heading">{title}</h3>
      {children}
    </section>
  );
}

function Feature({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-4 border-b border-rule py-4 first:pt-1">
      <Icon aria-hidden="true" className="size-8 shrink-0 text-safe" strokeWidth={2} />
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

const GLANCE = ['offline', 'size', 'languages', 'sms', 'load'] as const;

/** What the service is and how it works — for residents, LGU staff, and anyone evaluating it. */
export function About() {
  const { t } = useTranslation();
  const { meta } = useReference();
  const org = meta?.org.name ?? t('privacy.yourLgu');

  return (
    <ResidentPage title={t('about.title')} intro={t('about.intro', { org, app: t('app.name') })}>
      <div className="flex max-w-3xl flex-col gap-10">
        <div className="flex flex-col gap-10 text-base leading-relaxed">
          <section className="flex flex-col gap-3">
            <h3 className="text-heading">{t('about.residentsHeading')}</h3>
            <ul>
              <Feature icon={LifeBuoy}>{t('about.residentsHelp')}</Feature>
              <Feature icon={ShieldCheck}>{t('about.residentsSafe')}</Feature>
              <Feature icon={School}>{t('about.residentsCenters')}</Feature>
              <Feature icon={Megaphone}>{t('about.residentsAlerts')}</Feature>
            </ul>
          </section>

          <Section title={t('about.offlineHeading')}>
            <p>{t('about.offline')}</p>
          </Section>

          <Section title={t('about.smsHeading')}>
            <p>{t('about.sms')}</p>
          </Section>

          <Section title={t('about.staffHeading')}>
            <p>{t('about.staff')}</p>
          </Section>

          <Section title={t('about.privacyHeading')}>
            <p>{t('about.privacy')}</p>
            <Link to="/privacy" className={LINK}>
              {t('about.privacyLink')}
              <ArrowRight aria-hidden="true" className="size-5" />
            </Link>
          </Section>

          <Section title={t('about.builtHeading')}>
            <p>{t('about.built')}</p>
          </Section>
        </div>

        <section aria-labelledby="glance" className="flex flex-col gap-4 rounded-md bg-wash p-6">
          <h3 id="glance" className="text-heading">
            {t('about.glanceHeading')}
          </h3>
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {GLANCE.map((item) => (
              <div key={item} className="flex flex-col-reverse justify-end gap-0.5">
                <dt className="text-sm text-ink-2">{t(`about.glance.${item}`)}</dt>
                <dd className="text-xl leading-tight font-bold">
                  {t(`about.glance.${item}Value`)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </ResidentPage>
  );
}
