import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BottomNav, DangerBar, HeaderNav } from './BottomNav';
import { ConnectivityBanner } from './ConnectivityBanner';
import { DemoBanner } from './DemoBanner';
import { Masthead } from './Masthead';
import { PwaStatus } from './PwaStatus';
import { PendingBanner } from './PendingBanner';
import { ScreenCrash } from './ScreenCrash';
import { SiteFooter } from './SiteFooter';
import { HOME_PATH } from '../lib/showcase';
import { HomeBelow } from '../pages/Home';

/**
 * Frame for every screen, in the "Covered court" look (apps/web/DESIGN.md): the demo's strip and
 * the notices across the top, the header, then the screen's own zones to every edge. 911 is always
 * in reach: in the middle of the phone's menu, in the header on laptops.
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

  return (
    <>
      <ScreenName />
      {pathname.startsWith('/staff') ? <StaffFrame /> : <ResidentFrame />}
    </>
  );
}

const TITLE_AFTER_MS = 300; // most screens have put their name on the browser's tab by then

/**
 * The page isn't loaded again for a new screen, so a screen reader would say nothing: this does. A
 * screen that is still loading gets its name later, and is said then.
 */
export function ScreenName() {
  const { pathname } = useLocation();
  const first = useRef(pathname);
  const [name, setName] = useState('');
  useEffect(() => {
    if (first.current === pathname) return;
    first.current = '';
    let timer: number | undefined;
    const say = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(
        // Without the number of new requests: that changes while the screen stays the same.
        () => setName(document.title.replace(/^\(\d+\) /, '')),
        TITLE_AFTER_MS,
      );
    };
    say();
    const titles = new MutationObserver(say);
    titles.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => {
      titles.disconnect();
      window.clearTimeout(timer);
    };
  }, [pathname]);
  return (
    <p aria-live="polite" className="sr-only">
      {name}
    </p>
  );
}

/**
 * What the phone has to say about itself: flat strips across the screen, above the header. Slimmer
 * on a low phone screen, where four lines of it would push the screen's own work out of sight.
 */
function Notices() {
  return (
    <div className="flex flex-col divide-y divide-ink/15 empty:hidden *:rounded-none sm:*:px-6 lg:*:px-8 print:hidden [@media(max-height:600px)]:max-lg:*:py-1.5 [@media(max-height:600px)]:max-lg:[&_p]:text-sm [@media(max-height:600px)]:max-lg:[&_p]:leading-tight">
      <ConnectivityBanner />
      <PendingBanner />
      <PwaStatus />
    </div>
  );
}

function ResidentFrame() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const asking = pathname === '/help';
  const home = pathname === HOME_PATH;

  return (
    <div className="group/frame flex min-h-dvh flex-col">
      {/* One screenful at least, whatever is in it: Home's court fills what the strips leave. */}
      <div className="flex min-h-[calc(100dvh-4.5rem)] flex-1 flex-col lg:min-h-dvh low:min-h-[calc(100dvh-3.25rem)]">
        <DemoBanner />
        <Notices />
        {/* The questions of Request Help bring their own way back on phones. */}
        {asking && (
          <header className="sr-only lg:hidden">
            <h1>{t('app.name')}</h1>
          </header>
        )}
        <Masthead home={HOME_PATH} className={asking ? 'max-lg:hidden' : ''}>
          <HeaderNav />
        </Masthead>
        <main className="flex flex-1 flex-col">
          <ScreenCrash resident>
            <Outlet />
          </ScreenCrash>
        </main>
      </div>
      {home && <HomeBelow />}
      {asking ? (
        <aside
          aria-label={t('emergency.hotlineLabel')}
          className="sticky bottom-0 z-30 border-t border-rule bg-white py-1.5 lg:hidden low:py-0"
        >
          <DangerBar />
        </aside>
      ) : (
        <>
          <SiteFooter />
          <BottomNav />
        </>
      )}
    </div>
  );
}

/** Staff screens: the same strips and header; their menu comes with the screens (StaffApp). */
function StaffFrame() {
  const { t } = useTranslation();
  // The sign-in screen opens with a painted zone that runs to the top, like the residents' screens
  // (`group/frame`: the header takes the zone's color). Elsewhere the header has its own strip,
  // because the band about a new request comes between it and the screen.
  const signIn = useLocation().pathname === '/staff/login';
  return (
    <div
      className={`flex min-h-dvh flex-col print:bg-white ${signIn ? 'group/frame bg-white' : 'bg-wash'}`}
    >
      <DemoBanner />
      <Notices />
      <Masthead
        home="/staff"
        subtitle={t('staffFrame.label')}
        // Over the zone only when there is one: without it (the screen did not download) the header
        // would lie on top of "Try again".
        className="max-lg:mb-0 max-lg:group-has-data-paint/frame:-mb-16"
      />
      {/* A notice instead of the whole staff area runs from edge to edge, like the strips above. */}
      <main className="flex flex-1 flex-col *:rounded-none">
        <ScreenCrash>
          <Outlet />
        </ScreenCrash>
      </main>
    </div>
  );
}
