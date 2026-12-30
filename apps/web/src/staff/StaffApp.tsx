import './i18n'; // first: registers the staff screens' text
import { useEffect } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Building2, LayoutDashboard, ListChecks, Megaphone, Settings } from 'lucide-react';
import { CourtLines } from '../components/Court';
import { lazyScreen } from '../components/LazyScreen';
import { ScreenCrash } from '../components/ScreenCrash';
import { StaffLogin } from './StaffLogin';
import { StaffRequests } from './StaffRequests';
import { StaffRequestDetail } from './StaffRequestDetail';
import { StaffNewRequest } from './StaffNewRequest';
import { NewRequestAlert } from './request/NewRequestAlert';
import { useStaffSession } from './hooks';
import { forgetListView } from './listView';

/**
 * Screens that only work online (dashboard, centers, management) are separate downloads, so a
 * responder's phone fetches the request screens first. If one can't load, `lazyScreen` says why
 * and offers to try again.
 */
const onlineScreen = lazyScreen;

/** So the request list opens without a signal next time (public/staff-sw.js). */
function keepStaffScreens() {
  void navigator.serviceWorker?.ready.then(({ active }) =>
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no such argument
    active?.postMessage({ type: 'keep-staff-screens' }),
  );
}

const StaffDashboard = onlineScreen(() => import('./dashboard/StaffDashboard'));
const StaffCenters = onlineScreen(() => import('./centers/StaffCenters'));
const StaffCenterEdit = onlineScreen(() => import('./centers/StaffCenterEdit'));
const ManageHome = onlineScreen(() => import('./manage/ManageHome'));
const ManageIncident = onlineScreen(() => import('./manage/ManageIncident'));
const ManageBarangays = onlineScreen(() => import('./manage/ManageBarangays'));
const ManageHotlines = onlineScreen(() => import('./manage/ManageHotlines'));
const ManageUsers = onlineScreen(() => import('./manage/ManageUsers'));
const ManageOrganization = onlineScreen(() => import('./manage/ManageOrganization'));
const ManageAudit = onlineScreen(() => import('./manage/ManageAudit'));
const ManageTexts = onlineScreen(() => import('./manage/ManageTexts'));
const StaffTexts = onlineScreen(() => import('./texts/StaffTexts'));
const StaffAlerts = onlineScreen(() => import('./alerts/StaffAlerts'));
const StaffReport = onlineScreen(() => import('./report/StaffReport'));

/**
 * The responder area, loaded only when someone opens /staff — residents never download it.
 * A responder whose session expired can still read the list saved on the phone; their updates
 * wait in the outbox until they sign in again.
 */
export default function StaffApp() {
  return (
    <Routes>
      <Route path="login" element={<StaffLogin />} />
      <Route element={<RequireStaff />}>
        <Route index element={<StaffRequests />} />
        <Route path="requests/:id" element={<StaffRequestDetail />} />
        <Route path="new" element={<StaffNewRequest />} />
        <Route path="dashboard" element={<StaffDashboard />} />
        <Route path="report" element={<StaffReport />} />
        <Route path="centers" element={<StaffCenters />} />
        <Route path="centers/new" element={<StaffCenterEdit />} />
        <Route path="centers/:id" element={<StaffCenterEdit />} />
        <Route path="texts" element={<StaffTexts />} />
        <Route path="alerts" element={<StaffAlerts />} />
        <Route element={<RequireAdmin />}>
          <Route path="manage" element={<ManageHome />} />
          <Route path="manage/incident" element={<ManageIncident />} />
          <Route path="manage/barangays" element={<ManageBarangays />} />
          <Route path="manage/hotlines" element={<ManageHotlines />} />
          <Route path="manage/users" element={<ManageUsers />} />
          <Route path="manage/organization" element={<ManageOrganization />} />
          <Route path="manage/audit" element={<ManageAudit />} />
          <Route path="manage/texts" element={<ManageTexts />} />
        </Route>
      </Route>
      {/* A mistyped or outdated staff address: the request list (or sign-in, if signed out). */}
      <Route path="*" element={<Navigate to="/staff" replace />} />
    </Routes>
  );
}

function RequireStaff() {
  const { loaded, session } = useStaffSession();
  const { pathname } = useLocation();
  const listOrRequest = pathname === '/staff' || pathname.startsWith('/staff/requests/');
  useEffect(() => {
    if (!listOrRequest) forgetListView();
  }, [listOrRequest]);
  const signedIn = Boolean(session);
  useEffect(() => {
    if (signedIn) keepStaffScreens();
  }, [signedIn]);
  if (!loaded) return null;
  if (!session) return <Navigate to="/staff/login" replace />;
  // Texts nobody could read become requests: they are read from the same place in the menu.
  const requestScreen =
    ['/staff', '/staff/new', '/staff/texts'].includes(pathname) ||
    pathname.startsWith('/staff/requests');
  // The dashboard and a request's page are painted from edge to edge; the others get a margin.
  const edgeToEdge = pathname === '/staff/dashboard' || pathname.startsWith('/staff/requests/');
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <StaffNav isAdmin={session.user.role === 'admin'} requestScreen={requestScreen} />
      <div className="flex min-w-0 flex-1 flex-col">
        <NewRequestAlert />
        {edgeToEdge ? (
          <ScreenCrash>
            <Outlet />
          </ScreenCrash>
        ) : (
          <div className="px-4 pt-4 pb-6 lg:px-8 lg:py-8 print:p-0">
            <ScreenCrash>
              <Outlet />
            </ScreenCrash>
          </div>
        )}
      </div>
    </div>
  );
}

function RequireAdmin() {
  const { loaded, session } = useStaffSession();
  // Wait for the saved session to be read, or a reload would bounce an admin to the list.
  if (!loaded) return null;
  if (session?.user.role !== 'admin') return <Navigate to="/staff" replace />;
  return <Outlet />;
}

function StaffNav({ isAdmin, requestScreen }: { isAdmin: boolean; requestScreen: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const items = [
    { to: '/staff', icon: ListChecks, label: t('staff.nav.requests'), active: requestScreen },
    { to: '/staff/dashboard', icon: LayoutDashboard, label: t('staff.nav.dashboard') },
    { to: '/staff/centers', icon: Building2, label: t('staff.nav.centers') },
    { to: '/staff/alerts', icon: Megaphone, label: t('staff.nav.alerts') },
    ...(isAdmin ? [{ to: '/staff/manage', icon: Settings, label: t('staff.nav.manage') }] : []),
  ].map((item) => ({
    ...item,
    // The report belongs to the dashboard's tab.
    active:
      item.active ??
      (pathname.startsWith(item.to) ||
        (item.to === '/staff/dashboard' && pathname === '/staff/report')),
  }));
  return (
    // One menu in two places: under the thumb on phones, down the whole left side on laptops.
    <nav
      aria-label={t('staff.nav.label')}
      data-dark
      className="z-20 bg-white pb-[env(safe-area-inset-bottom)] max-lg:sticky max-lg:bottom-0 max-lg:order-last max-lg:border-t max-lg:border-rule lg:sticky lg:top-18 lg:h-[calc(100dvh-4.5rem)] lg:w-56 lg:shrink-0 lg:overflow-hidden lg:bg-safe lg:text-white xl:w-60 print:hidden"
    >
      <CourtLines side="bottom" className="max-lg:hidden" />
      <ul className="relative flex h-18 px-1 low:h-13 lg:h-auto lg:flex-col lg:gap-1 lg:p-3 lg:pt-6">
        {/* On phones each word gets the room it needs: in equal parts "Dashboard" doesn't fit. */}
        {items.map(({ to, icon: Icon, label, active }) => (
          <li key={to} className="min-w-0 flex-auto">
            <Link
              to={to}
              aria-current={active ? 'page' : undefined}
              className={`flex h-full min-h-13 flex-col items-center justify-center gap-1 rounded-md text-center text-xs leading-tight transition-colors duration-150 max-[22.4rem]:text-[0.6875rem] max-tiny:text-[0.56rem] low:flex-row low:gap-2 lg:flex-row lg:justify-start lg:gap-3.5 lg:rounded-full lg:px-5 lg:text-lg ${
                active
                  ? 'font-bold text-safe max-lg:underline max-lg:decoration-2 max-lg:underline-offset-4 lg:bg-white'
                  : 'font-semibold lg:hover:bg-white/15'
              }`}
            >
              <Icon
                aria-hidden="true"
                className="size-6 shrink-0"
                strokeWidth={active ? 2.75 : 2}
              />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
