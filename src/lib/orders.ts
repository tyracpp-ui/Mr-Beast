import { jsPDF } from 'jspdf';
import type { OrderRecord, OrderStatus, PaymentStatus } from '../services/types';

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; textClass: string; nextActionLabel?: string; nextStatus?: OrderStatus }
> = {
  pending: {
    label: 'Pending',
    textClass: 'text-[var(--sq-warn-text)]',
    nextActionLabel: 'Confirm Order',
    nextStatus: 'confirmed',
  },
  confirmed: {
    label: 'Confirmed',
    textClass: 'text-[var(--sq-accent-2)]',
    nextActionLabel: 'Start Preparing',
    nextStatus: 'preparing',
  },
  preparing: {
    label: 'Preparing',
    textClass: 'text-[var(--sq-accent-2)]',
    nextActionLabel: 'Mark Ready',
    nextStatus: 'ready',
  },
  ready: {
    label: 'Ready for Pickup',
    textClass: 'text-[var(--sq-success-text)]',
    nextActionLabel: 'Complete Order',
    nextStatus: 'completed',
  },
  completed: {
    label: 'Completed',
    textClass: 'text-[var(--sq-success-text)]',
  },
  cancelled: {
    label: 'Cancelled',
    textClass: 'text-[var(--sq-danger-text)]',
  },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; textClass: string }> = {
  pending: { label: 'Payment Pending', textClass: 'text-[var(--sq-warn-text)]' },
  paid: { label: 'Paid', textClass: 'text-[var(--sq-success-text)]' },
  failed: { label: 'Payment Failed', textClass: 'text-[var(--sq-danger-text)]' },
  refunded: { label: 'Refunded', textClass: 'text-[var(--sq-text-muted)]' },
};

export function formatPaymentMethodLabel(method: string): string {
  const normalized = method.toLowerCase().trim();
  if (normalized === 'pay_later' || normalized === 'pay_at_shop' || normalized === 'cash') {
    return 'Pay Later (At Shop)';
  }
  if (normalized === 'pay_now_sandbox' || normalized === 'sandbox' || normalized === 'online') {
    return 'Pay Now (Payment Ready / Sandbox)';
  }
  return method || 'Pay Later (At Shop)';
}

export function formatCurrencyAmount(amount: number, currency = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'INR') {
    return `₹${safe.toLocaleString('en-IN', {
      minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${currency} ${safe.toFixed(2)}`;
}

export function getDigitalBillNumber(order: OrderRecord): string {
  return `SQ-${order.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
}

export function downloadDigitalBillPdf(order: OrderRecord): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const billNo = getDigitalBillNumber(order);
  const fmt = (val: number) => `INR ${(Number.isFinite(val) ? val : 0).toFixed(2)}`;

  let y = 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(16, 46, 42);
  doc.text(order.business_name || 'SmartQ Business', 18, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(105, 120, 113);
  doc.text('DIGITAL BILL / ORDER RECEIPT', 192, y, { align: 'right' });

  y += 7;
  if (order.business_address) {
    doc.text(order.business_address, 18, y);
    y += 5;
  }
  if (order.business_phone) {
    doc.text(`Phone: ${order.business_phone}`, 18, y);
    y += 5;
  }

  y += 4;
  doc.setDrawColor(226, 232, 240);
  doc.line(18, y, 192, y);
  y += 8;

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Order Ref: ${billNo}`, 18, y);
  doc.text(`Date: ${new Date(order.created_at).toLocaleString()}`, 192, y, { align: 'right' });
  y += 6;
  doc.text(`Order Status: ${ORDER_STATUS_META[order.order_status].label}`, 18, y);
  doc.text(`Payment Status: ${PAYMENT_STATUS_META[order.payment_status].label}`, 192, y, {
    align: 'right',
  });
  y += 6;
  doc.text(`Payment Method: ${formatPaymentMethodLabel(order.payment_method)}`, 18, y);

  y += 8;
  doc.setFillColor(248, 250, 252);
  doc.rect(18, y, 174, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Item', 21, y + 5.5);
  doc.text('Qty', 124, y + 5.5, { align: 'right' });
  doc.text('Price', 155, y + 5.5, { align: 'right' });
  doc.text('Amount', 189, y + 5.5, { align: 'right' });
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);

  for (const item of order.items) {
    if (y > 255) {
      doc.addPage();
      y = 20;
    }
    const wrapped = doc.splitTextToSize(item.name, 94) as string[];
    doc.text(wrapped, 21, y);
    doc.text(String(item.quantity), 124, y, { align: 'right' });
    doc.text(fmt(item.price), 155, y, { align: 'right' });
    doc.text(fmt(item.line_total), 189, y, { align: 'right' });
    y += Math.max(7, wrapped.length * 5 + 2);
  }

  y += 3;
  doc.setDrawColor(226, 232, 240);
  doc.line(18, y, 192, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Amount', 140, y + 2);
  doc.text(fmt(order.total_amount), 189, y + 2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Generated by SmartQ 2.0. Payment status reflects recorded merchant confirmation.',
    18,
    280
  );

  doc.save(`smartq-bill-${billNo.toLowerCase()}.pdf`);
}
