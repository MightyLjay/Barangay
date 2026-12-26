import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, House, LifeBuoy, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { BUTTON_MAIN } from '../components/Field';
import { ResidentPage } from '../components/ResidentPage';
import { HOME_PATH } from '../lib/showcase';

const PLACES = [
  { to: '/help', icon: LifeBuoy, label: 'home.requestHelp' },
  { to: '/safe', icon: ShieldCheck, label: 'home.imSafe' },
  { to: '/centers', icon: MapPin, label: 'home.evacuationCenters' },
  { to: '/hotlines', icon: Phone, label: 'home.hotlines' },
] as const;

/** A mistyped or outdated address: say so plainly and offer the ways on. */
export function NotFound() {
  const { t } = useTranslation();

  return (
    <ResidentPage title={t('notFound.title')} intro={t('notFound.body')} form>
      <div className="flex flex-col gap-6">
        <Link to={HOME_PATH} className={BUTTON_MAIN}>
          <House aria-hidden="true" className="size-6" />
          {t('notFound.home')}
        </Link>
        <ul className="flex flex-col divide-y divide-rule">
          {PLACES.map(({ to, icon: Icon, label }) => (
            <li key={to}>
              <Link
                to={to}
                className="flex min-h-18 items-center gap-4 rounded-md text-xl font-semibold transition-colors duration-150 hover:bg-wash"
              >
                <Icon aria-hidden="true" className="size-8 shrink-0" strokeWidth={2} />
                <span className="flex-1">{t(label)}</span>
                <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ResidentPage>
  );
}
