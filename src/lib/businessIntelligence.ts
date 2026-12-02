import { normalizeBusinessCategory, type ServiceCategoryId } from './categories.ts';
import { hasValidCoordinates } from './location.ts';
import { isOpenStreetMapSourceLike } from './osmSafety.ts';
import { isPriorityToken } from './priority.ts';
import { isActiveTokenStatus } from './queue.ts';
import type {
  BusinessCounterItem,
  BusinessCustomerRecord,
  BusinessDiscoveryItem,
  BusinessReviewItem,
  BusinessServiceItem,
  BusinessVerificationReadiness,
  OrderRecord,
  QueueTokenRecord,
} from '../services/types.ts';

export interface ServiceTemplate {
  name: string;
  estimated_duration_minutes: number;
  price: number | null;
}

const CATEGORY_SERVICE_TEMPLATES: Record<ServiceCategoryId, ServiceTemplate[]> = {
  healthcare: [
    { name: 'General OPD Consultation', estimated_duration_minutes: 15, price: 300 },
    { name: 'Follow-up Checkup', estimated_duration_minutes: 10, price: 150 },
    { name: 'Lab Sample / Diagnostic', estimated_duration_minutes: 12, price: null },
  ],
  personal_care: [
    { name: 'Haircut & Styling', estimated_duration_minutes: 25, price: 250 },
    { name: 'Beard Trim & Grooming', estimated_duration_minutes: 15, price: 120 },
    { name: 'Facial / Skin Care', estimated_duration_minutes: 40, price: 700 },
  ],
  shopping: [
    { name: 'Express Basket Pickup', estimated_duration_minutes: 5, price: null },
    { name: 'Monthly Ration Counter', estimated_duration_minutes: 15, price: null },
  ],
  food: [
    { name: 'Takeaway Order Pickup', estimated_duration_minutes: 8, price: null },
    { name: 'Table Check-In (2-4 Guests)', estimated_duration_minutes: 20, price: null },
  ],
  utilities: [
    { name: 'Document Verification', estimated_duration_minutes: 15, price: null },
    { name: 'Bill Payment / Citizen Desk', estimated_duration_minutes: 10, price: null },
  ],
  automotive: [
    { name: 'Express Inspection & Drop-off', estimated_duration_minutes: 15, price: null },
    { name: 'Periodic Service Desk', estimated_duration_minutes: 30, price: 999 },
  ],
  financial: [
    { name: 'Cashier / Passbook Desk', estimated_duration_minutes: 10, price: null },
    { name: 'KYC & Account Advisory', estimated_duration_minutes: 20, price: null },
  ],
  education: [
    { name: 'Admissions & Counselling', estimated_duration_minutes: 20, price: null },
    { name: 'Fee & ID Card Desk', estimated_duration_minutes: 10, price: null },
  ],
  home_services: [
    { name: 'Booking & Dispatch Desk', estimated_duration_minutes: 12, price: 199 },
    { name: 'Appliance Drop-off Diagnostics', estimated_duration_minutes: 15, price: 250 },
  ],
  other: [
    { name: 'General Walk-In Desk', estimated_duration_minutes: 12, price: null },
    { name: 'Express Assistance', estimated_duration_minutes: 8, price: null },
  ],
};

export function getCategoryServiceTemplates(category: string | null | undefined): ServiceTemplate[] {
  const key = normalizeBusinessCategory(category);
  return CATEGORY_SERVICE_TEMPLATES[key] ?? CATEGORY_SERVICE_TEMPLATES.other;
}

export function isOsmListing(business: {
  data_source?: string | null;
  verification_status?: string | null;
  source?: unknown;
  osm_id?: unknown;
  osm_type?: unknown;
}): boolean {
  return isOpenStreetMapSourceLike(business);
}

export function evaluateBusinessVerificationReadiness(params: {
  business: Pick<
    BusinessDiscoveryItem,
    'owner_id' | 'data_source' | 'verification_status' | 'status' | 'supports_smartq_booking'
  >;
  activeServicesCount: number;
  activeCountersCount: number;
}): BusinessVerificationReadiness {
  const osmBlocked = isOsmListing(params.business);
  const hasOwner = Boolean(params.business.owner_id);
  const hasActiveService = params.activeServicesCount > 0;
  const hasActiveCounter = params.activeCountersCount > 0;

  const blockingReasons: string[] = [];
  if (osmBlocked) {
    blockingReasons.push('OpenStreetMap import listing (map directory only — cannot be made bookable)');
  }
  if (!hasOwner) {
    blockingReasons.push('No verified business owner assigned yet');
  }
  if (!hasActiveService) {
    blockingReasons.push('Requires at least 1 active service');
  }
  if (!hasActiveCounter) {
    blockingReasons.push('Requires at least 1 active service counter');
  }

  return {
    canApprove: !osmBlocked && hasOwner && hasActiveService && hasActiveCounter,
    isOsmSource: osmBlocked,
    hasOwner,
    hasActiveService,
    hasActiveCounter,
    blockingReasons,
  };
}

export interface OnboardingChecklistStep {
  id: string;
  label: string;
  completed: boolean;
  actionRoute: string;
}

export interface OnboardingChecklistSummary {
  steps: OnboardingChecklistStep[];
  completedCount: number;
  totalCount: number;
  percentComplete: number;
}

export function buildOnboardingChecklist(params: {
  business: BusinessDiscoveryItem | null;
  services: BusinessServiceItem[];
  counters: BusinessCounterItem[];
}): OnboardingChecklistSummary {
  const biz = params.business;
  const activeServices = params.services.filter((s) => s.is_active);
  const activeCounters = params.counters.filter((c) => c.is_active);
  const hasStaffAssigned = params.counters.some((c) => Boolean(c.operator_id));
  const hasLocationDetails = Boolean(
    biz && (biz.locality || biz.address) && hasValidCoordinates(biz.lat, biz.lng)
  );
  const hasHours = Boolean(
    biz?.opening_hours &&
      (typeof biz.opening_hours === 'string'
        ? biz.opening_hours.trim().length > 0
        : Object.keys(biz.opening_hours).length > 0)
  );

  const steps: OnboardingChecklistStep[] = [
    {
      id: 'profile',
      label: 'Create shop profile & booking slug',
      completed: Boolean(biz && biz.name.trim().length >= 2 && biz.slug),
      actionRoute: '/business/setup',
    },
    {
      id: 'location_hours',
      label: 'Set Bhopal locality, map coordinates & opening hours',
      completed: hasLocationDetails && hasHours,
      actionRoute: '/business/setup',
    },
    {
      id: 'services',
      label: 'Add at least 1 active service for ETA calculation',
      completed: activeServices.length > 0,
      actionRoute: '/business/setup',
    },
    {
      id: 'counters',
      label: 'Configure at least 1 active service counter',
      completed: activeCounters.length > 0,
      actionRoute: '/business/setup',
    },
    {
      id: 'staff',
      label: 'Assign a counter staff operator (optional)',
      completed: hasStaffAssigned,
      actionRoute: '/business/setup',
    },
    {
      id: 'verification',
      label: 'Admin verification & live QR readiness',
      completed: Boolean(biz && biz.is_verified && biz.supports_smartq_booking && !isOsmListing(biz)),
      actionRoute: '/business/qr',
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  return {
    steps,
    completedCount,
    totalCount: steps.length,
    percentComplete: Math.round((completedCount / steps.length) * 100),
  };
}

export interface OperationalHealthAlert {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  actionLabel?: string;
  actionRoute?: string;
}

export function computeBusinessOperationalHealth(params: {
  business: BusinessDiscoveryItem | null;
  services: BusinessServiceItem[];
  counters: BusinessCounterItem[];
  tokens: QueueTokenRecord[];
}): OperationalHealthAlert[] {
  const { business, services, counters, tokens } = params;
  if (!business) return [];

  const alerts: OperationalHealthAlert[] = [];
  const activeServices = services.filter((s) => s.is_active);
  const activeCounters = counters.filter((c) => c.is_active);

  if (isOsmListing(business)) {
    alerts.push({
      id: 'osm_listing',
      severity: 'critical',
      title: 'Map Directory Listing (Non-Bookable)',
      detail:
        'Listings imported from OpenStreetMap remain map-only and cannot accept live digital queue bookings or show customer activity.',
      actionLabel: 'Review Profile',
      actionRoute: '/business/setup',
    });
  } else if (!business.is_verified || !business.supports_smartq_booking) {
    alerts.push({
      id: 'pending_verification',
      severity: 'warning',
      title: 'Verification or Booking Disabled',
      detail:
        'Customers cannot book digital tokens until an administrator verifies your listing and digital booking is enabled.',
      actionLabel: 'Check Setup',
      actionRoute: '/business/setup',
    });
  }

  if (activeServices.length === 0) {
    alerts.push({
      id: 'no_services',
      severity: 'critical',
      title: 'No Active Services Configured',
      detail: 'Add at least one active service so customers can choose a service and receive an accurate ETA.',
      actionLabel: 'Add Service',
      actionRoute: '/business/setup',
    });
  }

  if (activeCounters.length === 0) {
    alerts.push({
      id: 'no_counters',
      severity: 'critical',
      title: 'No Active Counters Open',
      detail: 'Activate at least one service counter to calculate waiting times and call tokens.',
      actionLabel: 'Add Counter',
      actionRoute: '/business/setup',
    });
  }

  if (business.queue_paused) {
    alerts.push({
      id: 'queue_paused',
      severity: 'warning',
      title: 'Queue Currently Paused',
      detail: 'New customer check-ins are on hold while active tokens remain preserved.',
      actionLabel: 'Manage Queue',
      actionRoute: '/business/queue',
    });
  }

  if (!hasValidCoordinates(business.lat, business.lng)) {
    alerts.push({
      id: 'missing_coords',
      severity: 'info',
      title: 'Missing Map Coordinates',
      detail: 'Add latitude and longitude in Setup so nearby Bhopal customers see your pin on the Explore map.',
      actionLabel: 'Set Location',
      actionRoute: '/business/setup',
    });
  }

  const finalized = tokens.filter(
    (t) => t.status === 'completed' || t.status === 'cancelled' || t.status === 'no_show'
  );
  const noShows = tokens.filter((t) => t.status === 'no_show').length;
  if (finalized.length >= 5 && noShows / finalized.length >= 0.25) {
    alerts.push({
      id: 'high_no_show',
      severity: 'warning',
      title: 'Elevated No-Show Rate',
      detail: `${Math.round((noShows / finalized.length) * 100)}% of finalized turns ended as no-show. Consider increasing the grace period or enabling reminders.`,
      actionLabel: 'Adjust Grace Timer',
      actionRoute: '/business/setup',
    });
  }

  return alerts;
}

export interface SmartQueueInsights {
  todayTokens: number;
  sevenDayTokens: number;
  dailyAverage7d: number;
  trendVsDailyAvgPct: number | null;
  avgWaitMinutes: number | null;
  avgServiceMinutes: number | null;
  prioritySharePct: number | null;
  peakHourLabel: string | null;
  peakHourCount: number;
  topServices: Array<{ serviceName: string; count: number }>;
  hourlyDistribution: Array<{ hour: number; label: string; count: number }>;
}

function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display} ${suffix}`;
}

export function computeSmartQueueInsights(
  tokens: QueueTokenRecord[],
  nowMs: number = Date.now()
): SmartQueueInsights {
  const istOffsetMs = 330 * 60 * 1000;
  const nowIst = new Date(nowMs + istOffsetMs);
  const todayIstStr = nowIst.toISOString().slice(0, 10);
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;

  let todayTokens = 0;
  let sevenDayTokens = 0;
  let priorityCount = 0;
  const waitSamples: number[] = [];
  const serviceSamples: number[] = [];
  const hourBuckets = new Map<number, number>();
  const serviceCounts = new Map<string, number>();

  for (const token of tokens) {
    const createdMs = Date.parse(token.created_at);
    if (!Number.isFinite(createdMs)) continue;

    if (createdMs >= sevenDaysAgoMs) {
      sevenDayTokens += 1;
      const istDateStr =
        token.queue_date ?? new Date(createdMs + istOffsetMs).toISOString().slice(0, 10);
      if (istDateStr === todayIstStr) {
        todayTokens += 1;
      }

      if (isPriorityToken(token)) priorityCount += 1;

      const istHour = new Date(createdMs + istOffsetMs).getUTCHours();
      hourBuckets.set(istHour, (hourBuckets.get(istHour) ?? 0) + 1);

      const svcName = token.service_name?.trim() || 'General Queue';
      serviceCounts.set(svcName, (serviceCounts.get(svcName) ?? 0) + 1);

      const waitEndIso = token.serving_started_at ?? token.called_at;
      if (waitEndIso) {
        const waitEndMs = Date.parse(waitEndIso);
        if (Number.isFinite(waitEndMs) && waitEndMs > createdMs) {
          const waitMins = (waitEndMs - createdMs) / 60_000;
          if (waitMins <= 360) waitSamples.push(waitMins);
        }
      }

      if (token.serving_started_at && token.completed_at) {
        const sMs = Date.parse(token.serving_started_at);
        const cMs = Date.parse(token.completed_at);
        if (Number.isFinite(sMs) && Number.isFinite(cMs) && cMs > sMs) {
          const durMins = (cMs - sMs) / 60_000;
          if (durMins >= 0.5 && durMins <= 180) serviceSamples.push(durMins);
        }
      }
    }
  }

  const dailyAverage7d = Math.round((sevenDayTokens / 7) * 10) / 10;
  const trendVsDailyAvgPct =
    dailyAverage7d > 0 ? Math.round(((todayTokens - dailyAverage7d) / dailyAverage7d) * 100) : null;

  const avgWaitMinutes =
    waitSamples.length > 0
      ? Math.round((waitSamples.reduce((a, b) => a + b, 0) / waitSamples.length) * 10) / 10
      : null;

  const avgServiceMinutes =
    serviceSamples.length > 0
      ? Math.round((serviceSamples.reduce((a, b) => a + b, 0) / serviceSamples.length) * 10) / 10
      : null;

  const prioritySharePct =
    sevenDayTokens > 0 ? Math.round((priorityCount / sevenDayTokens) * 100) : null;

  const hourlyDistribution = Array.from(hourBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hour, count]) => ({ hour, label: formatHourLabel(hour), count }));

  let peakHourLabel: string | null = null;
  let peakHourCount = 0;
  for (const bucket of hourlyDistribution) {
    if (bucket.count > peakHourCount) {
      peakHourCount = bucket.count;
      peakHourLabel = bucket.label;
    }
  }

  const topServices = Array.from(serviceCounts.entries())
    .map(([serviceName, count]) => ({ serviceName, count }))
    .sort((a, b) => b.count - a.count || a.serviceName.localeCompare(b.serviceName))
    .slice(0, 6);

  return {
    todayTokens,
    sevenDayTokens,
    dailyAverage7d,
    trendVsDailyAvgPct,
    avgWaitMinutes,
    avgServiceMinutes,
    prioritySharePct,
    peakHourLabel,
    peakHourCount,
    topServices,
    hourlyDistribution,
  };
}

export interface CounterCapacityItem {
  counterId: string;
  counterName: string;
  isActive: boolean;
  assignedActiveCount: number;
  loadSharePct: number;
  statusNote: 'Overloaded' | 'Balanced' | 'Idle' | 'Closed';
}

export interface QueueCapacitySummary {
  totalActiveTokens: number;
  unassignedWaitingCount: number;
  activeCounterCount: number;
  counters: CounterCapacityItem[];
  recommendations: string[];
}

export function computeQueueCapacityIntelligence(params: {
  tokens: QueueTokenRecord[];
  counters: BusinessCounterItem[];
}): QueueCapacitySummary {
  const activeTokens = params.tokens.filter((t) => isActiveTokenStatus(t.status));
  const unassignedWaitingCount = activeTokens.filter((t) => !t.counter_id).length;
  const activeCounterCount = params.counters.filter((c) => c.is_active).length;

  const countByCounter = new Map<string, number>();
  for (const t of activeTokens) {
    if (t.counter_id) {
      countByCounter.set(t.counter_id, (countByCounter.get(t.counter_id) ?? 0) + 1);
    }
  }

  const assignedTotal = Array.from(countByCounter.values()).reduce((a, b) => a + b, 0);
  const avgPerActiveCounter = activeCounterCount > 0 ? activeTokens.length / activeCounterCount : 0;

  const counters: CounterCapacityItem[] = params.counters.map((counter) => {
    const count = countByCounter.get(counter.id) ?? 0;
    const share = assignedTotal > 0 ? Math.round((count / assignedTotal) * 100) : 0;
    let statusNote: CounterCapacityItem['statusNote'] = 'Balanced';
    if (!counter.is_active) {
      statusNote = 'Closed';
    } else if (count === 0) {
      statusNote = 'Idle';
    } else if (avgPerActiveCounter > 0 && count >= Math.max(4, Math.ceil(avgPerActiveCounter * 1.5))) {
      statusNote = 'Overloaded';
    }
    return {
      counterId: counter.id,
      counterName: counter.name,
      isActive: counter.is_active,
      assignedActiveCount: count,
      loadSharePct: share,
      statusNote,
    };
  });

  const recommendations: string[] = [];
  if (activeCounterCount === 0 && activeTokens.length > 0) {
    recommendations.push('No counters are currently active while customers are waiting — open a counter immediately.');
  } else {
    const overloaded = counters.filter((c) => c.statusNote === 'Overloaded');
    const idle = counters.filter((c) => c.statusNote === 'Idle' && c.isActive);
    if (overloaded.length > 0 && idle.length > 0) {
      recommendations.push(
        `Balance queue load: ${overloaded.map((c) => c.counterName).join(', ')} is heavy while ${idle.map((c) => c.counterName).join(', ')} is idle.`
      );
    }
    if (unassignedWaitingCount >= 6 && activeCounterCount === 1 && params.counters.length > 1) {
      recommendations.push(
        `${unassignedWaitingCount} unassigned tokens are waiting with only 1 counter open — consider activating a closed counter.`
      );
    }
  }

  return {
    totalActiveTokens: activeTokens.length,
    unassignedWaitingCount,
    activeCounterCount,
    counters,
    recommendations,
  };
}

export interface CustomerRetentionSummary {
  totalCustomers: number;
  repeatCustomers: number;
  repeatRatePct: number | null;
  totalReviews: number;
  averageRating: number | null;
}

export function computeCustomerRetentionSummary(params: {
  customers: BusinessCustomerRecord[];
  reviews?: BusinessReviewItem[];
}): CustomerRetentionSummary {
  const totalCustomers = params.customers.length;
  const repeatCustomers = params.customers.filter(
    (c) => c.totalTokens + c.totalOrders >= 2
  ).length;
  const repeatRatePct =
    totalCustomers > 0 ? Math.round((repeatCustomers / totalCustomers) * 100) : null;

  const reviews = (params.reviews ?? []).filter((r) => r.is_visible);
  const averageRating =
    reviews.length > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
      : null;

  return {
    totalCustomers,
    repeatCustomers,
    repeatRatePct,
    totalReviews: reviews.length,
    averageRating,
  };
}

export function computePaidOrderRevenue(orders: Pick<OrderRecord, 'payment_status' | 'order_status' | 'total_amount'>[]): {
  paidOrderCount: number;
  paidRevenue: number;
} {
  let paidOrderCount = 0;
  let paidRevenue = 0;
  for (const order of orders) {
    if (order.payment_status === 'paid' && order.order_status !== 'cancelled') {
      paidOrderCount += 1;
      paidRevenue += Number.isFinite(order.total_amount) ? order.total_amount : 0;
    }
  }
  return {
    paidOrderCount,
    paidRevenue: Math.round(paidRevenue * 100) / 100,
  };
}
