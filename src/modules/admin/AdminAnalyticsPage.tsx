import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { StatusSurface } from '../../components';
import { adminService, type AdminCoverageOverview, type DistributionBucket } from '../../services';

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
  const [overview, setOverview] = useState<AdminCoverageOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    const res = await adminService.getCoverageOverview();
    if (res.error) {
      setErrorMessage(res.error);
      setOverview(null);
    } else {
      setErrorMessage(null);
      setOverview(res.data);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            Coverage Overview &amp; Audit Logs
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Live business counts, locality and ward distribution, and recent governance events from
            public.admin_logs.
          </p>
        </div>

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

      {errorMessage ? (
        <StatusSurface tone="error" title="Could not load coverage metrics" description={errorMessage} />
      ) : null}

      {isLoading || !overview ? (
        <div className="h-44 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
      ) : (
        <>
          {/* Live KPI Strip */}
          <dl className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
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
          </dl>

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
                  Latest administrative approvals, rejections, and bulk import events from
                  public.admin_logs.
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
                          {log.target_table ?? '—'}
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
