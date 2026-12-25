import './i18n'; // first: registers the staff screens' text
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Building2, LayoutDashboard, ListChecks, Megaphone, Settings } from 'lucide-react';
import { lazyScreen } from '../components/LazyScreen';
import { StaffLogin } from './StaffLogin';
import { StaffRequests } from './StaffRequests';
import { StaffRequestDetail } from './StaffRequestDetail';
import { StaffNewRequest } from './StaffNewRequest';
import { NewRequestAlert } from './request/NewRequestAlert';
import { useStaffSession } from './hooks';

/**
 * Screens that only work online (dashboard, centers, management) are separate downloads, so a
 * responder's phone fetches the request screens first. If one can't load, `lazyScreen` says why
 * and offers to try again.
 */
const onlineScreen = lazyScreen;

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
  if (!loaded) return null;
  if (!session) return <Navigate to="/staff/login" replace />;
  // The request screens are read on phones: keep them one readable column on a laptop too.
  const requestScreen =
    pathname === '/staff' || pathname === '/staff/new' || pathname.startsWith('/staff/requests');
  // The dashboard and a request's page open with a full-width sea band, so they set their own
  // widths; every other screen sits in the usual column.
  const band = pathname === '/staff/dashboard' || pathname.startsWith('/staff/requests/');
  return (
    <div className="flex flex-col">
      <StaffNav isAdmin={session.user.role === 'admin'} requestScreen={requestScreen} />
      <NewRequestAlert />
      {band ? (
        <Outlet />
      ) : (
        <div className="mx-auto w-full max-w-6xl px-4 py-6 lg:px-8 lg:py-10">
          <div className={requestScreen ? 'mx-auto w-full max-w-2xl' : 'w-full'}>
            <Outlet />
          </div>
        </div>
      )}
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
    // The white menu bar under the masthead, as on the residents' side. On phones each tab is as
    // wide as its label: five equal tabs don't fit at 375 px.
    <nav aria-label={t('staff.nav.label')} className="border-b border-rule bg-white print:hidden">
      <ul className="mx-auto flex w-full max-w-6xl px-2 lg:px-5">
        {items.map(({ to, icon: Icon, label, active }) => (
          <li key={to} className="flex-auto sm:flex-none">
            <Link
              to={to}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 border-b-[3px] px-1.5 pt-[3px] text-center text-xs leading-tight font-semibold transition-colors duration-150 ease-out min-[360px]:text-sm sm:flex-row sm:gap-2 sm:px-3 sm:text-base ${
                active
                  ? 'border-chart text-chart'
                  : 'border-transparent text-chart-2 hover:border-rule hover:text-chart'
              }`}
            >
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
