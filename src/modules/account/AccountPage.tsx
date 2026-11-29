import { LogOut, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { NotificationPreferencesCard, PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import type { UserRole } from '../../services';

const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Customer',
  business_owner: 'Business Owner',
  staff: 'Staff',
  admin: 'Admin',
};

export function AccountPage() {
  const {
    user,
    profile,
    role,
    isDemoSession,
    profileError,
    isProfileLoading,
    refreshProfile,
    signOut,
  } = useAuth();
  const navigate = useNavigate();

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);
    const result = await signOut();
    setIsSigningOut(false);

    if (result.error) {
      setSignOutError(result.error);
      return;
    }

    navigate('/auth', { replace: true });
  };

  const formattedCreatedAt = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Not available';

  const permittedWorkspaces = [
    { to: '/notifications', label: 'Notification Centre', allowed: true },
    { to: '/staff', label: 'Staff / Operator Workspace', allowed: role === 'staff' },
    { to: '/tokens', label: 'My Tokens', allowed: role === 'customer' },
    { to: '/orders', label: 'My Orders & Bills', allowed: role === 'customer' },
    { to: '/history', label: 'My History', allowed: role === 'customer' },
    {
      to: '/business/queue',
      label: 'Business Owner Dashboard',
      allowed: role === 'business_owner',
    },
    { to: '/admin/businesses', label: 'Admin Governance Dashboard', allowed: role === 'admin' },
  ].filter((item) => item.allowed);

  return (
    <div className="space-y-7">
      <PageHeader
        title="Account & Profile"
        description="View your Supabase authentication details, assigned SmartQ role from public.profiles, and sign out."
        action={
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>
              {isSigningOut
                ? 'Signing out...'
                : isDemoSession
                  ? 'Exit Demo & Normal Sign In'
                  : 'Sign Out'}
            </span>
          </button>
        }
      />

      {isDemoSession ? (
        <StatusSurface
          tone="warning"
          title="Demo Sandbox Identity Active"
          description="You are signed in using a clearly marked SmartQ demo account backed by Supabase Auth. Sign out anytime to return to normal login."
        />
      ) : null}

      {signOutError ? (
        <StatusSurface tone="error" title="Sign out failed" description={signOutError} />
      ) : null}

      {profileError ? (
        <StatusSurface
          tone="warning"
          title="Profile record unavailable"
          description={profileError}
          meta="Source: public.profiles"
          action={
            <button
              type="button"
              onClick={() => void refreshProfile()}
              disabled={isProfileLoading}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-4 w-4 ${isProfileLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh Profile</span>
            </button>
          }
        />
      ) : null}

      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Profile Details</h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Loaded from Supabase Auth session and public.profiles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            disabled={isProfileLoading}
            className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--sq-accent)] ${isProfileLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        <dl className="divide-y divide-[var(--sq-border-subtle)] text-sm">
          <div className="px-5 py-3.5 grid grid-cols-1 gap-1 sm:grid-cols-3">
            <dt className="text-[var(--sq-text-subtle)] font-medium">Full Name</dt>
            <dd className="text-[var(--sq-text-strong)] font-medium sm:col-span-2">
              {profile?.full_name || 'Not set'}
            </dd>
          </div>
          <div className="px-5 py-3.5 grid grid-cols-1 gap-1 sm:grid-cols-3">
            <dt className="text-[var(--sq-text-subtle)] font-medium">Email</dt>
            <dd className="text-[var(--sq-text-strong)] sm:col-span-2 break-all">
              {profile?.email || user?.email || 'Not available'}
            </dd>
          </div>
          <div className="px-5 py-3.5 grid grid-cols-1 gap-1 sm:grid-cols-3">
            <dt className="text-[var(--sq-text-subtle)] font-medium">Assigned Role</dt>
            <dd className="text-[var(--sq-text-strong)] sm:col-span-2 flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--sq-accent)]">
                {role ? ROLE_LABELS[role] : 'Pending profile row'}
              </span>
              {role ? (
                <>
                  <span className="text-[var(--sq-border-strong)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-xs text-[var(--sq-text-subtle)]">{role}</span>
                </>
              ) : null}
            </dd>
          </div>
          <div className="px-5 py-3.5 grid grid-cols-1 gap-1 sm:grid-cols-3">
            <dt className="text-[var(--sq-text-subtle)] font-medium">User ID</dt>
            <dd className="font-mono text-xs text-[var(--sq-text-muted)] break-all sm:col-span-2">
              {user?.id || 'Not available'}
            </dd>
          </div>
          <div className="px-5 py-3.5 grid grid-cols-1 gap-1 sm:grid-cols-3">
            <dt className="text-[var(--sq-text-subtle)] font-medium">Profile Created</dt>
            <dd className="font-mono text-xs tabular-nums text-[var(--sq-text-muted)] sm:col-span-2">
              {formattedCreatedAt}
            </dd>
          </div>
        </dl>
      </section>

      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)]">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Permitted Workspaces</h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Routes available for your current account role.
          </p>
        </div>

        <div className="px-5 py-4 flex flex-wrap gap-2.5">
          {permittedWorkspaces.map((workspace) => (
            <Link
              key={workspace.to}
              to={workspace.to}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {workspace.label}
            </Link>
          ))}
        </div>
      </section>

      <NotificationPreferencesCard />
    </div>
  );
}
