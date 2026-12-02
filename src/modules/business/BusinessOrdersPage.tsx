import {
  CheckCircle2,
  CreditCard,
  Edit3,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { DigitalBillModal, StatusSurface } from '../../components';
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatCurrencyAmount,
  formatPaymentMethodLabel,
  getDigitalBillNumber,
} from '../../lib/orders';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  orderService,
  ownerService,
  realtimeService,
  type BusinessDiscoveryItem,
  type OrderRecord,
  type OrderStatus,
  type ProductRecord,
} from '../../services';

interface BusinessOrdersPageProps {
  business: BusinessDiscoveryItem | null;
}

type OrdersSubTab = 'orders' | 'catalogue';

export function BusinessOrdersPage({ business }: BusinessOrdersPageProps) {
  const [activeTab, setActiveTab] = useState<OrdersSubTab>('orders');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | OrderStatus>('active');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [selectedBill, setSelectedBill] = useState<OrderRecord | null>(null);

  // Product form state (Add / Edit) — aligned to public.products (name, price, in_stock)
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodInStock, setProdInStock] = useState(true);
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  const loadData = useCallback(async () => {
    if (!business?.id) {
      setOrders([]);
      setProducts([]);
      setIsLoading(false);
      return;
    }

    const [ordersRes, productsRes, dashRes] = await Promise.all([
      orderService.getBusinessOrders(business.id),
      orderService.getOwnerProducts(business.id),
      ownerService.getBusinessDashboard(business.id, 90),
    ]);

    if (ordersRes.error) {
      setErrorMessage(ordersRes.error);
    } else if (productsRes.error) {
      setErrorMessage(productsRes.error);
    } else {
      setErrorMessage(null);
    }

    const customerNameByOrderId = new Map<string, string>();
    if (!dashRes.error && dashRes.data?.recentOrders) {
      for (const ro of dashRes.data.recentOrders) {
        if (ro.customer_name) {
          customerNameByOrderId.set(ro.id, ro.customer_name);
        }
      }
    }

    const addressParts = [business.address, business.locality, business.city].filter(Boolean);
    const enrichedOrders = (ordersRes.data ?? []).map((o) => ({
      ...o,
      customer_name: o.customer_name ?? customerNameByOrderId.get(o.id) ?? null,
      business_name: business.name,
      business_slug: business.slug,
      business_address: addressParts.length > 0 ? addressParts.join(', ') : null,
      business_phone: business.phone,
    }));

    setOrders(enrichedOrders);
    setProducts(productsRes.data ?? []);
    setIsLoading(false);
  }, [business]);

  useEffect(() => {
    setIsLoading(true);
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isSupabaseConfigured || !business?.id) return;
    const sub = realtimeService.subscribeToTableChanges({
      channelName: `business-orders-${business.id}`,
      table: 'orders',
      filter: `business_id=eq.${business.id}`,
      event: '*',
      onChange: () => {
        void loadData();
      },
    });
    return () => {
      void realtimeService.unsubscribeChannel(sub.channel);
    };
  }, [business?.id, loadData]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders;
    if (statusFilter === 'active') {
      return orders.filter(
        (o) => o.order_status !== 'completed' && o.order_status !== 'cancelled'
      );
    }
    return orders.filter((o) => o.order_status === statusFilter);
  }, [orders, statusFilter]);

  const activeOrderCount = useMemo(
    () =>
      orders.filter((o) => o.order_status !== 'completed' && o.order_status !== 'cancelled').length,
    [orders]
  );

  const revenueStats = useMemo(() => {
    let paidRevenue = 0;
    let paidCount = 0;
    let pendingAmount = 0;
    let pendingCount = 0;
    for (const o of orders) {
      if (o.order_status === 'cancelled') continue;
      if (o.payment_status === 'paid') {
        paidRevenue += o.total_amount;
        paidCount += 1;
      } else if (o.payment_status === 'pending') {
        pendingAmount += o.total_amount;
        pendingCount += 1;
      }
    }
    return {
      paidRevenue: Math.round(paidRevenue * 100) / 100,
      paidCount,
      pendingAmount: Math.round(pendingAmount * 100) / 100,
      pendingCount,
    };
  }, [orders]);

  const handleUpdateOrder = async (
    orderId: string,
    updates: { order_status?: OrderStatus; payment_status?: 'paid' | 'pending' }
  ) => {
    if (!business?.id) return;
    setActionError(null);
    setBusyOrderId(orderId);
    const res = await orderService.updateOrderStatus(business.id, orderId, updates);
    setBusyOrderId(null);

    if (res.error) {
      setActionError(res.error);
      return;
    }

    await loadData();
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdPrice('');
    setProdInStock(true);
  };

  const startEditProduct = (product: ProductRecord) => {
    setEditingProductId(product.id);
    setProdName(product.name);
    setProdPrice(String(product.price));
    setProdInStock(product.in_stock);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!business?.id) return;
    setActionError(null);

    const parsedPrice = Number(prodPrice);
    if (!prodName.trim()) {
      setActionError('Product name is required.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setActionError('Please enter a valid non-negative price.');
      return;
    }

    setIsSavingProduct(true);
    const input = {
      name: prodName.trim(),
      price: parsedPrice,
      in_stock: prodInStock,
    };

    const res = editingProductId
      ? await orderService.updateProduct(business.id, editingProductId, input)
      : await orderService.createProduct(business.id, input);
    setIsSavingProduct(false);

    if (res.error) {
      setActionError(res.error);
      return;
    }

    resetProductForm();
    await loadData();
  };

  const handleToggleStock = async (product: ProductRecord) => {
    if (!business?.id) return;
    setActionError(null);
    const res = await orderService.updateProduct(business.id, product.id, {
      in_stock: !product.in_stock,
    });
    if (res.error) {
      setActionError(res.error);
      return;
    }
    await loadData();
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!business?.id) return;
    setActionError(null);
    const res = await orderService.deleteProduct(business.id, productId);
    if (res.error) {
      setActionError(res.error);
      return;
    }
    if (editingProductId === productId) {
      resetProductForm();
    }
    await loadData();
  };

  if (!business) {
    return (
      <StatusSurface
        tone="warning"
        title="Set up your business profile first"
        description="Create your business profile before adding retail/food products or managing customer orders."
        action={
          <Link
            to="/business/setup"
            className="sq-btn-primary inline-flex min-h-[42px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold"
          >
            Go to Setup
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        {/* Sub-mode switcher & Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="sq-theme-segment inline-flex items-center gap-1 rounded-xl border p-1">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'orders'
                  ? 'sq-theme-segment-active'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              Incoming Orders ({activeOrderCount} active)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('catalogue')}
              className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'catalogue'
                  ? 'sq-theme-segment-active'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              Product Catalogue ({products.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        {errorMessage ? (
          <StatusSurface tone="error" title="Could not load orders or products" description={errorMessage} />
        ) : null}

        {actionError ? (
          <StatusSurface tone="error" title="Action failed" description={actionError} />
        ) : null}

        {/* INCOMING ORDERS TAB */}
        {activeTab === 'orders' ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="sq-pastel-teal rounded-2xl border p-3.5">
                <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                  Verified Paid Revenue
                </dt>
                <dd className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                  {formatCurrencyAmount(revenueStats.paidRevenue)}
                </dd>
                <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                  {revenueStats.paidCount} paid order{revenueStats.paidCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="sq-pastel-peach rounded-2xl border p-3.5">
                <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                  Pending Collection
                </dt>
                <dd className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[var(--sq-warn-text)]">
                  {formatCurrencyAmount(revenueStats.pendingAmount)}
                </dd>
                <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                  {revenueStats.pendingCount} unpaid order{revenueStats.pendingCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="sq-pastel-lavender rounded-2xl border p-3.5 col-span-2 sm:col-span-1">
                <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                  Total Non-Cancelled
                </dt>
                <dd className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                  {revenueStats.paidCount + revenueStats.pendingCount}
                </dd>
                <p className="text-[11px] font-mono text-[var(--sq-text-muted)]">
                  {activeOrderCount} active now
                </p>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'active', label: 'Active' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'confirmed', label: 'Confirmed' },
                  { id: 'preparing', label: 'Preparing' },
                  { id: 'ready', label: 'Ready' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'cancelled', label: 'Cancelled' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'sq-btn-primary'
                      : 'sq-btn-secondary text-[var(--sq-text-muted)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="h-44 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
            ) : filteredOrders.length === 0 ? (
              <div className="sq-glass-card p-6 text-sm text-[var(--sq-text-muted)]">
                No orders match this filter right now.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredOrders.map((order) => {
                  const billNo = getDigitalBillNumber(order);
                  const statusMeta = ORDER_STATUS_META[order.order_status];
                  const paymentMeta = PAYMENT_STATUS_META[order.payment_status];
                  const isBusy = busyOrderId === order.id;
                  const isTerminal =
                    order.order_status === 'completed' || order.order_status === 'cancelled';

                  return (
                    <article
                      key={order.id}
                      className="sq-glass-card p-5 space-y-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--sq-border)] pb-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                            <span className="font-mono font-bold text-[var(--sq-text-strong)]">
                              Bill #{billNo}
                            </span>
                            {order.customer_name ? (
                              <>
                                <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-semibold text-[var(--sq-text-strong)]">
                                  {order.customer_name}
                                </span>
                              </>
                            ) : null}
                            <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                              ·
                            </span>
                            <span className={`font-semibold ${statusMeta.textClass}`}>
                              {statusMeta.label}
                            </span>
                            <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                              ·
                            </span>
                            <span className={`text-xs font-medium ${paymentMeta.textClass}`}>
                              {paymentMeta.label}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--sq-text-muted)]">
                            {formatPaymentMethodLabel(order.payment_method)} ·{' '}
                            <span className="font-mono tabular-nums">
                              {new Date(order.created_at).toLocaleString()}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-base font-mono tabular-nums font-bold text-[var(--sq-text-strong)]">
                            {formatCurrencyAmount(order.total_amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedBill(order)}
                            className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            <Receipt className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                            <span>Bill</span>
                          </button>
                        </div>
                      </div>

                      <ul className="divide-y divide-[var(--sq-border)] text-sm">
                        {order.items.map((item, idx) => (
                          <li
                            key={`${item.product_id || item.name}-${idx}`}
                            className="py-1.5 flex items-center justify-between gap-4"
                          >
                            <span className="text-[var(--sq-text)]">
                              <span className="font-mono tabular-nums text-[var(--sq-text-muted)] mr-2">
                                {item.quantity}×
                              </span>
                              {item.name}
                            </span>
                            <span className="font-mono text-xs tabular-nums text-[var(--sq-text-strong)] font-medium">
                              {formatCurrencyAmount(item.line_total)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {/* Order & Payment Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[var(--sq-border)]">
                        {statusMeta.nextStatus && statusMeta.nextActionLabel ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUpdateOrder(order.id, {
                                order_status: statusMeta.nextStatus,
                              })
                            }
                            className="sq-btn-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{statusMeta.nextActionLabel}</span>
                          </button>
                        ) : null}

                        {order.payment_status !== 'paid' && order.order_status !== 'cancelled' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUpdateOrder(order.id, { payment_status: 'paid' })
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sq-success-text)] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                          >
                            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Mark Payment Paid</span>
                          </button>
                        ) : null}

                        {!isTerminal ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUpdateOrder(order.id, { order_status: 'cancelled' })
                            }
                            className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sq-danger-text)] hover:bg-[var(--sq-danger-bg)] disabled:opacity-50 whitespace-nowrap"
                          >
                            Cancel Order
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* PRODUCT CATALOGUE MANAGEMENT TAB */
          <div className="space-y-6">
            <form
              onSubmit={(e) => void handleSaveProduct(e)}
              className="sq-glass-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                    {editingProductId ? 'Edit Product' : 'Add Product / Menu Item'}
                  </h2>
                  <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                    In-stock items automatically appear in the Product Catalogue on{' '}
                    <span className="font-mono">/shop/{business.slug || '...'}</span>.
                  </p>
                </div>
                {editingProductId ? (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="text-xs font-semibold text-[var(--sq-accent)] hover:underline"
                  >
                    Cancel Edit
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <label
                    htmlFor="prod-name"
                    className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                  >
                    Item Name *
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="e.g. Masala Dosa, Organic Atta 5kg"
                    className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="prod-price"
                    className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                  >
                    Price (INR) *
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    placeholder="120"
                    className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[var(--sq-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodInStock}
                    onChange={(e) => setProdInStock(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent)]"
                  />
                  <span>In stock (visible for customer orders)</span>
                </label>

                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="sq-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSavingProduct
                      ? 'Saving...'
                      : editingProductId
                        ? 'Update Product'
                        : 'Add Product'}
                  </span>
                </button>
              </div>
            </form>

            {/* Product List Table */}
            <section className="sq-glass-card overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">Catalogue Items</h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                  {products.length} total
                </span>
              </div>

              {products.length === 0 ? (
                <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
                  No products added yet. Add your first item above to enable customer ordering on
                  your shop page.
                </p>
              ) : (
                <div className="divide-y divide-[var(--sq-border)]">
                  {products.map((product) => (
                    <div
                      key={product.id}
                      className="px-5 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                            {product.name}
                          </h3>
                          <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              product.in_stock
                                ? 'text-[var(--sq-success-text)]'
                                : 'text-[var(--sq-warn-text)]'
                            }`}
                          >
                            {product.in_stock ? 'In Stock' : 'Out of Stock'}
                          </span>
                        </div>
                        <p className="text-xs font-mono tabular-nums font-bold text-[var(--sq-accent)]">
                          {formatCurrencyAmount(product.price)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleStock(product)}
                          className="sq-btn-secondary inline-flex min-h-[38px] items-center rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          {product.in_stock ? 'Mark Out of Stock' : 'Mark In Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditProduct(product)}
                          className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProduct(product.id)}
                          aria-label={`Delete ${product.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--sq-border)] text-[var(--sq-text-muted)] hover:bg-[var(--sq-danger-bg)] hover:text-[var(--sq-danger-text)] hover:border-[var(--sq-danger-border)] transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <DigitalBillModal order={selectedBill} onClose={() => setSelectedBill(null)} />
    </div>
  );
}
