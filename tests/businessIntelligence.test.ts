import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOnboardingChecklist,
  computeBusinessOperationalHealth,
  computeCustomerRetentionSummary,
  computeQueueCapacityIntelligence,
  computeSmartQueueInsights,
  evaluateBusinessVerificationReadiness,
  getCategoryServiceTemplates,
  isOsmListing,
} from '../src/lib/businessIntelligence';
import type {
  BusinessCounterItem,
  BusinessCustomerRecord,
  BusinessDiscoveryItem,
  BusinessReviewItem,
  BusinessServiceItem,
  QueueTokenRecord,
} from '../src/services/types';

function makeBusiness(overrides: Partial<BusinessDiscoveryItem> = {}): BusinessDiscoveryItem {
  return {
    id: 'biz-1',
    owner_id: 'owner-1',
    slug: 'arera-clinic',
    name: 'Arera Wellness Clinic',
    category: 'healthcare',
    subcategory: 'Clinic',
    description: 'Local OPD',
    address: 'E-4 Arera Colony',
    locality: 'Arera Colony',
    city: 'Bhopal',
    lat: 23.2156,
    lng: 77.4305,
    phone: '0755-2400001',
    opening_hours: '09:00 - 20:00',
    is_verified: true,
    verification_status: 'verified',
    status: 'bookable',
    data_source: 'smartq_merchant',
    is_active: true,
    supports_smartq_booking: true,
    queue_paused: false,
    no_show_grace_minutes: 5,
    average_rating: 4.7,
    review_count: 10,
    active_services_count: 1,
    created_at: '2026-11-28T00:00:00Z',
    ...overrides,
  };
}

test('getCategoryServiceTemplates covers primary categories and aliases', () => {
  assert.equal(getCategoryServiceTemplates('healthcare').length, 3);
  assert.equal(getCategoryServiceTemplates('personal_care')[0]?.name, 'Haircut & Styling');
  assert.equal(getCategoryServiceTemplates('shopping')[0]?.name, 'Express Basket Pickup');
  assert.equal(getCategoryServiceTemplates('food')[0]?.name, 'Takeaway Order Pickup');
  assert.equal(getCategoryServiceTemplates('salon')[0]?.name, 'Haircut & Styling');
  assert.equal(getCategoryServiceTemplates('unknown_xyz')[0]?.name, 'General Walk-In Desk');
});

test('isOsmListing & evaluateBusinessVerificationReadiness block OSM and unready businesses', () => {
  const osmBiz = makeBusiness({ data_source: 'osm_overpass', verification_status: 'unverified' });
  assert.equal(isOsmListing(osmBiz), true);
  const osmReadiness = evaluateBusinessVerificationReadiness({
    business: osmBiz,
    activeServicesCount: 2,
    activeCountersCount: 2,
  });
  assert.equal(osmReadiness.canApprove, false);
  assert.equal(osmReadiness.isOsmSource, true);

  const noOwnerBiz = makeBusiness({ owner_id: null, data_source: 'smartq_merchant' });
  const unready = evaluateBusinessVerificationReadiness({
    business: noOwnerBiz,
    activeServicesCount: 0,
    activeCountersCount: 0,
  });
  assert.equal(unready.canApprove, false);
  assert.equal(unready.blockingReasons.length, 3);

  const readyBiz = makeBusiness();
  const ready = evaluateBusinessVerificationReadiness({
    business: readyBiz,
    activeServicesCount: 1,
    activeCountersCount: 1,
  });
  assert.equal(ready.canApprove, true);
  assert.deepEqual(ready.blockingReasons, []);
});

test('buildOnboardingChecklist & computeBusinessOperationalHealth reflect real config', () => {
  const biz = makeBusiness({ is_verified: false, supports_smartq_booking: false });
  const services: BusinessServiceItem[] = [
    {
      id: 's1',
      business_id: 'biz-1',
      name: 'OPD',
      description: null,
      estimated_duration_minutes: 15,
      fee_amount: 300,
      currency: 'INR',
      is_active: true,
    },
  ];
  const counters: BusinessCounterItem[] = [
    {
      id: 'c1',
      business_id: 'biz-1',
      name: 'Desk 1',
      counter_number: '1',
      status: 'open',
      is_active: true,
      operator_id: null,
    },
  ];

  const checklist = buildOnboardingChecklist({ business: biz, services, counters });
  assert.equal(checklist.totalCount, 6);
  assert.equal(checklist.completedCount, 4);

  const alerts = computeBusinessOperationalHealth({
    business: biz,
    services: [],
    counters: [],
    tokens: [],
  });
  const ids = alerts.map((a) => a.id);
  assert.ok(ids.includes('pending_verification'));
  assert.ok(ids.includes('no_services'));
  assert.ok(ids.includes('no_counters'));
});

test('computeSmartQueueInsights, CapacityIntelligence & Retention compute deterministic metrics', () => {
  const nowMs = Date.parse('2026-11-30T10:00:00.000Z');
  const tokens: QueueTokenRecord[] = [
    {
      id: 't1',
      business_id: 'biz-1',
      service_id: 's1',
      counter_id: 'c1',
      customer_id: 'u1',
      token_number: 1,
      display_token: '#1',
      status: 'completed',
      priority: 1,
      source: 'web',
      qr_secret: null,
      no_show_deadline: null,
      status_reason: null,
      queue_date: '2026-11-30',
      called_at: '2026-11-30T08:05:00.000Z',
      serving_started_at: '2026-11-30T08:06:00.000Z',
      completed_at: '2026-11-30T08:16:00.000Z',
      created_at: '2026-11-30T08:00:00.000Z',
      service_name: 'OPD',
    },
    {
      id: 't2',
      business_id: 'biz-1',
      service_id: 's1',
      counter_id: 'c1',
      customer_id: 'u2',
      token_number: 2,
      display_token: '#2',
      status: 'waiting',
      priority: 0,
      source: 'web',
      qr_secret: null,
      no_show_deadline: null,
      status_reason: null,
      queue_date: '2026-11-30',
      called_at: null,
      serving_started_at: null,
      completed_at: null,
      created_at: '2026-11-30T09:00:00.000Z',
      service_name: 'OPD',
    },
  ];

  const insights = computeSmartQueueInsights(tokens, nowMs);
  assert.equal(insights.todayTokens, 2);
  assert.equal(insights.sevenDayTokens, 2);
  assert.equal(insights.avgWaitMinutes, 6);
  assert.equal(insights.avgServiceMinutes, 10);
  assert.equal(insights.prioritySharePct, 50);

  const counters: BusinessCounterItem[] = [
    { id: 'c1', business_id: 'biz-1', name: 'Desk 1', counter_number: '1', status: 'open', is_active: true },
    { id: 'c2', business_id: 'biz-1', name: 'Desk 2', counter_number: '2', status: 'open', is_active: true },
  ];
  const capacity = computeQueueCapacityIntelligence({ tokens, counters });
  assert.equal(capacity.totalActiveTokens, 1);
  assert.equal(capacity.activeCounterCount, 2);

  const customers: BusinessCustomerRecord[] = [
    {
      customerId: 'u1',
      fullName: 'Aarav',
      maskedEmail: 'aa***@example.com',
      totalTokens: 2,
      completedVisits: 2,
      cancelledTokens: 0,
      noShows: 0,
      totalOrders: 0,
      totalPaidSpend: 0,
      lastActivityAt: '2026-11-30T08:16:00.000Z',
    },
    {
      customerId: 'u2',
      fullName: 'Rohan',
      maskedEmail: 'ro***@example.com',
      totalTokens: 1,
      completedVisits: 0,
      cancelledTokens: 0,
      noShows: 0,
      totalOrders: 0,
      totalPaidSpend: 0,
      lastActivityAt: '2026-11-30T09:00:00.000Z',
    },
  ];
  const reviews: BusinessReviewItem[] = [
    {
      id: 'r1',
      business_id: 'biz-1',
      user_id: 'u1',
      author_name: 'Aarav',
      rating: 5,
      comment: 'Fast service',
      is_visible: true,
      created_at: '2026-11-30T08:20:00.000Z',
    },
  ];
  const retention = computeCustomerRetentionSummary({ customers, reviews });
  assert.equal(retention.totalCustomers, 2);
  assert.equal(retention.repeatCustomers, 1);
  assert.equal(retention.repeatRatePct, 50);
  assert.equal(retention.averageRating, 5);
});
