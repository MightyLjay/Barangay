import { Link, matchPath, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { House, MapPin, Phone, PhoneCall, UserRound, type LucideIcon } from 'lucide-react';
import { HOME_PATH } from '../lib/showcase';

const itemClass =
  'flex h-full min-w-0 flex-col items-center justify-center gap-1 rounded-md text-xs font-semibold low:flex-row low:gap-2 max-[18.7rem]:text-[0.67rem] max-tiny:text-[0.58rem]';

/**
 * Is this place where the person is? Someone new who opens "Me" registers first (/setup), and that
 * still counts as "Me": the menu always shows where they are.
 */
function useIsCurrent(to: string, end = false) {
  const { pathname, search } = useLocation();
  if (to === '/me' && pathname === '/setup') {
    return new URLSearchParams(search).get('next') === '/me';
  }
  return matchPath({ path: to, end }, pathname) !== null;
}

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
      <ul className="mx-auto grid h-18 max-w-xl grid-cols-5 low:h-13 px-1">
        <Item to={HOME_PATH} end icon={House} label={t('nav.home')} />
        <Item to="/centers" icon={MapPin} label={t('nav.centers')} />
        <li>
          <a
            href="tel:911"
            aria-label={t('emergency.callAria')}
            className={`${itemClass} justify-end pb-2.5 text-help low:justify-center low:pb-0`}
          >
            <span className="-mt-8 flex size-14 items-center justify-center rounded-full bg-help text-white ring-[5px] ring-white low:mt-0 low:size-10 low:ring-0">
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
  const current = useIsCurrent(to, end);
  return (
    <li>
      <Link
        to={to}
        aria-current={current ? 'page' : undefined}
        className={`${itemClass} ${current ? 'text-safe' : 'text-ink'}`}
      >
        <Icon aria-hidden="true" className="size-6" strokeWidth={current ? 2.75 : 2} />
        <span className={current ? 'font-bold underline decoration-2 underline-offset-4' : ''}>
          {label}
        </span>
      </Link>
    </li>
  );
}

/** While asking for help there is no menu to get lost in: only the way to call. */
export function DangerBar() {
  const { t } = useTranslation();
  return (
    <a
      href="tel:911"
      className="flex min-h-14 items-center justify-center gap-2.5 low:min-h-11 rounded-md px-4 text-base font-semibold text-help"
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
          <HeaderItem key={item.to} {...item} />
        ))}
      </ul>
    </nav>
  );
}

function HeaderItem({
  to,
  end,
  label,
  short,
}: {
  to: string;
  end?: boolean;
  label: string;
  /** For narrower laptops, where the full label doesn't fit. */
  short?: string;
}) {
  const current = useIsCurrent(to, end);
  return (
    <li>
      <Link
        to={to}
        aria-current={current ? 'page' : undefined}
        // Wider only from 1536 px: on a 1280 to 1440 px laptop the Tagalog words need the room, and
        // so does the scroll bar.
        className={`flex min-h-11 items-center rounded-full px-2.5 text-base whitespace-nowrap transition-colors duration-150 2xl:px-4 ${
          current ? 'bg-safe-wash font-semibold text-safe' : 'hover:bg-wash'
        }`}
      >
        {short ? (
          <>
            <span className="xl:hidden">{short}</span>
            <span className="max-xl:hidden">{label}</span>
          </>
        ) : (
          label
        )}
      </Link>
    </li>
  );
}
