import type { UserRole } from '../services/types';

export const ROLE_DASHBOARD_PATHS: Record<UserRole, string> = {
  customer: '/tokens',
  business_owner: '/business/queue',
  admin: '/admin/businesses',
  staff: '/staff',
};

export function getRoleDashboardPath(role: UserRole | null | undefined): string {
  if (!role) return '/auth';
  return ROLE_DASHBOARD_PATHS[role] ?? '/auth';
}

/**
 * Checks whether an authenticated user with `role` is permitted to navigate to `pathname`.
 * Prevents cross-role URL entry and post-login redirects into unauthorized dashboards.
 */
export function isRouteAllowedForRole(
  pathname: string | null | undefined,
  role: UserRole | null | undefined
): boolean {
  if (!pathname || !pathname.startsWith('/') || pathname.startsWith('//')) {
    return false;
  }

  const normalized = pathname.split('?')[0].split('#')[0] || '/';
  if (normalized === '/auth') {
    return false;
  }

  if (!role) {
    return false;
  }

  // Shared authenticated utility routes available to all signed-in roles
  if (
    normalized === '/account' ||
    normalized === '/notifications' ||
    normalized === '/health'
  ) {
    return true;
  }

  const isCustomerDashboard =
    normalized === '/tokens' ||
    normalized.startsWith('/tokens/') ||
    normalized === '/orders' ||
    normalized.startsWith('/orders/') ||
    normalized === '/history' ||
    normalized.startsWith('/history/') ||
    normalized === '/customer' ||
    normalized.startsWith('/customer/');

  const isOwnerDashboard =
    normalized === '/business' || normalized.startsWith('/business/');

  const isAdminDashboard =
    normalized === '/admin' || normalized.startsWith('/admin/');

  const isStaffDashboard =
    normalized === '/staff' || normalized.startsWith('/staff/');

  const isPublicDiscovery =
    normalized === '/' ||
    normalized === '/explore' ||
    normalized.startsWith('/shop/') ||
    normalized.startsWith('/business-profile/') ||
    normalized.startsWith('/live/');

  switch (role) {
    case 'customer':
      return isCustomerDashboard || isPublicDiscovery;
    case 'business_owner':
      return isOwnerDashboard || normalized.startsWith('/live/') || normalized.startsWith('/shop/') || normalized.startsWith('/business-profile/');
    case 'admin':
      return isAdminDashboard;
    case 'staff':
      return isStaffDashboard;
    default:
      return false;
  }
}

export interface ServerRoleVerificationResult {
  verified: boolean;
  authorized: boolean;
  role: UserRole | null;
  status: number;
  error: string | null;
}

/**
 * Verifies the active session's role against the Express backend (`GET /api/auth/verify-access`)
 * which validates the Supabase JWT and reads `public.profiles.role` server-side.
 */
export async function verifyServerRoleAccess(
  accessToken: string,
  allowedRoles?: readonly UserRole[]
): Promise<ServerRoleVerificationResult> {
  try {
    const query =
      allowedRoles && allowedRoles.length > 0
        ? `?roles=${encodeURIComponent(allowedRoles.join(','))}`
        : '';
    const response = await fetch(`/api/auth/verify-access${query}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });

    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      role?: UserRole | null;
      error?: string;
    } | null;

    if (response.ok && payload?.ok) {
      return {
        verified: true,
        authorized: true,
        role: payload.role ?? null,
        status: response.status,
        error: null,
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        verified: true,
        authorized: false,
        role: payload?.role ?? null,
        status: response.status,
        error: payload?.error ?? 'Role authorization denied.',
      };
    }

    // Transient server/503 condition: allow client-side RLS profile guard to remain authoritative
    return {
      verified: false,
      authorized: true,
      role: null,
      status: response.status,
      error: null,
    };
  } catch {
    return {
      verified: false,
      authorized: true,
      role: null,
      status: 0,
      error: null,
    };
  }
}
