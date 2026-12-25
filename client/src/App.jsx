import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import PublicLayout from './components/layout/PublicLayout.jsx';
import DashboardLayout from './components/layout/DashboardLayout.jsx';
import {
  RequireAuth,
  RoleGate,
  RoleHomeRedirect,
  UnauthorizedPage,
} from './components/layout/RouteGuards.jsx';
import LandingPage from './pages/public/LandingPage.jsx';
import LoginPage from './pages/public/LoginPage.jsx';
import RegisterPage from './pages/public/RegisterPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import CustomerDashboardPage from './pages/customer/CustomerDashboardPage.jsx';
import CustomerServicesPage from './pages/customer/CustomerServicesPage.jsx';
import CustomerHistoryPage from './pages/customer/CustomerHistoryPage.jsx';
import CustomerNotificationsPage from './pages/customer/CustomerNotificationsPage.jsx';
import StaffDashboardPage from './pages/staff/StaffDashboardPage.jsx';
import StaffCountersPage from './pages/staff/StaffCountersPage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import AdminQueuesPage from './pages/admin/AdminQueuesPage.jsx';
import AdminTokensPage from './pages/admin/AdminTokensPage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AdminServicesPage from './pages/admin/AdminServicesPage.jsx';
import AdminCountersPage from './pages/admin/AdminCountersPage.jsx';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage.jsx';
import AdminFeedbackPage from './pages/admin/AdminFeedbackPage.jsx';
import AdminReportsPage from './pages/admin/AdminReportsPage.jsx';
import AdminSettingsPage from './pages/admin/AdminSettingsPage.jsx';
import ProfilePage from './pages/shared/ProfilePage.jsx';
import QueueDisplayPage from './pages/public/QueueDisplayPage.jsx';
import { Spinner } from './components/ui/Common.jsx';

const StaffScanPage = lazy(() => import('./pages/staff/StaffScanPage.jsx'));

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
      </Route>

      <Route path="queue-display" element={<QueueDisplayPage />} />

      <Route path="unauthorized" element={<UnauthorizedPage />} />

      <Route path="app" element={<RequireAuth />}>
        <Route index element={<RoleHomeRedirect />} />
        <Route element={<DashboardLayout />}>
          <Route element={<RoleGate roles={['CUSTOMER']} />}>
            <Route path="customer/dashboard" element={<CustomerDashboardPage />} />
            <Route path="customer/services" element={<CustomerServicesPage />} />
            <Route path="customer/history" element={<CustomerHistoryPage />} />
            <Route path="customer/notifications" element={<CustomerNotificationsPage />} />
            <Route path="customer/profile" element={<ProfilePage />} />
          </Route>

          <Route element={<RoleGate roles={['STAFF']} />}>
            <Route path="staff/dashboard" element={<StaffDashboardPage />} />
            <Route
              path="staff/scan"
              element={
                <Suspense
                  fallback={
                    <div
                      className="flex min-h-[40vh] items-center justify-center"
                      role="status"
                      aria-label="Loading QR scanner"
                    >
                      <Spinner className="h-6 w-6 text-royal-700" />
                    </div>
                  }
                >
                  <StaffScanPage />
                </Suspense>
              }
            />
            <Route path="staff/counters" element={<StaffCountersPage />} />
            <Route path="staff/profile" element={<ProfilePage />} />
          </Route>

          <Route element={<RoleGate roles={['ADMIN']} />}>
            <Route path="admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="admin/queues" element={<AdminQueuesPage />} />
            <Route path="admin/tokens" element={<AdminTokensPage />} />
            <Route path="admin/customers" element={<AdminUsersPage key="customers" mode="CUSTOMER" />} />
            <Route path="admin/staff" element={<AdminUsersPage key="staff" mode="STAFF" />} />
            <Route path="admin/services" element={<AdminServicesPage />} />
            <Route path="admin/counters" element={<AdminCountersPage />} />
            <Route path="admin/analytics" element={<AdminAnalyticsPage />} />
            <Route path="admin/feedback" element={<AdminFeedbackPage />} />
            <Route path="admin/reports" element={<AdminReportsPage />} />
            <Route path="admin/settings" element={<AdminSettingsPage />} />
            <Route path="admin/profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<NotFoundPage inApp />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
