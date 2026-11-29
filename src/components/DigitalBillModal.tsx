import { Download, Printer, X } from 'lucide-react';
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  downloadDigitalBillPdf,
  formatCurrencyAmount,
  formatPaymentMethodLabel,
  getDigitalBillNumber,
} from '../lib/orders';
import type { OrderRecord } from '../services';

interface DigitalBillModalProps {
  order: OrderRecord | null;
  onClose: () => void;
}

export function DigitalBillModal({ order, onClose }: DigitalBillModalProps) {
  if (!order) return null;

  const billNumber = getDigitalBillNumber(order);
  const orderMeta = ORDER_STATUS_META[order.order_status];
  const paymentMeta = PAYMENT_STATUS_META[order.payment_status];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 print:static print:inset-auto print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digital-bill-heading"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] text-[var(--sq-text-strong)] shadow-2xl print:max-h-none print:max-w-none print:border-0 print:bg-white print:text-slate-900">
        {/* Modal Header Controls (hidden on print) */}
        <div className="flex items-center justify-between gap-4 border-b border-[var(--sq-border-subtle)] px-5 py-3.5 print:hidden">
          <h2
            id="digital-bill-heading"
            className="text-sm font-bold text-[var(--sq-text-strong)]"
          >
            Digital Bill / Invoice
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadDigitalBillPdf(order)}
              className="sq-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="sq-btn-primary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print Bill</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close digital bill"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--sq-text-subtle)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable Digital Bill Content */}
        <div className="p-6 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--sq-border-subtle)] pb-5">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--sq-accent)]">
                SmartQ 2.0 Digital Receipt
              </p>
              <h3 className="text-xl font-bold text-[var(--sq-text-strong)]">
                {order.business_name || 'SmartQ Business'}
              </h3>
              {order.business_address ? (
                <p className="text-xs text-[var(--sq-text-muted)]">{order.business_address}</p>
              ) : null}
              {order.business_phone ? (
                <p className="text-xs font-mono text-[var(--sq-text-muted)]">
                  {order.business_phone}
                </p>
              ) : null}
            </div>

            <div className="sm:text-right space-y-1 text-xs">
              <p className="font-mono font-semibold text-sm text-[var(--sq-text-strong)]">
                Bill #{billNumber}
              </p>
              <p className="font-mono tabular-nums text-[var(--sq-text-subtle)]">
                {new Date(order.created_at).toLocaleString()}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs border-b border-[var(--sq-border-subtle)] pb-5">
            <div>
              <dt className="text-[var(--sq-text-subtle)]">Order Status</dt>
              <dd className={`mt-1 text-sm font-semibold ${orderMeta.textClass}`}>
                {orderMeta.label}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--sq-text-subtle)]">Payment State</dt>
              <dd className={`mt-1 text-sm font-semibold ${paymentMeta.textClass}`}>
                {paymentMeta.label}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--sq-text-subtle)]">Payment Option</dt>
              <dd className="mt-1 text-sm font-medium text-[var(--sq-text-strong)]">
                {formatPaymentMethodLabel(order.payment_method)}
              </dd>
            </div>
          </dl>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--sq-border-subtle)] text-xs font-semibold text-[var(--sq-text-subtle)]">
                  <th className="py-2.5 pr-4">Item</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 pl-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sq-border-subtle)] text-sm">
                {order.items.map((item, idx) => (
                  <tr key={`${item.product_id || item.name}-${idx}`}>
                    <td className="py-3 pr-4 text-[var(--sq-text-strong)]">
                      <span className="font-medium">{item.name}</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--sq-text-muted)]">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--sq-text-muted)]">
                      {formatCurrencyAmount(item.price)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-[var(--sq-text-strong)]">
                      {formatCurrencyAmount(item.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-[var(--sq-border-subtle)] pt-4 space-y-2 text-sm">
            <div className="flex items-center justify-between text-base font-bold text-[var(--sq-text-strong)]">
              <span>Total Amount</span>
              <span className="font-mono tabular-nums">
                {formatCurrencyAmount(order.total_amount)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-[var(--sq-text-subtle)] border-t border-[var(--sq-border-subtle)] pt-4">
            Digital bill issued via SmartQ 2.0. Payment status reflects recorded merchant confirmation.
          </p>
        </div>
      </div>
    </div>
  );
}
