import type {
  AdminCoverageOverview,
  BusinessCustomerRecord,
  BusinessDashboardSummary,
  OrderRecord,
  QueueTokenRecord,
} from '../services/types';

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) and safely CSV-quotes values.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value).replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSanitizedCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function buildOwnerQueueReportCsv(
  businessName: string,
  tokens: QueueTokenRecord[]
): string {
  const headers = [
    'Business',
    'Token',
    'Customer',
    'Service',
    'Counter',
    'Status',
    'Priority',
    'Queue Date (IST)',
    'Created At',
    'Called At',
    'Serving Started At',
    'Completed At',
    'Reason',
  ];
  const rows = tokens.map((t) => [
    businessName,
    t.display_token,
    t.customer_name ?? 'Walk-in / Customer',
    t.service_name ?? 'Standard Queue',
    t.counter_name ?? 'Any Counter',
    t.status,
    t.priority > 0 ? 'Senior / Priority' : 'Normal',
    t.queue_date ?? '',
    t.created_at,
    t.called_at ?? '',
    t.serving_started_at ?? '',
    t.completed_at ?? '',
    t.status_reason ?? '',
  ]);
  return buildSanitizedCsv(headers, rows);
}

export function buildOwnerCustomerActivityCsv(
  businessName: string,
  customers: BusinessCustomerRecord[]
): string {
  const headers = [
    'Business',
    'Customer Name',
    'Total Tokens',
    'Completed Visits',
    'Cancelled Tokens',
    'No-Shows',
    'Total Orders',
    'Paid Spend (INR)',
    'Last Activity',
  ];
  const rows = customers.map((c) => [
    businessName,
    c.fullName,
    c.totalTokens,
    c.completedVisits,
    c.cancelledTokens,
    c.noShows,
    c.totalOrders,
    c.totalPaidSpend.toFixed(2),
    c.lastActivityAt ?? '',
  ]);
  return buildSanitizedCsv(headers, rows);
}

export function buildOwnerRevenueReportCsv(
  businessName: string,
  summary: BusinessDashboardSummary | null,
  orders: OrderRecord[]
): string {
  const headers = [
    'Business',
    'Order ID',
    'Customer',
    'Order Status',
    'Payment Method',
    'Payment Status',
    'Order Total (INR)',
    'Counted As Paid Revenue',
    'Created At',
  ];
  const rows = orders.map((o) => {
    const isPaidRevenue = o.payment_status === 'paid' && o.order_status !== 'cancelled';
    return [
      businessName,
      o.id,
      o.customer_name ?? 'Customer',
      o.order_status,
      o.payment_method,
      o.payment_status,
      o.total_amount.toFixed(2),
      isPaidRevenue ? o.total_amount.toFixed(2) : '0.00',
      o.created_at,
    ];
  });
  if (summary) {
    rows.push([
      businessName,
      'SUMMARY',
      `${summary.paidOrderCount} paid orders`,
      '—',
      '—',
      'paid',
      summary.paidRevenue.toFixed(2),
      summary.paidRevenue.toFixed(2),
      new Date().toISOString(),
    ]);
  }
  return buildSanitizedCsv(headers, rows);
}

export function buildAdminGovernanceReportCsv(overview: AdminCoverageOverview): string {
  const headers = ['Section', 'Label', 'Count', 'Detail'];
  const rows: Array<Array<unknown>> = [
    ['Summary', 'Total Businesses', overview.totalBusinesses, 'All directory records'],
    ['Summary', 'Verified / Bookable', overview.verifiedOrBookableCount, 'Live queue eligible'],
    ['Summary', 'Pending / Unverified', overview.pendingOrUnverifiedCount, 'Awaiting review or OSM'],
    ['Summary', 'Rejected', overview.rejectedCount, 'Blocked listings'],
    ...overview.localityDistribution.map((b) => ['Locality', b.label, b.count, 'Bhopal coverage']),
    ...overview.wardDistribution.map((b) => ['Ward', b.label, b.count, 'Municipal ward']),
    ...overview.recentLogs.map((log) => [
      'Audit Log',
      log.action,
      log.target_type ?? '—',
      `${log.created_at} ${log.details ? JSON.stringify(log.details) : ''}`,
    ]),
  ];
  return buildSanitizedCsv(headers, rows);
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
