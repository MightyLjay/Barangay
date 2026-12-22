import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigationType } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LifeBuoy, Phone } from 'lucide-react';
import { BulletinContext, LABEL } from './bulletin';
import { ConnectivityBanner } from './ConnectivityBanner';
import { DemoBanner } from './DemoBanner';
import { LanguageSwitcher } from './LanguageSwitcher';
import { PwaStatus } from './PwaStatus';
import { PendingBanner } from './PendingBanner';
import { PhoneMenu, PhoneMenuButton } from './PhoneMenu';
import { SiteFooter } from './SiteFooter';
import { useReference } from '../hooks/useReference';
import { HOME_PATH } from '../lib/showcase';

// The resident site's main menu, shown on laptop-sized screens. On phones, Home is the menu.
const NAV = [
  { to: HOME_PATH, label: 'nav.home', end: true },
  { to: '/help', label: 'home.requestHelp', help: true },
  { to: '/safe', label: 'home.imSafe' },
  { to: '/centers', label: 'home.evacuationCenters' },
  { to: '/hotlines', label: 'home.hotlines' },
  { to: '/me', label: 'nav.myInfo' },
] as const;

/**
 * Frame for every screen: masthead, status notices, content, footer, and 911 always in reach (a
 * fixed strip on phones and tablets, a button in the masthead on laptops). Resident screens wear
 * the "Typhoon Bulletin" look (apps/web/DESIGN.md); staff screens keep the navy look until they
 * move too, so no screen mixes the two.
 */
export function Layout() {
  const { pathname } = useLocation();

  // A new screen opens at the top, not wherever the last one was scrolled to (Back keeps the
  // browser's own restore). Only the path counts, so changing a filter doesn't jump the page.
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
    // eslint-disable-next-line react/exhaustive-effect-dependencies -- the path is the trigger
  }, [pathname, navigationType]);

  return pathname.startsWith('/staff') ? <StaffFrame pathname={pathname} /> : <ResidentFrame />;
}

function Notices({ className }: { className: string }) {
  return (
    <div className={`mx-auto flex w-full flex-col empty:hidden ${className}`}>
      <ConnectivityBanner />
      <PendingBanner />
      <PwaStatus />
    </div>
  );
}

// ── Residents ──────────────────────────────────────────────────────────────────────────────

/** Underlined tab style; Request Help keeps its red in the menu too. */
function residentNavClass(active: boolean, help: boolean): string {
  const base =
    'flex min-h-14 items-center gap-2 border-b-[3px] px-2.5 pt-[3px] text-base font-semibold transition-colors duration-150 ease-out xl:px-3';
  if (help)
    return `${base} text-help ${active ? 'border-help' : 'border-transparent hover:border-help/40'}`;
  return `${base} ${
    active
      ? 'border-chart text-chart'
      : 'border-transparent text-chart-2 hover:border-rule hover:text-chart'
  }`;
}

function ResidentFrame() {
  const { t } = useTranslation();
  const { meta } = useReference();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // Every screen draws its own full-width sea band (Home's track, the others' title band via
  // ResidentPage), so each sets its own widths.
  const width = 'max-w-xl lg:max-w-6xl';

  return (
    <BulletinContext value={true}>
      <div className="bulletin flex min-h-dvh flex-col bg-paper text-chart">
        <DemoBanner width="max-w-6xl" />
        <header className="bg-chart text-white">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-2.5 lg:px-8 lg:py-3">
            <Link to={HOME_PATH} className="flex min-w-0 items-center gap-3 rounded-sm py-1">
              <img src="/logo.svg" alt="" className="size-9 shrink-0 max-[339px]:hidden" />
              <span className="flex min-w-0 items-center gap-3">
                <h1 className="w-min font-display text-base leading-none tracking-[0.03em] uppercase min-[400px]:w-auto min-[400px]:truncate sm:text-2xl">
                  {t('app.name')}
                </h1>
                <span className="hidden truncate border-l border-white/25 pl-3 text-base text-chart-soft sm:block">
                  {meta?.org.name ?? t('app.subtitle')}
                </span>
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <LanguageSwitcher />
              <PhoneMenuButton open={menuOpen} onToggle={() => setMenuOpen((open) => !open)} />
              <a
                href="tel:911"
                aria-label={t('emergency.callAria')}
                className="hidden min-h-11 items-center gap-2 rounded-md bg-help px-4 text-base font-bold text-white transition-colors duration-150 ease-out hover:bg-help-dark lg:flex"
              >
                <Phone aria-hidden="true" className="size-5" strokeWidth={2.25} />
                <span className="font-display text-xl leading-none tabular-nums">911</span>
                <span>{t('emergency.call')}</span>
              </a>
            </div>
          </div>
        </header>
        <PhoneMenu open={menuOpen} onClose={closeMenu} />

        <nav aria-label={t('nav.main')} className="hidden border-b border-rule bg-white lg:block">
          <ul className="mx-auto flex w-full max-w-6xl gap-1 px-5">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={'end' in item}
                  className={({ isActive }) => residentNavClass(isActive, 'help' in item)}
                >
                  {'help' in item && <LifeBuoy aria-hidden="true" className="size-5" />}
                  {t(item.label)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* Phones' Home opens with its action tiles, which bring their own top space. */}
        <Notices
          className={`max-w-xl gap-2 px-4 pt-4 lg:max-w-6xl lg:px-8 lg:py-6 ${
            pathname === HOME_PATH ? 'md:pb-4' : 'pb-4'
          }`}
        />

        <main className="w-full flex-1">
          <Outlet />
        </main>

        <SiteFooter />

        {/* Phones and tablets: 911 stays on screen while scrolling. Laptops have it in the masthead. */}
        <div className="sticky bottom-0 border-t border-rule bg-white lg:hidden">
          <div className={`mx-auto w-full px-4 py-2.5 ${width}`}>
            <a
              href="tel:911"
              aria-label={t('emergency.callAria')}
              className="flex min-h-15 items-center gap-3 rounded-md border-2 border-help px-4 text-help transition-colors duration-150 ease-out hover:bg-red-50"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-help text-white">
                <Phone aria-hidden="true" className="size-5" strokeWidth={2.25} />
              </span>
              <span className="flex flex-1 flex-col leading-tight">
                <span className={LABEL}>{t('emergency.hotlineLabel')}</span>
                <span className="font-display text-3xl leading-none tabular-nums">911</span>
              </span>
              <span className="text-base font-bold">{t('emergency.call')}</span>
            </a>
          </div>
        </div>
      </div>
    </BulletinContext>
  );
}

// ── Staff (the same bulletin look, laid out as working screens) ─────────────────────────────

function StaffFrame({ pathname }: { pathname: string }) {
  const { t } = useTranslation();
  // Sign-in is a narrow form; every other staff screen sets its own width (some draw a band).
  const login = pathname === '/staff/login';
  const width = login ? 'max-w-xl' : 'max-w-6xl';

  return (
    <BulletinContext value={true}>
      <div className="bulletin flex min-h-dvh flex-col bg-paper text-chart">
        <div className="print:hidden">
          <DemoBanner width="max-w-6xl" />
        </div>
        <header className="bg-chart text-white print:hidden">
          {/* The masthead always spans the site's full width, even above the narrow sign-in form. */}
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-2.5 lg:px-8 lg:py-3">
            <Link to="/staff" className="flex min-w-0 items-center gap-3 rounded-sm py-1">
              <img src="/logo.svg" alt="" className="size-9 shrink-0 max-[339px]:hidden" />
              <span className="flex min-w-0 items-center gap-3">
                <h1 className="w-min font-display text-base leading-none tracking-[0.03em] uppercase min-[400px]:w-auto min-[400px]:truncate sm:text-2xl">
                  {t('app.name')}
                </h1>
                <span className="hidden truncate border-l border-white/25 pl-3 text-base text-chart-soft sm:block">
                  {t('staffFrame.label')}
                </span>
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-3">
              <LanguageSwitcher />
              <a
                href="tel:911"
                aria-label={t('emergency.callAria')}
                className="hidden min-h-11 items-center gap-2 rounded-md bg-help px-4 text-base font-bold text-white transition-colors duration-150 ease-out hover:bg-help-dark lg:flex"
              >
                <Phone aria-hidden="true" className="size-5" strokeWidth={2.25} />
                <span className="font-display text-xl leading-none tabular-nums">911</span>
                <span>{t('emergency.call')}</span>
              </a>
            </div>
          </div>
        </header>

        <Notices className={`gap-2 px-4 pt-4 lg:px-8 lg:pt-6 print:hidden ${width}`} />

        <main
          className={
            login ? `mx-auto w-full flex-1 px-4 py-6 lg:px-8 lg:py-10 ${width}` : 'w-full flex-1'
          }
        >
          <Outlet />
        </main>

        {/* Phones and tablets: 911 stays on screen while scrolling, as on the residents' side. */}
        <div className="sticky bottom-0 border-t border-rule bg-white lg:hidden print:hidden">
          <div className={`mx-auto w-full px-4 py-2.5 ${width}`}>
            <a
              href="tel:911"
              aria-label={t('emergency.callAria')}
              className="flex min-h-15 items-center gap-3 rounded-md border-2 border-help px-4 text-help transition-colors duration-150 ease-out hover:bg-red-50"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-help text-white">
                <Phone aria-hidden="true" className="size-5" strokeWidth={2.25} />
              </span>
              <span className="flex flex-1 flex-col leading-tight">
                <span className={LABEL}>{t('emergency.hotlineLabel')}</span>
                <span className="font-display text-3xl leading-none tabular-nums">911</span>
              </span>
              <span className="text-base font-bold">{t('emergency.call')}</span>
            </a>
          </div>
        </div>
      </div>
    </BulletinContext>
  );
}
