import { Receipt, RefreshCw, ShoppingBag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DigitalBillModal, PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatCurrencyAmount,
  formatPaymentMethodLabel,
  getDigitalBillNumber,
} from '../../lib/orders';
import { isSupabaseConfigured } from '../../lib/supabase';
import { orderService, realtimeService, type OrderRecord } from '../../services';

export function MyOrdersPage() {
  const { user } = useAuth();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedBill, setSelectedBill] = useState<OrderRecord | null>(null);

  const loadOrders = useCallback(async () => {
    if (!user?.id) {
      setOrders([]);
      setIsLoading(false);
      return;
    }

    const res = await orderService.getCustomerOrders();
    if (!res.connected) {
      setOrders([]);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (res.error) {
      setErrorMessage(res.error);
      setIsLoading(false);
      return;
    }

    setOrders(res.data ?? []);
    setErrorMessage(null);
    setIsLoading(false);
  }, [user?.id]);

  useEffect(() => {
    setIsLoading(true);
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    const sub = realtimeService.subscribeToTableChanges({
      channelName: `customer-orders-${user.id}`,
      table: 'orders',
      filter: `customer_id=eq.${user.id}`,
      event: '*',
      onChange: () => {
        void loadOrders();
      },
    });
    return () => {
      void realtimeService.unsubscribeChannel(sub.channel);
    };
  }, [user?.id, loadOrders]);

  return (
    <div className="space-y-8">
      <div className="print:hidden space-y-8">
        <PageHeader
          title="My Orders & Digital Bills"
          description="Track your retail and food orders, payment confirmation state, and printable Digital Bills."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/tokens"
                className="sq-btn-secondary inline-flex min-h-[42px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                My Tokens
              </Link>
              <Link
                to="/history"
                className="sq-btn-secondary inline-flex min-h-[42px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                My History
              </Link>
              <button
                type="button"
                onClick={() => void loadOrders()}
                disabled={isLoading}
                className="sq-btn-primary inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>
          }
        />

        {!isSupabaseConfigured ? (
          <StatusSurface
            tone="warning"
            title="Supabase not connected yet"
            description="Customer orders and Digital Bills require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
          />
        ) : null}

        {errorMessage ? (
          <StatusSurface
            tone="error"
            title="Unable to load your orders"
            description={errorMessage}
          />
        ) : null}

        {isLoading ? (
          <div className="h-44 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
        ) : orders.length === 0 ? (
          <div className="sq-wellness-surface rounded-3xl border p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2.5 text-[var(--sq-text-strong)] font-bold text-base">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl sq-pastel-peach">
                <ShoppingBag className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
              </span>
              <span>No orders placed yet</span>
            </div>
            <p className="text-sm text-[var(--sq-text-muted)] max-w-xl leading-relaxed">
              Visit any retail store or food shop with an active product catalogue on SmartQ to place
              your first pickup order.
            </p>
            <Link
              to="/explore"
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              Explore Shops
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const billNumber = getDigitalBillNumber(order);
              const orderMeta = ORDER_STATUS_META[order.order_status];
              const paymentMeta = PAYMENT_STATUS_META[order.payment_status];
              const shopLink = order.business_slug
                ? `/shop/${encodeURIComponent(order.business_slug)}`
                : `/business-profile/${encodeURIComponent(order.business_id)}`;

              return (
                <article
                  key={order.id}
                  className="sq-glass-card p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--sq-border)] pb-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Link
                          to={shopLink}
                          className="text-base font-bold text-[var(--sq-text-strong)] hover:text-[var(--sq-accent)] hover:underline"
                        >
                          {order.business_name ?? 'SmartQ Business'}
                        </Link>
                        <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-xs text-[var(--sq-text-muted)]">
                          Bill #{billNumber}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={`font-semibold ${orderMeta.textClass}`}>
                          {orderMeta.label}
                        </span>
                        <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                          ·
                        </span>
                        <span className={`font-medium ${paymentMeta.textClass}`}>
                          {paymentMeta.label}
                        </span>
                        <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[var(--sq-text-muted)]">
                          {formatPaymentMethodLabel(order.payment_method)}
                        </span>
                        <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                          {new Date(order.created_at).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-base font-mono tabular-nums font-bold text-[var(--sq-text-strong)]">
                        {formatCurrencyAmount(order.total_amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedBill(order)}
                        className="sq-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <Receipt className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                        <span>Digital Bill</span>
                      </button>
                    </div>
                  </div>

                  {/* Itemized Summary */}
                  <ul className="divide-y divide-[var(--sq-border)] text-sm">
                    {order.items.map((item, idx) => (
                      <li
                        key={`${item.product_id || item.name}-${idx}`}
                        className="py-2 flex items-center justify-between gap-4"
                      >
                        <span className="text-[var(--sq-text)] min-w-0 truncate">
                          <span className="font-mono tabular-nums text-[var(--sq-text-muted)] mr-2">
                            {item.quantity}×
                          </span>
                          {item.name}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[var(--sq-text-strong)] font-medium shrink-0">
                          {formatCurrencyAmount(item.line_total)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <DigitalBillModal order={selectedBill} onClose={() => setSelectedBill(null)} />
    </div>
  );
}
