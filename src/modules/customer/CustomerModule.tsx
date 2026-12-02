import { ArrowRight, Bell, Compass, History, RefreshCw, ShoppingBag, Ticket } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { formatCompactEtaDuration } from '../../lib/eta';
import { ORDER_STATUS_META, formatCurrencyAmount } from '../../lib/orders';
import { isActiveTokenStatus } from '../../lib/queue';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  orderService,
  queueService,
  type CustomerTokenLiveView,
  type OrderRecord,
} from '../../services';

export function CustomerModule() {
  const { user, profile } = useAuth();
  const { language, t } = useLanguage();
  const { unreadCount } = useNotifications();

  const [tokens, setTokens] = useState<CustomerTokenLiveView[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadHub = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setTokens([]);
      setOrders([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const [tokensRes, ordersRes] = await Promise.all([
      queueService.getCustomerLiveTokens(user.id),
      orderService.getCustomerOrders(),
    ]);

    const firstError = tokensRes.error || ordersRes.error || null;
    setErrorMessage(firstError);
    if (!tokensRes.error) {
      setTokens(tokensRes.data ?? []);
    }
    if (!ordersRes.error) {
      setOrders(ordersRes.data ?? []);
    }
    setIsLoading(false);
  }, [user?.id]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const activeTokens = useMemo(
    () => tokens.filter((v) => isActiveTokenStatus(v.token.status)),
    [tokens]
  );
  const completedVisitsCount = useMemo(
    () => tokens.filter((v) => v.token.status === 'completed').length,
    [tokens]
  );
  const openOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.order_status !== 'completed' && o.order_status !== 'cancelled'
      ),
    [orders]
  );
  const leadToken = activeTokens[0] ?? null;
  const latestOrder = orders[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('customer.hubTitle')}
        description={
          profile?.full_name
            ? `${profile.full_name} — ${t('customer.hubDesc')}`
            : t('customer.hubDesc')
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/explore"
              className="sq-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>{t('customer.bookNewVisit')}</span>
            </Link>
            <button
              type="button"
              onClick={() => void loadHub()}
              disabled={isLoading}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{t('tokens.refresh')}</span>
            </button>
          </div>
        }
      />

      {!isSupabaseConfigured ? (
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Live customer tokens and pickup orders require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
        />
      ) : null}

      {errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load complete customer summary"
          description={errorMessage}
        />
      ) : null}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="sq-glass-card h-32 animate-pulse" />
          ))}
        </div>
      ) : (
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sq-pastel-teal rounded-3xl p-5 flex flex-col justify-between gap-3">
            <div>
              <dt className="text-xs font-semibold text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <Ticket className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>{t('customer.activeTokensCard')}</span>
              </dt>
              <dd className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {errorMessage && tokens.length === 0 ? '—' : activeTokens.length}
              </dd>
              {leadToken ? (
                <p className="mt-1 text-xs text-[var(--sq-text)] truncate">
                  {leadToken.token.display_token} · {leadToken.token.business_name ?? 'SmartQ'}{' '}
                  {leadToken.estimatedWaitMinutes !== null
                    ? `(${formatCompactEtaDuration(leadToken.estimatedWaitMinutes, language) ?? `${leadToken.estimatedWaitMinutes}m`})`
                    : ''}
                </p>
              ) : (
                <p className="mt-1 text-xs text-[var(--sq-text-muted)]">
                  {completedVisitsCount} completed visit{completedVisitsCount === 1 ? '' : 's'}
                </p>
              )}
            </div>
            <Link
              to="/tokens"
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--sq-accent)] hover:underline"
            >
              <span>{t('nav.myTokens')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="sq-pastel-peach rounded-3xl p-5 flex flex-col justify-between gap-3">
            <div>
              <dt className="text-xs font-semibold text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <ShoppingBag className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>{t('customer.recentOrdersCard')}</span>
              </dt>
              <dd className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {errorMessage && orders.length === 0 ? '—' : openOrders.length}
              </dd>
              {latestOrder ? (
                <p className="mt-1 text-xs text-[var(--sq-text)] truncate">
                  {latestOrder.business_name ?? 'Order'} ·{' '}
                  {ORDER_STATUS_META[latestOrder.order_status].label} ·{' '}
                  <span className="font-mono">{formatCurrencyAmount(latestOrder.total_amount)}</span>
                </p>
              ) : (
                <p className="mt-1 text-xs text-[var(--sq-text-muted)]">
                  {orders.length} total order{orders.length === 1 ? '' : 's'}
                </p>
              )}
            </div>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--sq-accent)] hover:underline"
            >
              <span>{t('nav.myOrders')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="sq-pastel-lavender rounded-3xl p-5 flex flex-col justify-between gap-3">
            <div>
              <dt className="text-xs font-semibold text-[var(--sq-text-muted)] flex items-center gap-1.5">
                <Bell className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
                <span>{t('customer.alertsSettings')}</span>
              </dt>
              <dd className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {unreadCount}
              </dd>
              <p className="mt-1 text-xs text-[var(--sq-text-muted)]">
                Unread turn &amp; order alerts
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              <Link to="/notifications" className="text-[var(--sq-accent-2)] hover:underline">
                {t('nav.notifications')} →
              </Link>
              <Link to="/account" className="text-[var(--sq-text-muted)] hover:underline">
                {t('nav.account')} →
              </Link>
            </div>
          </div>
        </dl>
      )}

      <section className="sq-glass-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl sq-pastel-ivory shrink-0">
            <History className="h-5 w-5 text-[var(--sq-accent)]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">{t('nav.myHistory')}</h2>
            <p className="text-xs text-[var(--sq-text-muted)]">
              Access past bookings, digital bills, quick re-booking, and visit feedback.
            </p>
          </div>
        </div>
        <Link
          to="/history"
          className="sq-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <span>{t('nav.myHistory')}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}

