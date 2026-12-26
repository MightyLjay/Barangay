import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  CloudRainWind,
  Landmark,
  MapPinned,
  MessageSquareText,
  Phone,
  ScrollText,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { PageTitle } from '../ui';

/** Admin settings: everything residents see (centers, hotlines, the emergency banner) and who can sign in. */
export default function ManageHome() {
  const { t } = useTranslation();
  const items: { to: string; icon: LucideIcon; title: string; hint: string }[] = [
    {
      to: 'incident',
      icon: CloudRainWind,
      title: t('manage.incidentTitle'),
      hint: t('manage.incidentHint'),
    },
    {
      to: '/staff/centers',
      icon: Building2,
      title: t('centersAdmin.title'),
      hint: t('manage.centersHint'),
    },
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
      <ul className="grid gap-4 md:grid-cols-2 min-[112rem]:grid-cols-3">
        {items.map(({ to, icon: Icon, title, hint }) => (
          <li key={to}>
            <Link
              to={to}
              className="group flex h-full min-h-28 items-center gap-5 rounded-md bg-white p-5 transition-colors duration-150 hover:bg-safe hover:text-white lg:min-h-32 lg:p-6"
            >
              <Icon
                aria-hidden="true"
                className="size-10 shrink-0 text-safe group-hover:text-white"
                strokeWidth={1.75}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-heading">{title}</span>
                <span className="text-base text-ink-2 group-hover:text-white">{hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
