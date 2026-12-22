import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  House,
  Info,
  LifeBuoy,
  Menu,
  Phone,
  School,
  ShieldCheck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { HOME_PATH } from '../lib/showcase';

const LINKS: { to: string; label: string; icon: LucideIcon; help?: boolean; end?: boolean }[] = [
  { to: HOME_PATH, label: 'nav.home', icon: House, end: true },
  { to: '/help', label: 'home.requestHelp', icon: LifeBuoy, help: true },
  { to: '/safe', label: 'home.imSafe', icon: ShieldCheck },
  { to: '/centers', label: 'home.evacuationCenters', icon: School },
  { to: '/hotlines', label: 'home.hotlines', icon: Phone },
  { to: '/me', label: 'nav.myInfo', icon: UserRound },
  { to: '/about', label: 'nav.about', icon: Info },
  { to: '/privacy', label: 'privacy.title', icon: FileText },
];

/** The masthead's menu button on phones and tablets (laptops have the white menu bar). */
export function PhoneMenuButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const Icon = open ? X : Menu;
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls="phone-menu"
      aria-label={t(open ? 'nav.closeMenu' : 'nav.openMenu')}
      onClick={onToggle}
      className="flex size-11 shrink-0 items-center justify-center rounded-md border border-white/40 text-white transition-colors duration-150 ease-out hover:bg-white/10 focus-visible:shadow-none focus-visible:outline-white lg:hidden"
    >
      <Icon aria-hidden="true" className="size-6" />
    </button>
  );
}

/**
 * The menu itself: a white panel under the masthead with the resident screens as ruled rows,
 * Request Help in its red. It closes on a choice, on Escape and on a new screen.
 */
export function PhoneMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const panel = useRef<HTMLElement>(null);

  // A new screen closes it (Back, or a link elsewhere on the page).
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    onClose();
  }, [pathname, onClose]);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      onClose();
      document.querySelector<HTMLElement>('[aria-controls="phone-menu"]')?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <nav
      ref={panel}
      id="phone-menu"
      aria-label={t('nav.main')}
      className="border-b-2 border-chart bg-white lg:hidden"
    >
      <ul className="mx-auto w-full max-w-xl divide-y divide-rule px-4">
        {LINKS.map(({ to, label, icon: Icon, help, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex min-h-14 items-center gap-3 text-lg font-semibold ${
                  help ? 'text-help' : 'text-chart'
                } ${isActive ? 'underline decoration-[3px] underline-offset-[6px]' : ''}`
              }
            >
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-md text-white ${
                  help ? 'bg-help' : 'bg-chart'
                }`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
              {t(label as 'nav.home')}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
