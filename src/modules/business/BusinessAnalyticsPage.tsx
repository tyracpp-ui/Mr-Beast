import {
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  HeartHandshake,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusSurface } from '../../components';
import {
  computeQueueCapacityIntelligence,
  computeSmartQueueInsights,
} from '../../lib/businessIntelligence';
import { formatCurrencyAmount } from '../../lib/orders';
import { isPriorityToken } from '../../lib/priority';
import {
  buildOwnerQueueReportCsv,
  buildOwnerRevenueReportCsv,
  triggerCsvDownload,
} from '../../lib/reports';
import { getSupabaseClient, sanitizeSupabaseError } from '../../lib/supabase';
import {
  mapTokenRow,
  ownerService,
  type BusinessCounterItem,
  type BusinessDashboardPayload,
  type BusinessDiscoveryItem,
  type QueueTokenRecord,
} from '../../services';

interface BusinessAnalyticsPageProps {
  business: BusinessDiscoveryItem | null;
}

export function BusinessAnalyticsPage({ business }: BusinessAnalyticsPageProps) {
  const [tokens, setTokens] = useState<QueueTokenRecord[]>([]);
  const [counters, setCounters] = useState<BusinessCounterItem[]>([]);
  const [dashboard, setDashboard] = useState<BusinessDashboardPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadAnalyticsData = useCallback(async () => {
    if (!business?.id) {
      setTokens([]);
      setCounters([]);
      setDashboard(null);
      setIsLoading(false);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setTokens([]);
      setErrorMessage('Supabase not connected yet.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [tokensRes, servicesRes, countersRes, dashRes] = await Promise.all([
      client
        .from('queue_tokens')
        .select('*')
        .eq('business_id', business.id)
        .gte('created_at', sevenDaysAgo)
        .order('created_at', { ascending: false })
        .limit(1000),
      ownerService.listServices(business.id),
      ownerService.listCounters(business.id),
      ownerService.getBusinessDashboard(business.id, 7),
    ]);

    if (tokensRes.error) {
      setErrorMessage(sanitizeSupabaseError(tokensRes.error.message));
      setTokens([]);
      setIsLoading(false);
      return;
    }

    const serviceNameById = new Map<string, string>();
    for (const s of servicesRes.data ?? []) {
      serviceNameById.set(s.id, s.name);
    }
    const counterList = countersRes.data ?? [];
    const counterNameById = new Map<string, string>();
    for (const c of counterList) {
      counterNameById.set(c.id, c.name);
    }

    const mappedTokens = ((tokensRes.data ?? []) as Record<string, unknown>[]).map((raw) => {
      const base = mapTokenRow(raw);
      return {
        ...base,
        service_name: base.service_id ? serviceNameById.get(base.service_id) ?? null : null,
        counter_name: base.counter_id ? counterNameById.get(base.counter_id) ?? null : null,
      };
    });

    setTokens(mappedTokens);
    setCounters(counterList);
    setDashboard(dashRes.error ? null : dashRes.data);
    setIsLoading(false);
  }, [business?.id]);

  useEffect(() => {
    void loadAnalyticsData();
  }, [loadAnalyticsData]);

  const insights = useMemo(() => computeSmartQueueInsights(tokens), [tokens]);
  const capacity = useMemo(
    () => computeQueueCapacityIntelligence({ tokens, counters }),
    [tokens, counters]
  );

  const metrics = useMemo(() => {
    let completedCount = 0;
    let cancelledCount = 0;
    let noShowCount = 0;
    let priorityCount = 0;

    for (const token of tokens) {
      if (token.status === 'completed') completedCount += 1;
      if (token.status === 'cancelled') cancelledCount += 1;
      if (token.status === 'no_show') noShowCount += 1;
      if (isPriorityToken(token)) priorityCount += 1;
    }

    const total = tokens.length;
    const finalized = completedCount + cancelledCount + noShowCount;
    const completionRate = finalized > 0 ? Math.round((completedCount / finalized) * 100) : null;
    const maxHourCount = insights.hourlyDistribution.reduce(
      (max, item) => Math.max(max, item.count),
      1
    );

    return {
      total,
      completedCount,
      cancelledCount,
      noShowCount,
      completionRate,
      priorityCount,
      maxHourCount,
    };
  }, [tokens, insights.hourlyDistribution]);

  if (!business) {
    return (
      <StatusSurface
        tone="warning"
        title="Set up your business profile first"
        description="Create your business profile to view live 7-day queue performance analytics."
        action={
          <Link
            to="/business/setup"
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            Go to Setup
          </Link>
        }
      />
    );
  }

  const paidRevenue = dashboard?.summary.paidRevenue ?? 0;
  const paidOrderCount = dashboard?.summary.paidOrderCount ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            7-Day Queue &amp; Revenue Intelligence
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Live queue trends, observed wait &amp; service durations, counter capacity, and verified paid order revenue for {business.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tokens.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  `${business.slug || 'business'}-7d-queue-analytics.csv`,
                  buildOwnerQueueReportCsv(business.name, tokens)
                )
              }
              className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Queue CSV</span>
            </button>
          ) : null}

          {dashboard ? (
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  `${business.slug || 'business'}-7d-revenue.csv`,
                  buildOwnerRevenueReportCsv(
                    business.name,
                    dashboard.summary,
                    dashboard.recentOrders
                  )
                )
              }
              className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Revenue CSV</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void loadAnalyticsData()}
            disabled={isLoading}
            className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load analytics"
          description={errorMessage}
        />
      ) : null}

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-5" role="status" aria-live="polite">
          {[1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="sq-glass-card h-28 animate-pulse" />
          ))}
        </div>
      ) : metrics.total === 0 && paidOrderCount === 0 ? (
        <section className="sq-glass-card p-6 sm:p-8 text-center space-y-2.5">
          <BarChart3 className="h-8 w-8 mx-auto text-[var(--sq-accent)]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
            No queue or order activity recorded in the last 7 days
          </h3>
          <p className="text-xs text-[var(--sq-text-muted)] max-w-md mx-auto leading-relaxed">
            As customers book tokens or place pickup orders, completion rates, wait trends, counter load, and paid revenue will appear here automatically.
          </p>
        </section>
      ) : (
        <>
          {/* KPI Summary Grid */}
          <dl className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
            <div className="sq-pastel-teal rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>7-Day Tokens</span>
              </dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {insights.sevenDayTokens}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                Today: {insights.todayTokens} · Avg {insights.dailyAverage7d}/day
              </p>
            </div>

            <div className="sq-pastel-peach rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--sq-success-text)]" aria-hidden="true" />
                <span>Completion Rate</span>
              </dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)]">
                {metrics.completionRate !== null ? `${metrics.completionRate}%` : '—'}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                {metrics.completedCount} done · {metrics.noShowCount} no-show
              </p>
            </div>

            <div className="sq-pastel-lavender rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--sq-accent-2)]" aria-hidden="true" />
                <span>Avg Wait / Service</span>
              </dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {insights.avgWaitMinutes !== null ? `${insights.avgWaitMinutes}m` : '—'}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                Service:{' '}
                {insights.avgServiceMinutes !== null ? `${insights.avgServiceMinutes}m` : '—'}
              </p>
            </div>

            <div className="sq-pastel-blush rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <HeartHandshake className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Senior Priority</span>
              </dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {insights.prioritySharePct !== null ? `${insights.prioritySharePct}%` : '0%'}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                {metrics.priorityCount} priority token{metrics.priorityCount === 1 ? '' : 's'}
              </p>
            </div>

            <div className="sq-pastel-ivory rounded-2xl border p-4 space-y-1 col-span-2 sm:col-span-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>7-Day Paid Revenue</span>
              </dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {formatCurrencyAmount(paidRevenue)}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                {paidOrderCount} paid order{paidOrderCount === 1 ? '' : 's'}
              </p>
            </div>
          </dl>

          {/* Smart Queue Insights & Capacity Intelligence */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="sq-glass-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--sq-text-strong)] flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                  <span>Demand &amp; Service Insights</span>
                </h3>
                {insights.trendVsDailyAvgPct !== null ? (
                  <span className="text-xs font-mono font-semibold text-[var(--sq-text-muted)]">
                    Today vs 7d avg:{' '}
                    {insights.trendVsDailyAvgPct >= 0
                      ? `+${insights.trendVsDailyAvgPct}%`
                      : `${insights.trendVsDailyAvgPct}%`}
                  </span>
                ) : null}
              </div>

              <div className="text-xs text-[var(--sq-text-muted)]">
                {insights.peakHourLabel
                  ? `Busiest hour (IST): ${insights.peakHourLabel} (${insights.peakHourCount} tokens)`
                  : 'Waiting for hourly distribution samples.'}
              </div>

              {insights.topServices.length > 0 ? (
                <div className="divide-y divide-[var(--sq-border)] border-t border-[var(--sq-border)] text-xs">
                  {insights.topServices.map((svc) => (
                    <div key={svc.serviceName} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-semibold text-[var(--sq-text-strong)] truncate">
                        {svc.serviceName}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0">
                        {svc.count} tokens
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="sq-glass-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Counter Capacity Intelligence
                </h3>
                <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                  {capacity.activeCounterCount} active · {capacity.totalActiveTokens} waiting/serving
                </span>
              </div>

              {capacity.counters.length === 0 ? (
                <p className="text-xs text-[var(--sq-text-muted)]">No counters configured yet.</p>
              ) : (
                <div className="divide-y divide-[var(--sq-border)] text-xs">
                  {capacity.counters.map((ctr) => (
                    <div key={ctr.counterId} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-semibold text-[var(--sq-text-strong)] truncate">
                        {ctr.counterName}
                      </span>
                      <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                        <span className="text-[var(--sq-text-muted)]">
                          {ctr.assignedActiveCount} active ({ctr.loadSharePct}%)
                        </span>
                        <span
                          className={`font-sans font-semibold ${
                            ctr.statusNote === 'Overloaded'
                              ? 'text-[var(--sq-danger-text)]'
                              : ctr.statusNote === 'Closed'
                                ? 'text-[var(--sq-text-subtle)]'
                                : 'text-[var(--sq-success-text)]'
                          }`}
                        >
                          {ctr.statusNote}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {capacity.recommendations.length > 0 ? (
                <ul className="space-y-1.5 pt-2 border-t border-[var(--sq-border)] text-xs text-[var(--sq-warn-text)]">
                  {capacity.recommendations.map((rec, idx) => (
                    <li key={idx}>• {rec}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          </div>

          {/* Outcome Breakdown */}
          <section className="sq-glass-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
              Outcome Breakdown (Last 7 Days)
            </h3>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-3">
                <p className="text-xs text-[var(--sq-text-muted)]">Completed</p>
                <p className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)]">
                  {metrics.completedCount}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-3">
                <p className="text-xs text-[var(--sq-text-muted)]">Cancelled</p>
                <p className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[var(--sq-warn-text)]">
                  {metrics.cancelledCount}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-3">
                <p className="text-xs text-[var(--sq-text-muted)]">No-Show</p>
                <p className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[var(--sq-danger-text)]">
                  {metrics.noShowCount}
                </p>
              </div>
            </div>
          </section>

          {/* Peak Hours Distribution (IST) */}
          {insights.hourlyDistribution.length > 0 ? (
            <section className="sq-glass-card p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Peak Check-In Hours (IST)
                </h3>
                <p className="text-xs text-[var(--sq-text-muted)]">
                  Token volume grouped by hour of booking in Asia/Kolkata time across the last 7 days.
                </p>
              </div>
              <div className="space-y-2.5">
                {insights.hourlyDistribution.map((bucket) => {
                  const widthPct = Math.max(
                    6,
                    Math.round((bucket.count / metrics.maxHourCount) * 100)
                  );
                  return (
                    <div key={bucket.hour} className="flex items-center gap-3 text-xs">
                      <span className="w-14 font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0">
                        {bucket.label}
                      </span>
                      <div className="flex-1 h-3 rounded-full bg-[var(--sq-surface-soft)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--sq-accent)]"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-mono font-bold tabular-nums text-[var(--sq-text-strong)] shrink-0">
                        {bucket.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
