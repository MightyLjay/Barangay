import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ChevronRight,
  CloudRainWind,
  Landmark,
  MapPinned,
  MessageSquareText,
  Phone,
  ScrollText,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useReference } from '../../hooks/useReference';
import { PageTitle } from '../ui';

/**
 * Admin settings: what residents see (the emergency, hotlines) and who can sign in. The emergency
 * comes first, because it changes every phone. Centers have their own place in the menu.
 */
export default function ManageHome() {
  const { t } = useTranslation();
  const { meta } = useReference();
  const incident = meta?.incident ?? null;
  const items: { to: string; icon: LucideIcon; title: string; hint: string }[] = [
    {
      to: 'barangays',
      icon: MapPinned,
      title: t('manage.barangaysTitle'),
      hint: t('manage.barangaysHint'),
    },
    {
      to: 'hotlines',
      icon: Phone,
      title: t('manage.hotlinesTitle'),
      hint: t('manage.hotlinesHint'),
    },
    { to: 'users', icon: Users, title: t('manage.usersTitle'), hint: t('manage.usersHint') },
    { to: 'organization', icon: Landmark, title: t('manage.orgTitle'), hint: t('manage.orgHint') },
    {
      to: 'texts',
      icon: MessageSquareText,
      title: t('texts.logTitle'),
      hint: t('texts.manageHint'),
    },
    { to: 'audit', icon: ScrollText, title: t('manage.auditTitle'), hint: t('manage.auditHint') },
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t('manage.title')} hint={t('manage.hint')} />
      <Link
        to="incident"
        className={`group flex min-h-32 items-center gap-5 rounded-md p-5 transition-colors duration-150 lg:p-8 ${
          incident
            ? 'bg-signal text-ink hover:bg-ink hover:text-white'
            : 'bg-safe text-white hover:bg-safe-dark'
        }`}
      >
        <CloudRainWind
          aria-hidden="true"
          className="size-12 shrink-0 max-sm:hidden lg:size-16"
          strokeWidth={1.75}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-base font-semibold lg:text-lg">{t('manage.incidentTitle')}</span>
          <span className="text-screen">
            {incident
              ? `${t(`incident.type.${incident.type}`)}: ${incident.name}`
              : t('bulletin.none')}
          </span>
          <span className="text-base">{t('manage.incidentHint')}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-8 shrink-0" strokeWidth={2.25} />
      </Link>
      <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-md bg-white">
        {items.map(({ to, icon: Icon, title, hint }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex min-h-20 items-center gap-4 px-5 max-tiny:gap-2.5 max-tiny:px-3 py-3.5 -outline-offset-4 transition-colors duration-150 hover:bg-safe-wash lg:gap-6 lg:px-8"
            >
              <Icon aria-hidden="true" className="size-8 shrink-0 text-safe" strokeWidth={1.9} />
              <span className="grid min-w-0 flex-1 grid-cols-1 items-baseline gap-x-8 gap-y-0.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <span className="text-lg leading-snug font-bold max-tiny:text-base">{title}</span>
                <span className="text-base leading-snug text-ink-2">{hint}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-6 shrink-0 max-tiny:hidden" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
