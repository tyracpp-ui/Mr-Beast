import { AlertTriangle, Download, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { buildAdminGovernanceReportCsv, triggerCsvDownload } from '../../lib/reports';
import {
  adminService,
  type AdminCoverageOverview,
  type AdminPlatformOverview,
  type DistributionBucket,
  type UserRole,
} from '../../services';

function DistributionSection({
  title,
  subtitle,
  buckets,
  total,
}: {
  title: string;
  subtitle: string;
  buckets: DistributionBucket[];
  total: number;
}) {
  return (
    <section className="sq-glass-card overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--sq-border)]">
        <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">{title}</h2>
        <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">{subtitle}</p>
      </div>

      {buckets.length === 0 ? (
        <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">No business records found yet.</p>
      ) : (
        <div className="divide-y divide-[var(--sq-border)]">
          {buckets.map((bucket) => {
            const pct = total > 0 ? Math.round((bucket.count / total) * 100) : 0;
            return (
              <div key={bucket.label} className="px-5 py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="font-semibold text-[var(--sq-text-strong)] truncate">
                    {bucket.label}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0">
                    {bucket.count} ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--sq-surface-muted)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--sq-accent)]"
                    style={{ width: `${Math.max(2, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function AdminAnalyticsPage() {
  const { user } = useAuth();

  const [overview, setOverview] = useState<AdminCoverageOverview | null>(null);
  const [platform, setPlatform] = useState<AdminPlatformOverview | null>(null);
  const [platformError, setPlatformError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [roleFeedback, setRoleFeedback] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    const [coverageRes, platformRes] = await Promise.all([
      adminService.getCoverageOverview(),
      adminService.getPlatformOverview(),
    ]);

    if (coverageRes.error) {
      setErrorMessage(coverageRes.error);
      setOverview(null);
    } else {
      setErrorMessage(null);
      setOverview(coverageRes.data);
    }

    if (platformRes.error) {
      setPlatformError(platformRes.error);
      setPlatform(null);
    } else {
      setPlatformError(null);
      setPlatform(platformRes.data);
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleRoleChange = async (targetUserId: string, nextRole: UserRole) => {
    setRoleError(null);
    setRoleFeedback(null);
    setUpdatingUserId(targetUserId);

    const res = await adminService.updateUserRole(targetUserId, nextRole);
    setUpdatingUserId(null);

    if (res.error || !res.data) {
      setRoleError(res.error ?? 'Failed to update user role.');
      return;
    }

    const updated = res.data;
    setPlatform((prev) =>
      prev
        ? {
            ...prev,
            users: prev.users.map((u) => (u.id === targetUserId ? updated : u)),
          }
        : prev
    );
    setRoleFeedback(`Updated ${updated.fullName} role to "${updated.role}" and logged to admin_logs.`);
  };

  const handleExportCsv = () => {
    if (!overview) return;
    const csv = buildAdminGovernanceReportCsv(overview);
    triggerCsvDownload('smartq-admin-governance-report.csv', csv);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            Coverage, Platform Governance &amp; Audit Logs
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Live Bhopal business counts, active queues, user role management, abuse signals, and
            public.admin_logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {overview ? (
            <button
              type="button"
              onClick={handleExportCsv}
              className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
              <span>Export Governance CSV</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={isLoading}
            className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMessage ? (
        <StatusSurface tone="error" title="Could not load coverage metrics" description={errorMessage} />
      ) : null}

      {isLoading || !overview ? (
        <div className="h-44 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
      ) : (
        <>
          {/* Live KPI Strip */}
          <dl className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
            <div className="sq-pastel-lavender rounded-3xl p-5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Total Businesses</dt>
              <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {overview.totalBusinesses}
              </dd>
            </div>
            <div className="sq-pastel-teal rounded-3xl p-5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                Verified / Bookable
              </dt>
              <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)]">
                {overview.verifiedOrBookableCount}
              </dd>
            </div>
            <div className="sq-pastel-peach rounded-3xl p-5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                Pending / Unverified
              </dt>
              <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-warn-text)]">
                {overview.pendingOrUnverifiedCount}
              </dd>
            </div>
            <div className="sq-pastel-blush rounded-3xl p-5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Rejected</dt>
              <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-danger-text)]">
                {overview.rejectedCount}
              </dd>
            </div>
            <div className="sq-pastel-ivory rounded-3xl p-5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                OSM Directory (Map-Only)
              </dt>
              <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {platform ? platform.osmListingsCount : '—'}
              </dd>
            </div>
          </dl>

          {platformError ? (
            <StatusSurface
              tone="warning"
              title="Server governance monitor unavailable"
              description={platformError}
            />
          ) : null}

          {platform ? (
            <>
              {/* Live Queue Monitor & Abuse Signals */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="sq-glass-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                        Live Platform Queue Monitor (IST Today)
                      </h2>
                      <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                        Real-time active and completed queue volume across bookable businesses.
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                      {platform.liveQueueMonitor.length} active
                    </span>
                  </div>
                  {platform.liveQueueMonitor.length === 0 ? (
                    <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
                      No active or completed queue tokens recorded today.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                            <th className="py-2.5 px-5">Business</th>
                            <th className="py-2.5 px-4 text-right">Active</th>
                            <th className="py-2.5 px-5 text-right">Completed Today</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--sq-border)] text-xs">
                          {platform.liveQueueMonitor.map((q) => (
                            <tr key={q.businessId}>
                              <td className="py-2.5 px-5 font-semibold text-[var(--sq-text-strong)]">
                                {q.businessName}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[var(--sq-accent)]">
                                {q.activeCount}
                              </td>
                              <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[var(--sq-success-text)]">
                                {q.completedToday}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="sq-glass-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-[var(--sq-warn-text)] shrink-0" aria-hidden="true" />
                      <div>
                        <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                          Abuse &amp; No-Show Alerts (7 Days)
                        </h2>
                        <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                          Accounts with repeated cancellations or no-shows (&ge;3 &amp; &ge;50%).
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                      {platform.abuseSignals.length}
                    </span>
                  </div>
                  {platform.abuseSignals.length === 0 ? (
                    <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
                      No elevated cancellation or no-show signals detected in the past 7 days.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--sq-border)]">
                      {platform.abuseSignals.map((sig) => (
                        <li
                          key={`${sig.subjectType}-${sig.subjectId}`}
                          className="px-5 py-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-semibold text-[var(--sq-text-strong)] flex items-center gap-1.5">
                              <AlertTriangle
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  sig.severity === 'high'
                                    ? 'text-[var(--sq-danger-text)]'
                                    : 'text-[var(--sq-warn-text)]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{sig.subjectName}</span>
                            </p>
                            <p className="text-[var(--sq-text-muted)]">{sig.reason}</p>
                          </div>
                          <span
                            className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold uppercase shrink-0 ${
                              sig.severity === 'high'
                                ? 'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]'
                                : 'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)]'
                            }`}
                          >
                            {sig.severity}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* User Directory & Role Governance */}
              <section className="sq-glass-card overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                    <div>
                      <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                        User Directory &amp; Role Governance
                      </h2>
                      <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                        Manage SmartQ user roles (audit-logged; admin self-demotion is blocked).
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                    {platform.users.length} users
                  </span>
                </div>

                {roleError ? (
                  <div className="p-4 border-b border-[var(--sq-border)]">
                    <StatusSurface tone="error" title="Role update rejected" description={roleError} />
                  </div>
                ) : null}

                {roleFeedback ? (
                  <div className="p-4 border-b border-[var(--sq-border)]">
                    <StatusSurface tone="success" title="Role updated" description={roleFeedback} />
                  </div>
                ) : null}

                {platform.users.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
                    No user profiles returned.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                          <th className="py-2.5 px-5">Name</th>
                          <th className="py-2.5 px-4">Email</th>
                          <th className="py-2.5 px-4">Account</th>
                          <th className="py-2.5 px-5">Role</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--sq-border)] text-xs">
                        {platform.users.map((u) => {
                          const isSelf = user?.id === u.id;
                          const isSaving = updatingUserId === u.id;
                          return (
                            <tr key={u.id} className="hover:bg-[var(--sq-surface-soft)]">
                              <td className="py-2.5 px-5 font-semibold text-[var(--sq-text-strong)] whitespace-nowrap">
                                {u.fullName}
                                {isSelf ? ' (You)' : ''}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-[var(--sq-text-muted)] whitespace-nowrap">
                                {u.email || '—'}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap text-[var(--sq-text-muted)]">
                                {u.isDemo ? 'Demo Sandbox' : 'Standard'}
                              </td>
                              <td className="py-2.5 px-5 whitespace-nowrap">
                                <label htmlFor={`role-${u.id}`} className="sr-only">
                                  Role for {u.fullName}
                                </label>
                                <select
                                  id={`role-${u.id}`}
                                  value={u.role}
                                  disabled={isSelf || isSaving}
                                  onChange={(e) =>
                                    void handleRoleChange(u.id, e.target.value as UserRole)
                                  }
                                  className="sq-input min-h-[36px] px-2.5 py-1 text-xs font-semibold disabled:opacity-60"
                                >
                                  <option value="customer">customer</option>
                                  <option value="business_owner">business_owner</option>
                                  <option value="staff">staff</option>
                                  <option value="admin">admin</option>
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          ) : null}

          {/* Locality & Ward Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <DistributionSection
              title="Locality Distribution"
              subtitle="Top Bhopal localities represented in public.businesses."
              buckets={overview.localityDistribution}
              total={overview.totalBusinesses}
            />
            <DistributionSection
              title="Ward Distribution"
              subtitle="Municipal ward coverage across public.businesses."
              buckets={overview.wardDistribution}
              total={overview.totalBusinesses}
            />
          </div>

          {/* Recent Admin Audit Logs */}
          <section className="sq-glass-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Recent Audit Logs
                </h2>
                <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                  Latest administrative approvals, rejections, role changes, and bulk import events
                  from public.admin_logs.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                {overview.recentLogs.length} entries
              </span>
            </div>

            {overview.recentLogs.length === 0 ? (
              <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
                No audit log records have been recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                      <th className="py-2.5 px-5">Timestamp</th>
                      <th className="py-2.5 px-5">Action</th>
                      <th className="py-2.5 px-5">Target</th>
                      <th className="py-2.5 px-5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sq-border)] text-xs">
                    {overview.recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[var(--sq-surface-soft)]">
                        <td className="py-3 px-5 font-mono tabular-nums text-[var(--sq-text-muted)] whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="py-3 px-5 font-mono font-semibold text-[var(--sq-text-strong)] whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-5 font-mono text-[var(--sq-text-muted)] whitespace-nowrap">
                          {log.target_type ?? '—'}
                          {log.target_id ? ` · ${log.target_id.slice(0, 8)}` : ''}
                        </td>
                        <td className="py-3 px-5 text-[var(--sq-text)] max-w-md truncate">
                          {log.details ? JSON.stringify(log.details) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

