import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusSurface } from '../../components';
import {
  buildOnboardingChecklist,
  computeBusinessOperationalHealth,
  computeCustomerRetentionSummary,
  computeQueueCapacityIntelligence,
  isOsmListing,
} from '../../lib/businessIntelligence';
import { ORDER_STATUS_META, PAYMENT_STATUS_META, formatCurrencyAmount } from '../../lib/orders';
import { TOKEN_STATUS_META } from '../../lib/queue';
import {
  buildOwnerCustomerActivityCsv,
  buildOwnerQueueReportCsv,
  buildOwnerRevenueReportCsv,
  triggerCsvDownload,
} from '../../lib/reports';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  ownerService,
  realtimeService,
  type BusinessCounterItem,
  type BusinessCustomerRecord,
  type BusinessDashboardPayload,
  type BusinessDiscoveryItem,
  type BusinessServiceItem,
} from '../../services';

interface BusinessOverviewPageProps {
  business: BusinessDiscoveryItem | null;
}

export function BusinessOverviewPage({ business }: BusinessOverviewPageProps) {
  const [dashboard, setDashboard] = useState<BusinessDashboardPayload | null>(null);
  const [customers, setCustomers] = useState<BusinessCustomerRecord[]>([]);
  const [services, setServices] = useState<BusinessServiceItem[]>([]);
  const [counters, setCounters] = useState<BusinessCounterItem[]>([]);
  const [windowDays, setWindowDays] = useState<number>(30);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!business?.id) {
      setDashboard(null);
      setCustomers([]);
      setServices([]);
      setCounters([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    const [dashRes, custRes, svcRes, ctrRes] = await Promise.all([
      ownerService.getBusinessDashboard(business.id, windowDays),
      ownerService.getBusinessCustomers(business.id),
      ownerService.listServices(business.id),
      ownerService.listCounters(business.id),
    ]);

    if (!dashRes.connected) {
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (dashRes.error) {
      setErrorMessage(dashRes.error);
      setDashboard(null);
      setIsLoading(false);
      return;
    }

    setDashboard(dashRes.data);
    setCustomers(custRes.data ?? []);
    setServices(svcRes.data ?? []);
    setCounters(ctrRes.data ?? []);
    setIsLoading(false);
  }, [business?.id, windowDays]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!isSupabaseConfigured || !business?.id) return;
    const tokenSub = realtimeService.subscribeToTableChanges({
      channelName: `owner-overview-tokens-${business.id}`,
      table: 'queue_tokens',
      filter: `business_id=eq.${business.id}`,
      event: '*',
      onChange: () => {
        void loadOverview();
      },
    });
    const orderSub = realtimeService.subscribeToTableChanges({
      channelName: `owner-overview-orders-${business.id}`,
      table: 'orders',
      filter: `business_id=eq.${business.id}`,
      event: '*',
      onChange: () => {
        void loadOverview();
      },
    });
    return () => {
      void realtimeService.unsubscribeChannel(tokenSub.channel);
      void realtimeService.unsubscribeChannel(orderSub.channel);
    };
  }, [business?.id, loadOverview]);

  const onboarding = useMemo(
    () => buildOnboardingChecklist({ business, services, counters }),
    [business, services, counters]
  );

  const healthAlerts = useMemo(
    () =>
      computeBusinessOperationalHealth({
        business,
        services,
        counters,
        tokens: dashboard?.recentTokens ?? [],
      }),
    [business, services, counters, dashboard?.recentTokens]
  );

  const capacity = useMemo(
    () =>
      computeQueueCapacityIntelligence({
        tokens: dashboard?.recentTokens ?? [],
        counters,
      }),
    [dashboard?.recentTokens, counters]
  );

  const retention = useMemo(
    () => computeCustomerRetentionSummary({ customers }),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.maskedEmail && c.maskedEmail.toLowerCase().includes(q))
    );
  }, [customers, customerSearch]);

  if (!business) {
    return (
      <StatusSurface
        tone="warning"
        title="Set up your business profile first"
        description="Create your shop profile, add at least one service and counter, and start receiving live customer tokens and orders."
        action={
          <Link
            to="/business/setup"
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            Create Business Profile
          </Link>
        }
      />
    );
  }

  const osmListing = isOsmListing(business) || Boolean(dashboard?.isOsmUnverified);
  const summary = dashboard?.summary;
  const hasAnyActivity = Boolean(
    summary &&
      (summary.todayBookings > 0 ||
        summary.completedVisits > 0 ||
        summary.cancelledBookings > 0 ||
        summary.noShows > 0 ||
        summary.totalOrders > 0 ||
        customers.length > 0)
  );

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            Customer &amp; Operations Overview
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Real-time customer records, today&apos;s IST queue volume, service breakdown, and verified paid order revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="overview-window-select" className="sr-only">
            Reporting window
          </label>
          <select
            id="overview-window-select"
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="sq-input min-h-[40px] px-3 py-1.5 text-xs font-semibold"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={isLoading}
            className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Unverified OSM Notice */}
      {osmListing ? (
        <StatusSurface
          tone="warning"
          title="OpenStreetMap Directory Listing (Non-Bookable)"
          description="Listings sourced from OpenStreetMap remain map-directory entries only and do not receive live SmartQ customer bookings or synthetic activity."
        />
      ) : null}

      {/* Explicit Query Error (Never mask failed queries as zeroes) */}
      {errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load business dashboard data"
          description={errorMessage}
        />
      ) : null}

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4" role="status" aria-live="polite">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="sq-glass-card h-28 animate-pulse" />
          ))}
        </div>
      ) : !errorMessage && summary ? (
        <>
          {/* Primary KPI Grid */}
          <dl className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="sq-pastel-lavender rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Total Customers</dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {summary.totalCustomers}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                {retention.repeatCustomers} repeat
              </p>
            </div>

            <div className="sq-pastel-teal rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Today&apos;s Bookings</dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {summary.todayBookings}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                {summary.activeQueueTokens} active now
              </p>
            </div>

            <div className="sq-pastel-peach rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Completed Visits</dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)]">
                {summary.completedVisits}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                Last {summary.windowDays}d
              </p>
            </div>

            <div className="sq-pastel-ivory rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Cancelled</dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-warn-text)]">
                {summary.cancelledBookings}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                Last {summary.windowDays}d
              </p>
            </div>

            <div className="sq-pastel-blush rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">No-Shows</dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-danger-text)]">
                {summary.noShows}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                Last {summary.windowDays}d
              </p>
            </div>

            <div className="sq-pastel-teal rounded-2xl border p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1">
                <Wallet className="h-3.5 w-3.5 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                <span>Paid Revenue</span>
              </dt>
              <dd className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {formatCurrencyAmount(summary.paidRevenue)}
              </dd>
              <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                {summary.paidOrderCount} paid order{summary.paidOrderCount === 1 ? '' : 's'}
              </p>
            </div>
          </dl>

          {/* Operational Health Alerts + Onboarding Progress */}
          {(healthAlerts.length > 0 || onboarding.completedCount < onboarding.totalCount) ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {healthAlerts.length > 0 ? (
                <section className="sq-glass-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[var(--sq-text-strong)] flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-[var(--sq-warn-text)] shrink-0" aria-hidden="true" />
                    <span>Operational Health &amp; Capacity</span>
                  </h3>
                  <ul className="space-y-2.5 text-xs">
                    {healthAlerts.map((alert) => (
                      <li
                        key={alert.id}
                        className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <p className="font-bold text-[var(--sq-text-strong)]">{alert.title}</p>
                          <p className="text-[var(--sq-text-muted)] leading-relaxed">{alert.detail}</p>
                        </div>
                        {alert.actionRoute && alert.actionLabel ? (
                          <Link
                            to={alert.actionRoute}
                            className="font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap shrink-0"
                          >
                            {alert.actionLabel}
                          </Link>
                        ) : null}
                      </li>
                    ))}
                    {capacity.recommendations.map((rec, i) => (
                      <li
                        key={`cap-${i}`}
                        className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3 text-[var(--sq-text)]"
                      >
                        {rec}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {onboarding.completedCount < onboarding.totalCount ? (
                <section className="sq-glass-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                      Setup Completion Checklist
                    </h3>
                    <span className="text-xs font-mono font-bold text-[var(--sq-accent)]">
                      {onboarding.percentComplete}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--sq-surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--sq-accent)]"
                      style={{ width: `${onboarding.percentComplete}%` }}
                    />
                  </div>
                  <ul className="space-y-2 text-xs">
                    {onboarding.steps.map((step) => (
                      <li key={step.id} className="flex items-center justify-between gap-2">
                        <span
                          className={`flex items-center gap-2 ${
                            step.completed
                              ? 'text-[var(--sq-text-muted)] line-through'
                              : 'font-semibold text-[var(--sq-text-strong)]'
                          }`}
                        >
                          <CheckCircle2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              step.completed ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-text-subtle)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{step.label}</span>
                        </span>
                        {!step.completed ? (
                          <Link
                            to={step.actionRoute}
                            className="font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap shrink-0"
                          >
                            Fix →
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          ) : null}

          {/* Empty State if zero customer activity */}
          {!hasAnyActivity ? (
            <section className="sq-glass-card p-6 sm:p-8 text-center space-y-3">
              <Users className="h-8 w-8 mx-auto text-[var(--sq-accent)]" aria-hidden="true" />
              <h3 className="text-base font-bold text-[var(--sq-text-strong)]">
                No customer bookings or orders recorded yet
              </h3>
              <p className="text-xs text-[var(--sq-text-muted)] max-w-lg mx-auto leading-relaxed">
                Make sure at least one active service and counter are configured, verify your listing
                is bookable, and share your Shop QR poster so customers can book digital tokens.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link
                  to="/business/setup"
                  className="sq-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  <span>Configure Services &amp; Counters</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/business/qr"
                  className="sq-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  <span>Open Shop QR Poster</span>
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* CSV Report Export Strip */}
              <section className="sq-glass-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <p className="font-bold text-[var(--sq-text-strong)]">Smart CSV Report Exports</p>
                  <p className="text-[var(--sq-text-muted)]">
                    Download sanitized CSV snapshots for queues, customers, and verified paid revenue.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerCsvDownload(
                        `${business.slug || 'business'}-queue-report.csv`,
                        buildOwnerQueueReportCsv(business.name, dashboard.recentTokens)
                      )
                    }
                    className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Queue CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCsvDownload(
                        `${business.slug || 'business'}-customers.csv`,
                        buildOwnerCustomerActivityCsv(business.name, customers)
                      )
                    }
                    className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Customers CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCsvDownload(
                        `${business.slug || 'business'}-revenue.csv`,
                        buildOwnerRevenueReportCsv(business.name, summary, dashboard.recentOrders)
                      )
                    }
                    className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Revenue CSV</span>
                  </button>
                </div>
              </section>

              {/* Customer Directory & Activity */}
              <section className="sq-glass-card overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                      Customer Records ({customers.length})
                    </h3>
                    <p className="text-xs text-[var(--sq-text-muted)]">
                      Customers who have booked queue tokens or placed pickup orders at {business.name}.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <label htmlFor="owner-customer-search" className="sr-only">
                      Search customers
                    </label>
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--sq-text-subtle)]"
                      aria-hidden="true"
                    />
                    <input
                      id="owner-customer-search"
                      type="search"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Filter by customer name..."
                      className="sq-input w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                {filteredCustomers.length === 0 ? (
                  <p className="p-5 text-xs text-[var(--sq-text-muted)]">
                    No customer records match that search.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]">
                          <th className="py-2.5 px-5 font-semibold">Customer</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Tokens</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Completed</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Cancel / No-Show</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Orders</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Paid Spend</th>
                          <th className="py-2.5 px-5 font-semibold text-right">Last Visit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--sq-border)]">
                        {filteredCustomers.slice(0, 25).map((cust) => (
                          <tr key={cust.customerId} className="hover:bg-[var(--sq-surface-soft)]">
                            <td className="py-3 px-5">
                              <p className="font-semibold text-[var(--sq-text-strong)]">
                                {cust.fullName}
                              </p>
                              {cust.maskedEmail ? (
                                <p className="font-mono text-[11px] text-[var(--sq-text-muted)]">
                                  {cust.maskedEmail}
                                </p>
                              ) : null}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                              {cust.totalTokens}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--sq-success-text)]">
                              {cust.completedVisits}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--sq-text-muted)]">
                              {cust.cancelledTokens} / {cust.noShows}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">
                              {cust.totalOrders}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[var(--sq-text-strong)]">
                              {formatCurrencyAmount(cust.totalPaidSpend)}
                            </td>
                            <td className="py-3 px-5 text-right font-mono tabular-nums text-[var(--sq-text-muted)] whitespace-nowrap">
                              {cust.lastActivityAt
                                ? new Date(cust.lastActivityAt).toLocaleDateString()
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Service-wise & Counter-wise Activity */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="sq-glass-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--sq-border)]">
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                      Service-Wise Activity
                    </h3>
                  </div>
                  {dashboard.serviceBreakdown.length === 0 ? (
                    <p className="p-5 text-xs text-[var(--sq-text-muted)]">
                      No services configured yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--sq-border)] text-xs">
                      {dashboard.serviceBreakdown.map((svc) => (
                        <div
                          key={svc.serviceId}
                          className="px-5 py-3 flex items-center justify-between gap-4"
                        >
                          <span className="font-semibold text-[var(--sq-text-strong)] truncate">
                            {svc.serviceName}
                          </span>
                          <span className="font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0">
                            {svc.totalTokens} total · {svc.completedTokens} done · {svc.activeTokens} active
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="sq-glass-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--sq-border)]">
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                      Counter-Wise Activity
                    </h3>
                  </div>
                  {dashboard.counterBreakdown.length === 0 ? (
                    <p className="p-5 text-xs text-[var(--sq-text-muted)]">
                      No counters configured yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--sq-border)] text-xs">
                      {dashboard.counterBreakdown.map((ctr) => (
                        <div
                          key={ctr.counterId}
                          className="px-5 py-3 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--sq-text-strong)]">
                              {ctr.counterName}
                            </span>
                            <span className="ml-2 text-[11px] text-[var(--sq-text-muted)]">
                              ({ctr.isActive ? 'Open' : 'Closed'})
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0">
                            {ctr.totalTokens} total · {ctr.completedTokens} done · {ctr.activeTokens} active
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Recent Queue Tokens & Recent Orders */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="sq-glass-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                      Recent Queue Bookings
                    </h3>
                    <Link
                      to="/business/queue"
                      className="text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap"
                    >
                      Open Console →
                    </Link>
                  </div>
                  {dashboard.recentTokens.length === 0 ? (
                    <p className="p-5 text-xs text-[var(--sq-text-muted)]">
                      No recent queue tokens.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--sq-border)] text-xs">
                      {dashboard.recentTokens.slice(0, 8).map((t) => {
                        const meta = TOKEN_STATUS_META[t.status] ?? TOKEN_STATUS_META.waiting;
                        return (
                          <div
                            key={t.id}
                            className="px-5 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[var(--sq-text-strong)] truncate">
                                <span className="font-mono mr-2">{t.display_token}</span>
                                {t.customer_name || 'Walk-In Customer'}
                              </p>
                              <p className="text-[11px] text-[var(--sq-text-muted)] truncate">
                                {t.service_name || 'Standard Queue'}
                                {t.counter_name ? ` · ${t.counter_name}` : ''}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className={`font-semibold ${meta.textClass}`}>{meta.label}</p>
                              <p className="font-mono text-[11px] text-[var(--sq-text-muted)]">
                                {new Date(t.created_at).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="sq-glass-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)] flex items-center gap-2">
                      <ShoppingBag className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>Recent Pickup Orders</span>
                    </h3>
                    <Link
                      to="/business/orders"
                      className="text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap"
                    >
                      Manage Orders →
                    </Link>
                  </div>
                  {dashboard.recentOrders.length === 0 ? (
                    <p className="p-5 text-xs text-[var(--sq-text-muted)]">
                      No pickup orders placed yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--sq-border)] text-xs">
                      {dashboard.recentOrders.slice(0, 8).map((o) => {
                        const oMeta = ORDER_STATUS_META[o.order_status] ?? ORDER_STATUS_META.pending;
                        const pMeta = PAYMENT_STATUS_META[o.payment_status] ?? PAYMENT_STATUS_META.pending;
                        return (
                          <div
                            key={o.id}
                            className="px-5 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[var(--sq-text-strong)] truncate">
                                {o.customer_name || 'Customer'} ·{' '}
                                <span className={oMeta.textClass}>{oMeta.label}</span>
                              </p>
                              <p className="text-[11px] text-[var(--sq-text-muted)]">
                                <span className={pMeta.textClass}>{pMeta.label}</span> ·{' '}
                                {new Date(o.created_at).toLocaleDateString()}
                              </p>
                            </div>
                            <span className="font-mono tabular-nums font-bold text-[var(--sq-text-strong)] shrink-0">
                              {formatCurrencyAmount(o.total_amount)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
