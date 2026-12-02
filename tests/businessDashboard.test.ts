import assert from 'node:assert/strict';
import test from 'node:test';
import { computePaidOrderRevenue } from '../src/lib/businessIntelligence';
import { getIstStartOfTodayIso, getTodayIsoDate } from '../src/lib/queue';
import {
  buildAdminGovernanceReportCsv,
  buildOwnerCustomerActivityCsv,
  buildOwnerQueueReportCsv,
  buildOwnerRevenueReportCsv,
  sanitizeCsvCell,
} from '../src/lib/reports';
import type {
  AdminCoverageOverview,
  BusinessCustomerRecord,
  OrderRecord,
  QueueTokenRecord,
} from '../src/services/types';

test('IST date helpers respect Asia/Kolkata midnight boundary', () => {
  // 2026-11-30T18:00:00Z = 2026-11-30 23:30 IST
  const beforeIstMidnight = Date.parse('2026-11-30T18:00:00.000Z');
  assert.equal(getTodayIsoDate(beforeIstMidnight), '2026-11-30');
  assert.equal(getIstStartOfTodayIso(beforeIstMidnight), '2026-11-30T00:00:00+05:30');

  // 2026-11-30T19:00:00Z = 2026-12-01 00:30 IST
  const afterIstMidnight = Date.parse('2026-11-30T19:00:00.000Z');
  assert.equal(getTodayIsoDate(afterIstMidnight), '2026-12-01');
  assert.equal(getIstStartOfTodayIso(afterIstMidnight), '2026-12-01T00:00:00+05:30');
});

test('computePaidOrderRevenue counts strictly paid and non-cancelled orders', () => {
  const orders: Array<Pick<OrderRecord, 'payment_status' | 'order_status' | 'total_amount'>> = [
    { payment_status: 'paid', order_status: 'completed', total_amount: 450.5 },
    { payment_status: 'paid', order_status: 'preparing', total_amount: 199.5 },
    { payment_status: 'pending', order_status: 'confirmed', total_amount: 900 },
    { payment_status: 'paid', order_status: 'cancelled', total_amount: 350 },
    { payment_status: 'refunded', order_status: 'cancelled', total_amount: 200 },
    { payment_status: 'failed', order_status: 'pending', total_amount: 120 },
  ];

  const result = computePaidOrderRevenue(orders);
  assert.equal(result.paidOrderCount, 2);
  assert.equal(result.paidRevenue, 650);
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection and escapes quotes', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(sanitizeCsvCell('+12345'), '"\'+12345"');
  assert.equal(sanitizeCsvCell('-SUM(A1:A2)'), '"\'-SUM(A1:A2)"');
  assert.equal(sanitizeCsvCell('@evil'), '"\'@evil"');
  assert.equal(sanitizeCsvCell('\tleading_tab'), '"\'\tleading_tab"');
  assert.equal(sanitizeCsvCell('Normal "Bhopal" Clinic\nLine2'), '"Normal ""Bhopal"" Clinic Line2"');
  assert.equal(sanitizeCsvCell(null), '""');
});

test('CSV builders produce accurate owner & admin governance reports', () => {
  const tokens: QueueTokenRecord[] = [
    {
      id: 'tok-1',
      business_id: 'biz-1',
      service_id: 'svc-1',
      counter_id: 'ctr-1',
      customer_id: 'cust-1',
      customer_name: '=Aarav',
      token_number: 1,
      display_token: '#1',
      status: 'completed',
      priority: 1,
      source: 'web',
      qr_secret: 'sec',
      no_show_deadline: null,
      status_reason: null,
      queue_date: '2026-11-30',
      called_at: '2026-11-30T05:00:00Z',
      serving_started_at: '2026-11-30T05:02:00Z',
      completed_at: '2026-11-30T05:12:00Z',
      created_at: '2026-11-30T04:55:00Z',
      service_name: 'General OPD',
      counter_name: 'Counter 1',
    },
  ];
  const queueCsv = buildOwnerQueueReportCsv('Bhopal Care', tokens);
  assert.match(queueCsv, /"Bhopal Care","#1","'=Aarav","General OPD","Counter 1","completed","Senior \/ Priority"/);

  const customers: BusinessCustomerRecord[] = [
    {
      customerId: 'cust-1',
      fullName: 'Meera Nair',
      maskedEmail: 'me***@example.com',
      totalTokens: 3,
      completedVisits: 2,
      cancelledTokens: 1,
      noShows: 0,
      totalOrders: 1,
      totalPaidSpend: 300,
      lastActivityAt: '2026-11-30T05:12:00Z',
    },
  ];
  const custCsv = buildOwnerCustomerActivityCsv('Bhopal Care', customers);
  assert.match(custCsv, /"Meera Nair","3","2","1","0","1","300\.00"/);

  const orders: OrderRecord[] = [
    {
      id: 'ord-1',
      business_id: 'biz-1',
      customer_id: 'cust-1',
      customer_name: 'Meera Nair',
      items: [],
      total_amount: 300,
      order_status: 'completed',
      payment_method: 'pay_now_sandbox',
      payment_status: 'paid',
      created_at: '2026-11-30T05:10:00Z',
    },
    {
      id: 'ord-2',
      business_id: 'biz-1',
      customer_id: 'cust-1',
      customer_name: 'Meera Nair',
      items: [],
      total_amount: 150,
      order_status: 'pending',
      payment_method: 'pay_later',
      payment_status: 'pending',
      created_at: '2026-11-30T05:11:00Z',
    },
  ];
  const revCsv = buildOwnerRevenueReportCsv(
    'Bhopal Care',
    {
      windowDays: 30,
      totalCustomers: 1,
      todayBookings: 1,
      activeQueueTokens: 0,
      completedVisits: 1,
      cancelledBookings: 0,
      noShows: 0,
      totalOrders: 2,
      paidOrderCount: 1,
      paidRevenue: 300,
    },
    orders
  );
  assert.match(revCsv, /"ord-1","Meera Nair","completed","pay_now_sandbox","paid","300\.00","300\.00"/);
  assert.match(revCsv, /"ord-2","Meera Nair","pending","pay_later","pending","150\.00","0\.00"/);

  const overview: AdminCoverageOverview = {
    totalBusinesses: 12,
    verifiedOrBookableCount: 4,
    pendingOrUnverifiedCount: 7,
    rejectedCount: 1,
    localityDistribution: [{ label: 'MP Nagar', count: 5 }],
    wardDistribution: [{ label: 'Ward 45', count: 3 }],
    recentLogs: [
      {
        id: 'log-1',
        actor_id: 'admin-1',
        action: 'approve_business',
        target_type: 'businesses',
        target_id: 'biz-1',
        details: { note: 'Verified' },
        created_at: '2026-12-02T03:00:00Z',
      },
    ],
  };
  const adminCsv = buildAdminGovernanceReportCsv(overview);
  assert.match(adminCsv, /"Summary","Total Businesses","12"/);
  assert.match(adminCsv, /"Locality","MP Nagar","5"/);
  assert.match(adminCsv, /"Audit Log","approve_business","businesses"/);
});

test('ownerService RPC fallback mappers normalize token priority, operatorId, maskedEmail, and isOsmUnverified', async () => {
  const { mapOwnerDashboardRpcPayload, mapOwnerCustomerActivityRpcRows } = await import(
    '../src/services/ownerService'
  );

  const dashboard = mapOwnerDashboardRpcPayload(
    {
      metrics: {
        windowDays: 30,
        totalCustomers: 1,
        todayBookings: 1,
        activeQueueTokens: 1,
        completedVisits: 0,
        cancelledBookings: 0,
        noShows: 0,
        totalOrders: 1,
        paidOrderCount: 1,
        paidRevenue: 240,
      },
      isOsmUnverified: false,
      recentTokens: [
        {
          id: 'tok-rpc-1',
          business_id: 'biz-1',
          service_id: 'svc-1',
          counter_id: 'ctr-1',
          customer_id: 'cust-1',
          customer_name: 'Aarav Sharma',
          customer_email_masked: 'aa***@smartq.local',
          token_number: 7,
          status: 'waiting',
          is_priority: true,
          service_name: 'OPD',
          service_duration_minutes: 12,
          counter_name: 'Desk 1',
          queue_date: '2026-11-30',
          serving_started_at: null,
          status_reason: null,
          created_at: '2026-11-30T06:00:00Z',
        },
      ],
      recentOrders: [
        {
          id: 'ord-rpc-1',
          business_id: 'biz-1',
          customer_id: 'cust-1',
          customer_name: 'Aarav Sharma',
          customer_email_masked: 'aa***@smartq.local',
          items: [{ product_id: 'p1', name: 'Thermometer', price: 240, quantity: 1, line_total: 240 }],
          total_amount: '240.00',
          order_status: 'completed',
          payment_method: 'pay_now_sandbox',
          payment_status: 'paid',
          created_at: '2026-11-30T06:05:00Z',
        },
      ],
      serviceBreakdown: [
        { service_id: 'svc-1', service_name: 'OPD', total_tokens: 1, completed_tokens: 0, active_tokens: 1 },
      ],
      counterBreakdown: [
        {
          counter_id: 'ctr-1',
          counter_name: 'Desk 1',
          is_active: true,
          operator_id: 'staff-1',
          total_tokens: 1,
          completed_tokens: 0,
          active_tokens: 1,
        },
      ],
    },
    30
  );

  assert.equal(dashboard.isOsmUnverified, false);
  assert.equal(dashboard.recentTokens[0]?.priority, 1);
  assert.equal(dashboard.recentTokens[0]?.display_token, '#7');
  assert.equal(dashboard.recentTokens[0]?.customer_email_masked, 'aa***@smartq.local');
  assert.equal(dashboard.recentOrders[0]?.total_amount, 240);
  assert.equal(dashboard.counterBreakdown[0]?.operatorId, 'staff-1');

  const customers = mapOwnerCustomerActivityRpcRows([
    {
      customer_id: 'cust-1',
      full_name: 'Aarav Sharma',
      masked_email: 'aa***@smartq.local',
      total_tokens: 1,
      completed_visits: 0,
      cancelled_tokens: 0,
      no_shows: 0,
      total_orders: 1,
      total_paid_spend: 240,
      last_activity_at: '2026-11-30T06:05:00Z',
    },
  ]);

  assert.equal(customers.length, 1);
  assert.equal(customers[0]?.maskedEmail, 'aa***@smartq.local');
  assert.equal(customers[0]?.totalPaidSpend, 240);
});
