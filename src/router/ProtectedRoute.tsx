import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { PageHeader, StatusSurface } from '../components';
import { useAuth } from '../contexts/AuthContext';
import {
  getRoleDashboardPath,
  verifyServerRoleAccess,
  type ServerRoleVerificationResult,
} from '../lib/roleAccess';
import type { UserRole } from '../services';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: readonly UserRole[];
}

// Cache successful server verification per access token + role set to prevent flicker across sub-tabs
const verifiedAccessCache = new Map<string, ServerRoleVerificationResult>();

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, role, session, profileError, refreshProfile } = useAuth();
  const location = useLocation();

  const rolesKey = allowedRoles && allowedRoles.length > 0 ? allowedRoles.join(',') : '';
  const accessToken = session?.access_token ?? '';
  const cacheKey = accessToken && rolesKey ? `${accessToken}::${rolesKey}` : '';
  const cachedResult = cacheKey ? verifiedAccessCache.get(cacheKey) ?? null : null;

  const [serverCheck, setServerCheck] = useState<{
    key: string;
    result: ServerRoleVerificationResult;
  } | null>(cachedResult ? { key: cacheKey, result: cachedResult } : null);

  const needsServerCheck = Boolean(
    !isLoading &&
      isAuthenticated &&
      role &&
      rolesKey &&
      allowedRoles?.includes(role) &&
      accessToken
  );

  useEffect(() => {
    if (!needsServerCheck || !cacheKey || !allowedRoles) return;
    if (verifiedAccessCache.has(cacheKey)) {
      const existing = verifiedAccessCache.get(cacheKey)!;
      setServerCheck({ key: cacheKey, result: existing });
      return;
    }

    let active = true;
    void verifyServerRoleAccess(accessToken, allowedRoles).then((result) => {
      if (!active) return;
      if (result.verified) {
        // Keep cache bounded
        if (verifiedAccessCache.size > 20) {
          verifiedAccessCache.clear();
        }
        verifiedAccessCache.set(cacheKey, result);
      }
      setServerCheck({ key: cacheKey, result });
    });

    return () => {
      active = false;
    };
  }, [needsServerCheck, cacheKey, accessToken, rolesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) {
    return (
      <div className="space-y-4 py-8" role="status" aria-live="polite">
        <div className="h-6 w-48 rounded bg-[var(--sq-surface-muted)] animate-pulse" />
        <div className="h-24 w-full rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
        <p className="text-sm text-[var(--sq-text-muted)]">Verifying session and account role...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    if (!role) {
      return (
        <div className="space-y-6">
          <PageHeader
            title="Account Verification Required"
            description="We could not confirm your account role from public.profiles."
          />

          <StatusSurface
            tone="error"
            title="Unable to verify account role"
            description={
              profileError
                ? `Unable to verify your role from public.profiles: ${profileError}`
                : 'Your account profile role is not yet available. Please retry or return to your account page.'
            }
            action={
              <button
                type="button"
                onClick={() => void refreshProfile()}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry Profile Check
              </button>
            }
          />

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/account"
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Go to Account
            </Link>
          </div>
        </div>
      );
    }

    // Immediate redirect if client profile role is not authorized for this route
    if (!allowedRoles.includes(role)) {
      return <Navigate to={getRoleDashboardPath(role)} replace />;
    }

    // Wait for server-side JWT + public.profiles.role authorization check
    if (needsServerCheck) {
      const activeResult =
        cachedResult ?? (serverCheck && serverCheck.key === cacheKey ? serverCheck.result : null);

      if (!activeResult) {
        return (
          <div className="space-y-4 py-8" role="status" aria-live="polite">
            <div className="h-6 w-48 rounded bg-[var(--sq-surface-muted)] animate-pulse" />
            <div className="h-24 w-full rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
            <p className="text-sm text-[var(--sq-text-muted)]">Confirming workspace authorization...</p>
          </div>
        );
      }

      if (!activeResult.authorized) {
        if (activeResult.status === 401) {
          return <Navigate to="/auth" state={{ from: location }} replace />;
        }
        return <Navigate to={getRoleDashboardPath(activeResult.role ?? role)} replace />;
      }
    }
  }

  return <>{children}</>;
}
