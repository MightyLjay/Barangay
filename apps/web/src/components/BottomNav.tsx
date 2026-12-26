import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { House, MapPin, Phone, PhoneCall, UserRound, type LucideIcon } from 'lucide-react';
import { HOME_PATH } from '../lib/showcase';

const itemClass =
  'flex h-full min-w-0 flex-col items-center justify-center gap-1 rounded-md text-xs font-semibold';

/**
 * The resident's menu on phones and tablets, always under the thumb, with 911 raised in the middle
 * of it. Laptops have the same places in the header.
 */
export function BottomNav() {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('nav.main')}
      className="sticky bottom-0 z-30 border-t border-rule bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid h-18 max-w-xl grid-cols-5 px-1">
        <Item to={HOME_PATH} end icon={House} label={t('nav.home')} />
        <Item to="/centers" icon={MapPin} label={t('nav.centers')} />
        <li>
          <a
            href="tel:911"
            aria-label={t('emergency.callAria')}
            className={`${itemClass} justify-end pb-2.5 text-help`}
          >
            <span className="-mt-8 flex size-14 items-center justify-center rounded-full bg-help text-white ring-[5px] ring-white">
              <PhoneCall aria-hidden="true" className="size-6" strokeWidth={2.25} />
            </span>
            911
          </a>
        </li>
        <Item to="/hotlines" icon={Phone} label={t('nav.hotlines')} />
        <Item to="/me" icon={UserRound} label={t('nav.me')} />
      </ul>
    </nav>
  );
}

function Item({
  to,
  end,
  icon: Icon,
  label,
}: {
  to: string;
  end?: boolean;
  icon: LucideIcon;
  label: string;
}) {
  return (
    <li>
      <NavLink
        to={to}
        end={end}
        className={({ isActive }) => `${itemClass} ${isActive ? 'text-safe' : 'text-ink'}`}
      >
        {({ isActive }) => (
          <>
            <Icon aria-hidden="true" className="size-6" strokeWidth={isActive ? 2.75 : 2} />
            <span className={isActive ? 'font-bold underline decoration-2 underline-offset-4' : ''}>
              {label}
            </span>
          </>
        )}
      </NavLink>
    </li>
  );
}

/** While asking for help there is no menu to get lost in: only the way to call. */
export function DangerBar() {
  const { t } = useTranslation();
  return (
    <a
      href="tel:911"
      className="flex min-h-14 items-center justify-center gap-2.5 rounded-md px-4 text-base font-semibold text-help"
    >
      <Phone aria-hidden="true" className="size-6 shrink-0" strokeWidth={2.25} />
      {t('help.dangerCall')}
    </a>
  );
}

/** The same places in the laptop's header. */
export function HeaderNav() {
  const { t } = useTranslation();
  const items = [
    { to: HOME_PATH, label: t('nav.home'), end: true },
    { to: '/centers', label: t('home.evacuationCenters'), short: t('nav.centers') },
    { to: '/hotlines', label: t('home.hotlines') },
    { to: '/me', label: t('nav.myInfo') },
  ];
  return (
    <nav aria-label={t('nav.main')} className="hidden lg:block">
      <ul className="flex items-center gap-1">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-11 items-center rounded-full px-2.5 text-base whitespace-nowrap transition-colors duration-150 xl:px-4 ${
                  isActive ? 'bg-safe-wash font-semibold text-safe' : 'hover:bg-wash'
                }`
              }
            >
              {item.short ? (
                <>
                  <span className="xl:hidden">{item.short}</span>
                  <span className="max-xl:hidden">{item.label}</span>
                </>
              ) : (
                item.label
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
