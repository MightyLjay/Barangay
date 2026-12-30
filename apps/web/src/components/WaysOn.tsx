import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, LifeBuoy, MapPin, Phone, ShieldCheck } from 'lucide-react';

const PLACES = [
  { to: '/help', icon: LifeBuoy, label: 'home.requestHelp' },
  { to: '/safe', icon: ShieldCheck, label: 'home.imSafe' },
  { to: '/centers', icon: MapPin, label: 'home.evacuationCenters' },
  { to: '/hotlines', icon: Phone, label: 'home.hotlines' },
] as const;

/** For a screen with nothing to show: what someone who came here may be looking for, help first. */
export function WaysOn() {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col divide-y divide-rule">
      {PLACES.map(({ to, icon: Icon, label }) => (
        <li key={to}>
          <Link
            to={to}
            className="flex min-h-18 items-center gap-4 rounded-md text-xl font-semibold transition-colors duration-150 hover:bg-wash max-tiny:gap-3 max-tiny:text-lg"
          >
            <Icon aria-hidden="true" className="size-8 shrink-0" strokeWidth={2} />
            <span className="min-w-0 flex-1">{t(label)}</span>
            <ChevronRight aria-hidden="true" className="size-6 shrink-0 max-tiny:hidden" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
