import { Navigate, Route, Routes } from 'react-router-dom';
import { AccountPage } from '../modules/account';
import { AdminModule } from '../modules/admin';
import { AuthPage } from '../modules/auth';
import { BusinessModule } from '../modules/business';
import { BusinessProfilePage } from '../modules/businessProfile';
import { CustomerModule } from '../modules/customer';
import { ExplorePage } from '../modules/explore';
import { HealthStatusPage } from '../modules/health';
import { MyHistoryPage } from '../modules/history';
import { LandingPage } from '../modules/landing';
import { NotificationsPage } from '../modules/notifications';
import { MyOrdersPage } from '../modules/orders';
import { PublicLiveDisplayPage } from '../modules/publicDisplay';
import { StaffWorkspacePage } from '../modules/staff';
import { MyTokensPage } from '../modules/tokens';
import { ProtectedRoute } from './ProtectedRoute';

export const APP_ROUTES = {
  ROOT: '/',
  EXPLORE: '/explore',
  SHOP_SLUG: '/shop/:slug',
  BUSINESS_PROFILE_ID: '/business-profile/:id',
  LIVE_SLUG: '/live/:slug',
  LIVE_ID: '/live/id/:id',
  HEALTH: '/health',
  AUTH: '/auth',
  ACCOUNT: '/account',
  NOTIFICATIONS: '/notifications',
  TOKENS: '/tokens',
  ORDERS: '/orders',
  HISTORY: '/history',
  CUSTOMER: '/customer',
  STAFF: '/staff',
  BUSINESS: '/business',
  ADMIN: '/admin',
} as const;

export function AppRouter() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path={APP_ROUTES.ROOT} element={<LandingPage />} />
      <Route path={APP_ROUTES.EXPLORE} element={<ExplorePage />} />
      <Route path={APP_ROUTES.SHOP_SLUG} element={<BusinessProfilePage />} />
      <Route path={APP_ROUTES.BUSINESS_PROFILE_ID} element={<BusinessProfilePage />} />
      <Route path={APP_ROUTES.LIVE_SLUG} element={<PublicLiveDisplayPage />} />
      <Route path={APP_ROUTES.LIVE_ID} element={<PublicLiveDisplayPage />} />
      <Route path={APP_ROUTES.HEALTH} element={<HealthStatusPage />} />
      <Route path={APP_ROUTES.AUTH} element={<AuthPage />} />

      {/* Authenticated account & notification centre routes (all roles) */}
      <Route
        path={APP_ROUTES.ACCOUNT}
        element={
          <ProtectedRoute>
            <AccountPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={APP_ROUTES.NOTIFICATIONS}
        element={
          <ProtectedRoute>
            <NotificationsPage />
          </ProtectedRoute>
        }
      />

      {/* Protected customer dashboard routes (strictly customer role only) */}
      <Route
        path={APP_ROUTES.TOKENS}
        element={
          <ProtectedRoute allowedRoles={['customer']}>
            <MyTokensPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={APP_ROUTES.ORDERS}
        element={
          <ProtectedRoute allowedRoles={['customer']}>
            <MyOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={APP_ROUTES.HISTORY}
        element={
          <ProtectedRoute allowedRoles={['customer']}>
            <MyHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={APP_ROUTES.CUSTOMER}
        element={
          <ProtectedRoute allowedRoles={['customer']}>
            <CustomerModule />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${APP_ROUTES.CUSTOMER}/*`}
        element={
          <ProtectedRoute allowedRoles={['customer']}>
            <Navigate to={APP_ROUTES.CUSTOMER} replace />
          </ProtectedRoute>
        }
      />

      {/* Dedicated Staff / Operator Workspace (strictly staff role only) */}
      <Route
        path={APP_ROUTES.STAFF}
        element={
          <ProtectedRoute allowedRoles={['staff']}>
            <StaffWorkspacePage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${APP_ROUTES.STAFF}/*`}
        element={
          <ProtectedRoute allowedRoles={['staff']}>
            <Navigate to={APP_ROUTES.STAFF} replace />
          </ProtectedRoute>
        }
      />

      {/* Business Owner Dashboard & Workspace (strictly business_owner role only) */}
      <Route
        path={`${APP_ROUTES.BUSINESS}/*`}
        element={
          <ProtectedRoute allowedRoles={['business_owner']}>
            <BusinessModule />
          </ProtectedRoute>
        }
      />

      {/* Admin Governance Dashboard (strictly admin role only) */}
      <Route
        path={`${APP_ROUTES.ADMIN}/*`}
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminModule />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to={APP_ROUTES.ROOT} replace />} />
    </Routes>
  );
}
