import { Minus, Plus, Receipt, ShoppingBag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DigitalBillModal, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { formatCurrencyAmount, getDigitalBillNumber } from '../../lib/orders';
import {
  orderService,
  type BusinessDiscoveryItem,
  type OrderLineItem,
  type OrderRecord,
  type PaymentMethod,
  type ProductRecord,
} from '../../services';

interface ShopProductCatalogueSectionProps {
  business: BusinessDiscoveryItem;
  products: ProductRecord[];
}

export function ShopProductCatalogueSection({
  business,
  products,
}: ShopProductCatalogueSectionProps) {
  const { isAuthenticated, role, user } = useAuth();
  const location = useLocation();
  const isNonCustomerSignedIn = isAuthenticated && role !== 'customer';

  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pay_later');
  const [isPlacing, setIsPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);
  const [billOrder, setBillOrder] = useState<OrderRecord | null>(null);

  const productById = useMemo(() => {
    const map = new Map<string, ProductRecord>();
    for (const product of products) {
      map.set(product.id, product);
    }
    return map;
  }, [products]);

  const cartItems: OrderLineItem[] = useMemo(() => {
    const items: OrderLineItem[] = [];
    for (const [productId, quantity] of Object.entries(cartQuantities)) {
      if (quantity <= 0) continue;
      const product = productById.get(productId);
      if (!product || !product.in_stock) continue;
      items.push({
        product_id: product.id,
        name: product.name,
        price: product.price,
        quantity,
        line_total: Math.round(product.price * quantity * 100) / 100,
      });
    }
    return items;
  }, [cartQuantities, productById]);

  const totalCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );
  const cartTotal = useMemo(
    () => Math.round(cartItems.reduce((sum, item) => sum + item.line_total, 0) * 100) / 100,
    [cartItems]
  );

  const incrementItem = (productId: string) => {
    setCartQuantities((prev) => ({
      ...prev,
      [productId]: Math.min(99, (prev[productId] ?? 0) + 1),
    }));
  };

  const decrementItem = (productId: string) => {
    setCartQuantities((prev) => {
      const current = prev[productId] ?? 0;
      if (current <= 1) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: current - 1 };
    });
  };

  const removeItem = (productId: string) => {
    setCartQuantities((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handlePlaceOrder = async () => {
    if (!user?.id || role !== 'customer' || cartItems.length === 0) return;
    setOrderError(null);
    setIsPlacing(true);

    const res = await orderService.placeOrder({
      businessId: business.id,
      items: cartItems.map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
      })),
      paymentMethod,
    });
    setIsPlacing(false);

    if (res.error) {
      setOrderError(res.error);
      return;
    }

    if (res.data) {
      const addressParts = [business.address, business.locality, business.city].filter(Boolean);
      const enriched: OrderRecord = {
        ...res.data,
        business_name: business.name,
        business_slug: business.slug,
        business_address: addressParts.length > 0 ? addressParts.join(', ') : null,
        business_phone: business.phone,
      };
      setPlacedOrder(enriched);
      setCartQuantities({});
    }
  };

  if (products.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            Product &amp; Menu Catalogue
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            In-stock items available to pre-order for pickup at {business.name}.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
          {products.length} {products.length === 1 ? 'item' : 'items'} in stock
        </span>
      </div>

      {placedOrder ? (
        <StatusSurface
          tone="success"
          title={`Order placed (${getDigitalBillNumber(placedOrder)})`}
          description="Your order has been submitted with status Pending and Payment Pending. Track status updates or print your Digital Bill anytime in My Orders."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBillOrder(placedOrder)}
                className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Receipt className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>View Digital Bill</span>
              </button>
              <Link
                to="/orders"
                className="sq-btn-primary inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Go to My Orders
              </Link>
            </div>
          }
        />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
        {/* Product Catalogue List */}
        <div className="lg:col-span-2 sq-glass-card overflow-hidden divide-y divide-[var(--sq-border)]">
          {products.map((product) => {
            const qty = cartQuantities[product.id] ?? 0;
            return (
              <div
                key={product.id}
                className="p-4 sm:px-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">{product.name}</h3>
                  <p className="text-sm font-mono tabular-nums font-bold text-[var(--sq-accent)]">
                    {formatCurrencyAmount(product.price)}
                  </p>
                </div>

                <div className="shrink-0">
                  {qty === 0 ? (
                    <button
                      type="button"
                      onClick={() => incrementItem(product.id)}
                      className="sq-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>Add to Cart</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center rounded-xl border border-[var(--sq-border-strong)] bg-[var(--sq-surface)]">
                      <button
                        type="button"
                        onClick={() => decrementItem(product.id)}
                        aria-label={`Decrease quantity of ${product.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center text-[var(--sq-text-strong)] hover:bg-[var(--sq-surface-soft)] rounded-l-xl transition-colors"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="min-w-[2.25rem] text-center font-mono text-sm tabular-nums font-bold text-[var(--sq-text-strong)]">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => incrementItem(product.id)}
                        aria-label={`Increase quantity of ${product.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center text-[var(--sq-text-strong)] hover:bg-[var(--sq-surface-soft)] rounded-r-xl transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Cart & Checkout Panel */}
        <aside className="sq-glass-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--sq-border)] pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">Your Cart</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
              {totalCount} {totalCount === 1 ? 'item' : 'items'}
            </span>
          </div>

          {cartItems.length === 0 ? (
            <p className="text-xs text-[var(--sq-text-muted)] py-2">
              Add items from the catalogue to start an order.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="divide-y divide-[var(--sq-border)]">
                {cartItems.map((item) => (
                  <div
                    key={item.product_id}
                    className="py-2.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-semibold text-[var(--sq-text-strong)] truncate">
                        {item.name}
                      </p>
                      <p className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                        {item.quantity} × {formatCurrencyAmount(item.price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums font-bold text-[var(--sq-text-strong)]">
                        {formatCurrencyAmount(item.line_total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(item.product_id)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="text-[var(--sq-text-subtle)] hover:text-[var(--sq-danger-text)] p-1 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-[var(--sq-border)] pt-3 text-sm font-bold text-[var(--sq-text-strong)]">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatCurrencyAmount(cartTotal)}</span>
              </div>

              {/* Payment Method Selector */}
              <fieldset className="space-y-2 border-t border-[var(--sq-border)] pt-3">
                <legend className="text-xs font-semibold text-[var(--sq-text-strong)]">
                  Payment Option
                </legend>
                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3 cursor-pointer hover:border-[var(--sq-border-strong)] transition-colors">
                  <input
                    type="radio"
                    name="payment_method"
                    value="pay_later"
                    checked={paymentMethod === 'pay_later'}
                    onChange={() => setPaymentMethod('pay_later')}
                    className="mt-0.5 h-4 w-4 accent-[var(--sq-accent)]"
                  />
                  <span className="text-xs">
                    <span className="block font-semibold text-[var(--sq-text-strong)]">
                      Pay Later (At Shop)
                    </span>
                    <span className="block text-[var(--sq-text-muted)]">
                      Pay directly at the shop counter on pickup.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3 cursor-pointer hover:border-[var(--sq-border-strong)] transition-colors">
                  <input
                    type="radio"
                    name="payment_method"
                    value="pay_now_sandbox"
                    checked={paymentMethod === 'pay_now_sandbox'}
                    onChange={() => setPaymentMethod('pay_now_sandbox')}
                    className="mt-0.5 h-4 w-4 accent-[var(--sq-accent)]"
                  />
                  <span className="text-xs">
                    <span className="block font-semibold text-[var(--sq-text-strong)]">
                      Pay Now (Payment Ready / Sandbox)
                    </span>
                    <span className="block text-[var(--sq-text-muted)]">
                      Creates order as Payment Pending; no live gateway charge is simulated.
                    </span>
                  </span>
                </label>
              </fieldset>

              {orderError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] px-3 py-2 text-xs text-[var(--sq-danger-text)]"
                >
                  {orderError}
                </div>
              ) : null}

              {isNonCustomerSignedIn ? (
                <div className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] px-3.5 py-2.5 text-xs text-[var(--sq-text-muted)]">
                  Switch to a Customer account to place pickup orders.
                </div>
              ) : isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => void handlePlaceOrder()}
                  disabled={isPlacing}
                  className="sq-btn-primary inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  {isPlacing
                    ? 'Placing Order...'
                    : `Place Order (${formatCurrencyAmount(cartTotal)})`}
                </button>
              ) : (
                <Link
                  to="/auth"
                  state={{ from: location }}
                  className="sq-btn-primary inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap"
                >
                  Sign In to Place Order
                </Link>
              )}
            </div>
          )}
        </aside>
      </div>

      <DigitalBillModal order={billOrder} onClose={() => setBillOrder(null)} />
    </section>
  );
}
