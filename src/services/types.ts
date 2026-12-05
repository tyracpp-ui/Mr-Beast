import type {
  BusinessMediaAsset,
  DataQualityStatus,
  OperatingHourEntry,
  PublicServiceCatalogItem,
} from '../lib/businessQualityEngine.ts';

export type UserRole = 'customer' | 'business_owner' | 'staff' | 'admin';

export type PublicSignupRole = 'customer' | 'business_owner';

export type ModuleKey =
  | 'landing'
  | 'explore'
  | 'business_profile'
  | 'public_display'
  | 'tokens'
  | 'history'
  | 'notifications'
  | 'health'
  | 'auth'
  | 'account'
  | 'customer'
  | 'staff'
  | 'business'
  | 'admin';

export interface PriorityPolicyConfig {
  priorityEnabled: boolean;
  priorityRatio: number;
  consecutivePriorityServed: number;
}

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
  connected: boolean;
}

export interface HealthCheckResult {
  connected: boolean;
  configured: boolean;
  clientInitialized: boolean;
  checkedAt: string;
  statusLabel: string;
  detail: string;
  errorMessage: string | null;
  httpStatus: number | null;
  capabilities: {
    auth: 'ready' | 'unconfigured' | 'error';
    database: 'ready' | 'unconfigured' | 'error';
    storage: 'ready' | 'unconfigured' | 'error';
    realtime: 'ready' | 'unconfigured' | 'error';
  };
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
  is_demo?: boolean;
  preferred_language?: string | null;
  address?: string | null;
  locality?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface LocalityRecord {
  id: string;
  slug: string;
  name: string;
  ward: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  data_source: string | null;
  is_active: boolean;
  created_at: string | null;
}

export interface BusinessRecord {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
}

export interface BusinessDiscoveryItem {
  id: string;
  owner_id?: string | null;
  slug: string | null;
  name: string;
  category: string;
  subcategory: string | null;
  description: string | null;
  address: string | null;
  locality: string | null;
  neighbourhood?: string | null;
  ward?: string | null;
  city: string | null;
  pin_code?: string | null;
  lat: number | null;
  lng: number | null;
  location_accuracy?: 'verified_branch_pin' | 'verified_osm_poi' | 'unverified_missing' | null;
  map_url?: string | null;
  phone: string | null;
  secondary_phone?: string | null;
  email?: string | null;
  whatsapp_number?: string | null;
  website?: string | null;
  logo_url?: string | null;
  cover_image_url?: string | null;
  photos?: string[];
  opening_hours: Record<string, string> | string | null;
  opening_hours_verified?: boolean;
  operating_hours?: OperatingHourEntry[];
  public_services?: PublicServiceCatalogItem[];
  facilities?: string[];
  specializations?: string[];
  accessibility_info?: string | null;
  media_assets?: BusinessMediaAsset[];
  source_url?: string | null;
  data_collected_at?: string | null;
  quality_status?: DataQualityStatus | null;
  data_confidence_score?: number | null;
  last_verified_at?: string | null;
  is_verified: boolean;
  verification_status: string | null;
  status?: string | null;
  data_source?: string | null;
  is_demo?: boolean;
  is_active: boolean;
  supports_smartq_booking: boolean;
  queue_paused: boolean;
  no_show_grace_minutes: number;
  priority_enabled?: boolean;
  priority_ratio?: number;
  consecutive_priority_served?: number;
  public_display_enabled?: boolean;
  average_rating: number | null;
  review_count: number;
  active_services_count: number;
  active_counters_count?: number;
  created_at: string | null;
}

export interface BusinessServiceItem {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  estimated_duration_minutes: number | null;
  fee_amount: number | null;
  currency: string | null;
  is_active: boolean;
}

export interface BusinessCounterItem {
  id: string;
  business_id: string;
  name: string;
  counter_number: string | null;
  status: string | null;
  is_active: boolean;
  operator_id?: string | null;
}

export interface StaffCounterAssignment {
  counter: BusinessCounterItem;
  business: {
    id: string;
    name: string;
    slug: string | null;
    locality: string | null;
    city: string | null;
    queue_paused: boolean;
    no_show_grace_minutes: number;
    priority_enabled: boolean;
    priority_ratio: number;
    consecutive_priority_served: number;
    status: string | null;
  } | null;
  activeCountersCount: number;
}

export interface BusinessReviewItem {
  id: string;
  business_id: string;
  user_id: string | null;
  author_name: string | null;
  rating: number;
  comment: string | null;
  is_visible: boolean;
  created_at: string | null;
}

export interface ProductRecord {
  id: string;
  business_id: string;
  name: string;
  price: number;
  in_stock: boolean;
  created_at: string;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type PaymentMethod = 'pay_later' | 'pay_now_sandbox';

export interface OrderLineItem {
  product_id: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
}

export interface OrderRecord {
  id: string;
  business_id: string;
  customer_id: string;
  items: OrderLineItem[];
  total_amount: number;
  order_status: OrderStatus;
  payment_method: string;
  payment_status: PaymentStatus;
  created_at: string;
  // Client-enriched display fields resolved from public.businesses / owner API
  business_name?: string | null;
  business_slug?: string | null;
  business_address?: string | null;
  business_phone?: string | null;
  customer_name?: string | null;
  customer_email_masked?: string | null;
}

export interface AdminLogRecord {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface DistributionBucket {
  label: string;
  count: number;
}

export interface AdminCoverageOverview {
  totalBusinesses: number;
  verifiedOrBookableCount: number;
  pendingOrUnverifiedCount: number;
  rejectedCount: number;
  localityDistribution: DistributionBucket[];
  wardDistribution: DistributionBucket[];
  recentLogs: AdminLogRecord[];
}

export interface BusinessProfileBundle {
  status: 'ok' | 'not_found' | 'disabled' | 'unconfigured' | 'error';
  business: BusinessDiscoveryItem | null;
  services: BusinessServiceItem[];
  counters: BusinessCounterItem[];
  reviews: BusinessReviewItem[];
  products: ProductRecord[];
  errorMessage: string | null;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
}

export type QueueTokenStatus =
  | 'waiting'
  | 'called'
  | 'serving'
  | 'recalled'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface QueueTokenRecord {
  id: string;
  business_id: string;
  service_id: string | null;
  counter_id: string | null;
  customer_id: string | null;
  token_number: number;
  display_token: string;
  status: QueueTokenStatus;
  priority: number;
  source: string | null;
  qr_secret: string | null;
  no_show_deadline: string | null;
  status_reason: string | null;
  queue_date: string | null;
  called_at: string | null;
  serving_started_at: string | null;
  completed_at: string | null;
  created_at: string;
  business_name?: string | null;
  business_slug?: string | null;
  service_name?: string | null;
  service_duration_minutes?: number | null;
  counter_name?: string | null;
  customer_name?: string | null;
  customer_email_masked?: string | null;
}

export type EtaAvailability =
  | 'estimated'
  | 'called'
  | 'serving'
  | 'paused'
  | 'no_active_counters'
  | 'unavailable'
  | 'terminal';

export type EtaDurationSource =
  | 'historical_service'
  | 'historical_business'
  | 'service_configured'
  | 'default_fallback';

export interface TokenEtaDetails {
  availability: EtaAvailability;
  estimatedWaitMinutes: number | null;
  estimatedTurnAt: string | null;
  customersAhead: number;
  nowServingToken: string | null;
  activeCountersCount: number;
  totalCountersCount: number;
  effectiveServiceMinutes: number;
  durationSource: EtaDurationSource;
  historicalSampleCount: number;
  isEstimate: true;
}

export interface CustomerTokenLiveView {
  token: QueueTokenRecord;
  positionAhead: number;
  estimatedWaitMinutes: number | null;
  estimatedTurnAt?: string | null;
  nowServingToken: string | null;
  activeCountersCount: number;
  totalCountersCount?: number;
  queuePaused: boolean;
  eta?: TokenEtaDetails;
}

export interface TokenQrPayload {
  tokenId: string;
  businessId: string;
  qrSecret: string;
}

export interface BusinessSetupPayload {
  name: string;
  slug: string;
  category: string;
  subcategory: string | null;
  description: string | null;
  address: string | null;
  locality: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  opening_hours: string | null;
  no_show_grace_minutes: number;
  booking_enabled: boolean;
  queue_paused: boolean;
  priority_enabled?: boolean;
  priority_ratio?: number;
  public_display_enabled?: boolean;
}

export interface PublicLiveCounterState {
  id: string;
  name: string;
  counter_number: string | null;
  status: string | null;
  is_active: boolean;
  is_available: boolean;
  serving_token: string | null;
  last_called_token: string | null;
}

export interface PublicLiveQueueSnapshot {
  status: 'ok' | 'disabled' | 'not_found' | 'unconfigured' | 'error';
  business: {
    id: string;
    name: string;
    slug: string | null;
    category: string;
    locality: string | null;
    city: string | null;
    queue_paused: boolean;
    supports_smartq_booking: boolean;
    public_display_enabled: boolean;
    priority_enabled: boolean;
    priority_ratio: number;
    consecutive_priority_served: number;
  } | null;
  nowServingToken: string | null;
  recentlyCalledToken: string | null;
  waitingCount: number;
  priorityWaitingCount: number;
  normalWaitingCount: number;
  approxWaitMinutes: number | null;
  etaAvailability: Exclude<EtaAvailability, 'called' | 'serving' | 'terminal'>;
  counters: PublicLiveCounterState[];
  updatedAt: string;
  errorMessage: string | null;
}

export interface QueueRecord {
  id: string;
  business_id: string;
  name: string;
  status: 'open' | 'paused' | 'closed';
  created_at: string;
}

export interface QueueTicketRecord {
  id: string;
  queue_id: string;
  customer_id: string | null;
  ticket_number: string;
  status: 'waiting' | 'called' | 'serving' | 'completed' | 'cancelled';
  created_at: string;
}

export type NotificationRoleScope =
  | 'customer'
  | 'business_owner'
  | 'staff'
  | 'admin'
  | 'system';

export type NotificationCategory =
  | 'queue'
  | 'eta'
  | 'priority'
  | 'order'
  | 'staff'
  | 'owner'
  | 'security'
  | 'promotional';

export type EtaAlertKind = 'turn_approaching' | 'significant_delay' | 'eta_changed';

export interface NotificationRecord {
  id: string;
  user_id: string;
  role_scope: NotificationRoleScope;
  category: NotificationCategory;
  event_type: string;
  title: string;
  body: string;
  action_url: string | null;
  business_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  dedupe_key: string | null;
  is_read: boolean;
  read_at: string | null;
  push_dispatched_at: string | null;
  created_at: string;
}

export interface NotificationPreferencesRecord {
  user_id: string;
  queue_updates: boolean;
  eta_alerts: boolean;
  order_updates: boolean;
  promotional_updates: boolean;
  push_enabled: boolean;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  is_active: boolean;
  failure_count: number;
  last_error: string | null;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PushServerConfig {
  configured: boolean;
  vapidReady: boolean;
  supabaseAdminReady: boolean;
  vapidPublicKey: string | null;
}

export interface PushDeliveryResult {
  delivered: boolean;
  configured?: boolean;
  sentCount?: number;
  deactivatedCount?: number;
  failedCount?: number;
  skippedReason?: string;
  error?: string;
}

export interface BusinessDashboardSummary {
  windowDays: number;
  totalCustomers: number;
  todayBookings: number;
  activeQueueTokens: number;
  completedVisits: number;
  cancelledBookings: number;
  noShows: number;
  totalOrders: number;
  paidOrderCount: number;
  paidRevenue: number;
}

export interface BusinessServiceBreakdownItem {
  serviceId: string;
  serviceName: string;
  totalTokens: number;
  completedTokens: number;
  activeTokens: number;
}

export interface BusinessCounterBreakdownItem {
  counterId: string;
  counterName: string;
  isActive: boolean;
  operatorId?: string | null;
  totalTokens: number;
  completedTokens: number;
  activeTokens: number;
}

export interface BusinessDashboardPayload {
  summary: BusinessDashboardSummary;
  isOsmUnverified: boolean;
  recentTokens: QueueTokenRecord[];
  recentOrders: OrderRecord[];
  serviceBreakdown: BusinessServiceBreakdownItem[];
  counterBreakdown: BusinessCounterBreakdownItem[];
}

export interface BusinessCustomerRecord {
  customerId: string;
  fullName: string;
  maskedEmail: string | null;
  totalTokens: number;
  completedVisits: number;
  cancelledTokens: number;
  noShows: number;
  totalOrders: number;
  totalPaidSpend: number;
  lastActivityAt: string | null;
}

export interface BusinessVerificationReadiness {
  canApprove: boolean;
  isOsmSource: boolean;
  hasOwner: boolean;
  hasActiveService: boolean;
  hasActiveCounter: boolean;
  blockingReasons: string[];
}

export interface AdminUserSummary {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isDemo: boolean;
  createdAt: string;
}

export interface AdminLiveQueueSummary {
  businessId: string;
  businessName: string;
  activeCount: number;
  completedToday: number;
}

export interface AdminAbuseSignal {
  subjectType: 'customer' | 'business';
  subjectId: string;
  subjectName: string;
  reason: string;
  severity: 'medium' | 'high';
}

export interface AdminPlatformOverview {
  osmListingsCount: number;
  users: AdminUserSummary[];
  liveQueueMonitor: AdminLiveQueueSummary[];
  abuseSignals: AdminAbuseSignal[];
}


