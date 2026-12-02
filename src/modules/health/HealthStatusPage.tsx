import { CheckCircle2, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader, StatusSurface } from '../../components';
import { useSupabaseHealth } from '../../hooks/useSupabaseHealth';

const CAPABILITY_ROWS = [
  {
    key: 'auth' as const,
    name: 'Authentication',
    servicePath: 'src/services/authService.ts',
    purpose: 'User sign-in, sign-up, session management, and role claims',
  },
  {
    key: 'database' as const,
    name: 'PostgreSQL Database',
    servicePath: 'src/services/databaseService.ts',
    purpose: 'Structured queue, business, ticket, and profile persistence',
  },
  {
    key: 'storage' as const,
    name: 'Storage',
    servicePath: 'src/services/storageService.ts',
    purpose: 'Business assets, logos, and media uploads',
  },
  {
    key: 'realtime' as const,
    name: 'Realtime',
    servicePath: 'src/services/realtimeService.ts',
    purpose: 'Live queue position updates and ticket status broadcasts',
  },
];

const MODULE_BOUNDARIES = [
  {
    title: 'Customer Module',
    route: '/customer',
    directory: 'src/modules/customer',
    summary: 'Queue discovery, ticket check-in, and live wait-time tracking.',
  },
  {
    title: 'Business Owner & Staff Module',
    route: '/business',
    directory: 'src/modules/business',
    summary: 'Queue operations, counter management, and staff controls.',
  },
  {
    title: 'Admin Module',
    route: '/admin',
    directory: 'src/modules/admin',
    summary: 'Platform oversight, tenant verification, and access governance.',
  },
];

function formatCapabilityStatus(state: 'ready' | 'unconfigured' | 'error' | undefined): {
  label: string;
  toneClass: string;
} {
  if (state === 'ready') {
    return { label: 'Ready', toneClass: 'text-[var(--sq-success-text)] font-semibold' };
  }
  if (state === 'error') {
    return { label: 'Error', toneClass: 'text-[var(--sq-danger-text)] font-semibold' };
  }
  return { label: 'Not connected', toneClass: 'text-[var(--sq-warn-text)] font-semibold' };
}

export function HealthStatusPage() {
  const { configStatus, health, isChecking, refreshHealth } = useSupabaseHealth();

  const missingRequiredEnv = !configStatus.hasUrl || !configStatus.hasKey;

  const statusTone = missingRequiredEnv
    ? 'warning'
    : isChecking
      ? 'neutral'
      : health?.connected
        ? 'success'
        : 'error';

  const statusTitle = missingRequiredEnv
    ? 'Supabase not connected yet'
    : isChecking
      ? 'Checking Supabase connection'
      : health?.connected
        ? 'Supabase Connected'
        : health?.statusLabel ?? 'Supabase Connection Failed';

  const statusDescription = missingRequiredEnv
    ? `Missing environment variable(s): ${configStatus.missingVars.join(', ')}. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) to connect SmartQ to your Supabase project.`
    : isChecking
      ? 'Verifying Supabase client initialization and live database query connectivity.'
      : health?.errorMessage ?? health?.detail ?? 'Unable to verify Supabase connection.';

  const checkedTimestamp = health?.checkedAt
    ? new Date(health.checkedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Pending';

  const clientStatusLabel = configStatus.clientInitialized ? 'Initialized' : 'Not initialized';
  const httpMeta = health?.httpStatus ? ` · HTTP ${health.httpStatus}` : '';

  return (
    <div className="space-y-8">
      <PageHeader
        title="System Health & Backend Readiness"
        description="Verify conditional Supabase initialization, environment variable status, and live reachability without exposing credentials."
        action={
          <button
            type="button"
            onClick={() => void refreshHealth()}
            disabled={isChecking}
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isChecking ? 'Checking...' : 'Recheck Status'}</span>
          </button>
        }
      />

      <StatusSurface
        tone={statusTone}
        title={statusTitle}
        description={statusDescription}
        meta={`Client: ${clientStatusLabel}${httpMeta} · Last checked: ${checkedTimestamp}`}
        action={
          !missingRequiredEnv && !isChecking && health?.connected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] px-3 py-1 text-xs font-semibold text-[var(--sq-success-text)] whitespace-nowrap">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--sq-success)]" aria-hidden="true" />
              <span>Supabase Connected</span>
            </span>
          ) : undefined
        }
      />

      {/* Environment Variable & Client Initialization Readiness */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
            Environment &amp; Client Verification
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Verifies Project URL, Anon/Publishable key detection, and Supabase client initialization. Credential values are never displayed.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-subtle)]">
                <th className="py-3 px-5">Check</th>
                <th className="py-3 px-5">State</th>
                <th className="py-3 px-5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sq-border-subtle)] text-sm">
              <tr className="hover:bg-[var(--sq-surface-hover)] transition-colors">
                <td className="py-3.5 px-5 font-mono text-xs text-[var(--sq-text-strong)]">
                  VITE_SUPABASE_URL
                </td>
                <td className="py-3.5 px-5">
                  <span
                    className={
                      configStatus.hasUrl && configStatus.urlValid
                        ? 'text-[var(--sq-success-text)] font-semibold'
                        : configStatus.hasUrl
                          ? 'text-[var(--sq-danger-text)] font-semibold'
                          : 'text-[var(--sq-warn-text)] font-semibold'
                    }
                  >
                    {configStatus.hasUrl
                      ? configStatus.urlValid
                        ? 'Configured'
                        : 'Invalid URL'
                      : 'Not set'}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-[var(--sq-text-muted)]">
                  Public Supabase project HTTPS URL (optional during initial preview)
                </td>
              </tr>
              <tr className="hover:bg-[var(--sq-surface-hover)] transition-colors">
                <td className="py-3.5 px-5 font-mono text-xs text-[var(--sq-text-strong)]">
                  {configStatus.activeKeyVar ??
                    'VITE_SUPABASE_ANON_KEY (fallback: VITE_SUPABASE_PUBLISHABLE_KEY)'}
                </td>
                <td className="py-3.5 px-5">
                  <span
                    className={
                      configStatus.hasKey && !configStatus.keyRejectedReason
                        ? 'text-[var(--sq-success-text)] font-semibold'
                        : configStatus.keyRejectedReason
                          ? 'text-[var(--sq-danger-text)] font-semibold'
                          : 'text-[var(--sq-warn-text)] font-semibold'
                    }
                  >
                    {configStatus.keyRejectedReason
                      ? 'Rejected (secret key)'
                      : configStatus.hasKey
                        ? 'Configured'
                        : 'Not set'}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-[var(--sq-text-muted)]">
                  {configStatus.keyRejectedReason ??
                    'Public Supabase Anon key (or Publishable key fallback) protected by Row Level Security'}
                </td>
              </tr>
              <tr className="hover:bg-[var(--sq-surface-hover)] transition-colors">
                <td className="py-3.5 px-5 font-mono text-xs text-[var(--sq-text-strong)]">
                  src/lib/supabase.ts
                </td>
                <td className="py-3.5 px-5">
                  <span
                    className={
                      configStatus.clientInitialized
                        ? 'text-[var(--sq-success-text)] font-semibold'
                        : 'text-[var(--sq-warn-text)] font-semibold'
                    }
                  >
                    {clientStatusLabel}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-[var(--sq-text-muted)]">
                  {configStatus.clientInitialized
                    ? `Centralized Supabase client is active (source: ${
                        configStatus.configSource === 'runtime_server'
                          ? 'Server Runtime Config'
                          : 'Vite Build Environment'
                      })`
                    : 'Deferred until valid Project URL and Anon/Publishable key are available'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Centralized Service Layer Readiness */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
            Centralized Supabase Service Layer
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            All future database, authentication, storage, and realtime calls route through these services.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-subtle)]">
                <th className="py-3 px-5">Capability</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5">Service Module</th>
                <th className="py-3 px-5">Role in SmartQ 2.0</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sq-border-subtle)] text-sm">
              {CAPABILITY_ROWS.map((row) => {
                const state = formatCapabilityStatus(health?.capabilities[row.key]);
                return (
                  <tr
                    key={row.key}
                    className="hover:bg-[var(--sq-surface-hover)] transition-colors"
                  >
                    <td className="py-3.5 px-5 font-medium text-[var(--sq-text-strong)]">
                      {row.name}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className={state.toneClass}>{state.label}</span>
                    </td>
                    <td className="py-3.5 px-5 font-mono text-xs text-[var(--sq-text-muted)]">
                      {row.servicePath}
                    </td>
                    <td className="py-3.5 px-5 text-[var(--sq-text-muted)]">{row.purpose}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Module Boundaries */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
            Separated Application Modules
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Customer, Business Owner/Staff, and Admin workspaces remain decoupled for scalable development.
          </p>
        </div>

        <div className="divide-y divide-[var(--sq-border-subtle)]">
          {MODULE_BOUNDARIES.map((mod) => (
            <div
              key={mod.route}
              className="px-5 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h3 className="text-sm font-semibold text-[var(--sq-text-strong)]">
                    {mod.title}
                  </h3>
                  <span className="text-[var(--sq-border-strong)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-xs text-[var(--sq-text-subtle)]">
                    {mod.directory}
                  </span>
                </div>
                <p className="text-sm text-[var(--sq-text-muted)]">{mod.summary}</p>
              </div>
              <Link
                to={mod.route}
                className="sq-btn-secondary inline-flex items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Open Module
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
