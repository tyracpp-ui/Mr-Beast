import { hasValidCoordinates } from '../lib/location';
import {
  guardOwnerBusinessWritePayload,
  resolveBusinessVerificationAndBookingFlags,
} from '../lib/osmSafety';
import { clampPriorityRatio, DEFAULT_PRIORITY_RATIO } from '../lib/priority';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import { mapOrderRow } from './orderService';
import { mapTokenRow } from './queueService';
import type {
  BusinessCounterItem,
  BusinessCustomerRecord,
  BusinessDashboardPayload,
  BusinessDiscoveryItem,
  BusinessServiceItem,
  BusinessSetupPayload,
  ServiceResult,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function mapOwnerBusinessRow(raw: Record<string, unknown>): BusinessDiscoveryItem {
  const lat = toNumberOrNull(raw.lat ?? raw.latitude);
  const lng = toNumberOrNull(raw.lng ?? raw.longitude);
  const flags = resolveBusinessVerificationAndBookingFlags(raw);
  const dataSource = toStringOrNull(raw.data_source);

  return {
    id: String(raw.id),
    owner_id: toStringOrNull(raw.owner_id),
    slug: toStringOrNull(raw.slug),
    name: toStringOrNull(raw.name) ?? 'Unnamed Business',
    category: toStringOrNull(raw.category) ?? 'other',
    subcategory: toStringOrNull(raw.subcategory ?? raw.sub_category),
    description: toStringOrNull(raw.description),
    address: toStringOrNull(raw.address ?? raw.street_address),
    locality: toStringOrNull(raw.locality ?? raw.area),
    city: toStringOrNull(raw.city) ?? 'Bhopal',
    lat: hasValidCoordinates(lat, lng) ? lat : null,
    lng: hasValidCoordinates(lat, lng) ? lng : null,
    phone: toStringOrNull(raw.public_phone ?? raw.phone ?? raw.contact_phone),
    opening_hours:
      typeof raw.opening_hours === 'string'
        ? raw.opening_hours
        : raw.opening_hours && typeof raw.opening_hours === 'object'
          ? (raw.opening_hours as Record<string, string>)
          : null,
    is_verified: flags.is_verified,
    verification_status: flags.verification_status,
    status: flags.status,
    data_source: dataSource,
    is_demo: Boolean(raw.is_demo),
    is_active: flags.is_active,
    supports_smartq_booking: flags.supports_smartq_booking,
    queue_paused: Boolean(raw.queue_paused ?? false),
    no_show_grace_minutes: Math.max(1, Math.floor(toNumberOrNull(raw.no_show_grace_minutes) ?? 5)),
    priority_enabled: typeof raw.priority_enabled === 'boolean' ? raw.priority_enabled : true,
    priority_ratio: clampPriorityRatio(toNumberOrNull(raw.priority_ratio) ?? DEFAULT_PRIORITY_RATIO),
    consecutive_priority_served: Math.max(
      0,
      Math.floor(toNumberOrNull(raw.consecutive_priority_served) ?? 0)
    ),
    public_display_enabled:
      typeof raw.public_display_enabled === 'boolean' ? raw.public_display_enabled : true,
    average_rating: toNumberOrNull(raw.average_rating ?? raw.rating_avg ?? raw.rating),
    review_count: Math.max(0, Math.floor(toNumberOrNull(raw.review_count) ?? 0)),
    active_services_count: Math.max(0, Math.floor(toNumberOrNull(raw.active_services_count) ?? 0)),
    created_at: toStringOrNull(raw.created_at),
  };
}

function mapServiceRow(raw: Record<string, unknown>): BusinessServiceItem {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    name: toStringOrNull(raw.name) ?? 'Service',
    description: toStringOrNull(raw.description),
    estimated_duration_minutes: toNumberOrNull(
      raw.estimated_duration_min ??
        raw.estimated_duration_minutes ??
        raw.avg_duration_minutes ??
        raw.duration_minutes
    ),
    fee_amount: toNumberOrNull(raw.price ?? raw.fee_amount ?? raw.fee),
    currency: toStringOrNull(raw.currency) ?? 'INR',
    is_active: typeof raw.is_active === 'boolean' ? raw.is_active : true,
  };
}

function mapCounterRow(raw: Record<string, unknown>): BusinessCounterItem {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    name: toStringOrNull(raw.name) ?? 'Counter',
    counter_number: toStringOrNull(raw.counter_number ?? raw.code),
    status: toStringOrNull(raw.status) ?? 'open',
    is_active: typeof raw.is_active === 'boolean' ? raw.is_active : true,
    operator_id: toStringOrNull(raw.operator_id),
  };
}

export function mapOwnerDashboardRpcPayload(
  payload: Record<string, unknown>,
  fallbackWindowDays = 30
): BusinessDashboardPayload {
  const rawMetrics = (payload.metrics ?? {}) as Record<string, unknown>;
  const rawTokens = Array.isArray(payload.recentTokens)
    ? (payload.recentTokens as Record<string, unknown>[])
    : [];
  const rawOrders = Array.isArray(payload.recentOrders)
    ? (payload.recentOrders as Record<string, unknown>[])
    : [];
  const rawServices = Array.isArray(payload.serviceBreakdown)
    ? (payload.serviceBreakdown as Record<string, unknown>[])
    : [];
  const rawCounters = Array.isArray(payload.counterBreakdown)
    ? (payload.counterBreakdown as Record<string, unknown>[])
    : [];

  return {
    summary: {
      windowDays: Number(rawMetrics.windowDays ?? fallbackWindowDays),
      totalCustomers: Number(rawMetrics.totalCustomers ?? 0),
      todayBookings: Number(rawMetrics.todayBookings ?? 0),
      activeQueueTokens: Number(rawMetrics.activeQueueTokens ?? 0),
      completedVisits: Number(rawMetrics.completedVisits ?? 0),
      cancelledBookings: Number(rawMetrics.cancelledBookings ?? 0),
      noShows: Number(rawMetrics.noShows ?? 0),
      totalOrders: Number(rawMetrics.totalOrders ?? 0),
      paidOrderCount: Number(rawMetrics.paidOrderCount ?? 0),
      paidRevenue: Number(rawMetrics.paidRevenue ?? 0),
    },
    isOsmUnverified: Boolean(payload.isOsmUnverified),
    recentTokens: rawTokens.map((t) => ({
      ...mapTokenRow(t),
      customer_name: toStringOrNull(t.customer_name) ?? (toStringOrNull(t.customer_id) ? 'SmartQ Customer' : 'Walk-In Guest'),
      customer_email_masked: toStringOrNull(t.customer_email_masked),
      service_name: toStringOrNull(t.service_name),
      service_duration_minutes: toNumberOrNull(t.service_duration_minutes),
      counter_name: toStringOrNull(t.counter_name),
    })),
    recentOrders: rawOrders.map((o) => ({
      ...mapOrderRow(o),
      customer_name: toStringOrNull(o.customer_name) ?? (toStringOrNull(o.customer_id) ? 'SmartQ Customer' : 'Customer'),
      customer_email_masked: toStringOrNull(o.customer_email_masked),
    })),
    serviceBreakdown: rawServices.map((s) => ({
      serviceId: String(s.service_id ?? s.serviceId ?? ''),
      serviceName: String(s.service_name ?? s.serviceName ?? 'Service'),
      totalTokens: Number(s.total_tokens ?? s.totalTokens ?? 0),
      completedTokens: Number(s.completed_tokens ?? s.completedTokens ?? 0),
      activeTokens: Number(s.active_tokens ?? s.activeTokens ?? 0),
    })),
    counterBreakdown: rawCounters.map((c) => ({
      counterId: String(c.counter_id ?? c.counterId ?? ''),
      counterName: String(c.counter_name ?? c.counterName ?? 'Counter'),
      isActive: Boolean(c.is_active ?? c.isActive ?? true),
      operatorId: toStringOrNull(c.operator_id ?? c.operatorId),
      totalTokens: Number(c.total_tokens ?? c.totalTokens ?? 0),
      completedTokens: Number(c.completed_tokens ?? c.completedTokens ?? 0),
      activeTokens: Number(c.active_tokens ?? c.activeTokens ?? 0),
    })),
  };
}

export function mapOwnerCustomerActivityRpcRows(rawRows: unknown): BusinessCustomerRecord[] {
  const rows = Array.isArray(rawRows) ? (rawRows as Record<string, unknown>[]) : [];
  return rows.map((r) => ({
    customerId: String(r.customer_id ?? r.customerId ?? ''),
    fullName: String(r.full_name ?? r.fullName ?? 'SmartQ Customer'),
    maskedEmail: toStringOrNull(r.masked_email ?? r.maskedEmail ?? r.customer_email_masked),
    totalTokens: Number(r.total_tokens ?? r.totalTokens ?? 0),
    completedVisits: Number(r.completed_visits ?? r.completedVisits ?? 0),
    cancelledTokens: Number(r.cancelled_tokens ?? r.cancelledTokens ?? 0),
    noShows: Number(r.no_shows ?? r.noShows ?? 0),
    totalOrders: Number(r.total_orders ?? r.totalOrders ?? 0),
    totalPaidSpend: Number(r.total_paid_spend ?? r.totalPaidSpend ?? 0),
    lastActivityAt: toStringOrNull(r.last_activity_at ?? r.lastActivityAt),
  }));
}

export const ownerService = {
  async getOwnedBusinesses(ownerId: string): Promise<ServiceResult<BusinessDiscoveryItem[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('businesses')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(25);
    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: ((data ?? []) as Record<string, unknown>[]).map(mapOwnerBusinessRow),
      error: null,
      connected: true,
    };
  },

  async saveBusinessProfile(
    ownerId: string,
    businessId: string | null,
    payload: BusinessSetupPayload
  ): Promise<ServiceResult<BusinessDiscoveryItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const basePayload: Record<string, unknown> = {
      name: payload.name.trim(),
      slug: payload.slug.trim().toLowerCase(),
      category: payload.category,
      subcategory: payload.subcategory?.trim() || null,
      address: payload.address?.trim() || null,
      locality: payload.locality?.trim() || null,
      city: payload.city.trim() || 'Bhopal',
      lat: hasValidCoordinates(payload.lat, payload.lng) ? payload.lat : null,
      lng: hasValidCoordinates(payload.lat, payload.lng) ? payload.lng : null,
      public_phone: payload.phone?.trim() || null,
      opening_hours: payload.opening_hours?.trim() || null,
      no_show_grace_minutes: Math.max(1, Math.min(120, Math.round(payload.no_show_grace_minutes))),
      booking_enabled: payload.booking_enabled,
      queue_paused: payload.queue_paused,
    };

    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
      ...(payload.description?.trim() ? { description: payload.description.trim() } : {}),
      ...(typeof payload.priority_enabled === 'boolean'
        ? { priority_enabled: payload.priority_enabled }
        : {}),
      ...(typeof payload.priority_ratio === 'number'
        ? { priority_ratio: clampPriorityRatio(payload.priority_ratio) }
        : {}),
      ...(typeof payload.public_display_enabled === 'boolean'
        ? { public_display_enabled: payload.public_display_enabled }
        : {}),
    };

    const isMissingColumnError = (err: { code?: string; message?: string } | null): boolean => {
      if (!err) return false;
      const code = err.code ?? '';
      const msg = (err.message ?? '').toLowerCase();
      return (
        code === '42703' ||
        code === 'PGRST204' ||
        msg.includes('description') ||
        msg.includes('priority_enabled') ||
        msg.includes('priority_ratio') ||
        msg.includes('public_display_enabled')
      );
    };

    if (businessId) {
      const { data: existingRow } = await client
        .from('businesses')
        .select('id, status, verification_status, data_source')
        .eq('id', businessId)
        .maybeSingle();

      const guardedExtended = guardOwnerBusinessWritePayload({
        existing: (existingRow as Record<string, unknown> | null) ?? null,
        payload: extendedPayload,
      });
      const guardedBase = guardOwnerBusinessWritePayload({
        existing: (existingRow as Record<string, unknown> | null) ?? null,
        payload: basePayload,
      });

      if (!guardedExtended.ok) {
        return { data: null, error: guardedExtended.error, connected: true };
      }
      if (!guardedBase.ok) {
        return { data: null, error: guardedBase.error, connected: true };
      }

      let res = await client
        .from('businesses')
        .update(guardedExtended.payload)
        .eq('id', businessId)
        .select('*')
        .single();

      if (res.error && isMissingColumnError(res.error)) {
        res = await client
          .from('businesses')
          .update(guardedBase.payload)
          .eq('id', businessId)
          .select('*')
          .single();
      }

      if (res.error) {
        return { data: null, error: sanitizeSupabaseError(res.error.message), connected: true };
      }

      return {
        data: mapOwnerBusinessRow(res.data as Record<string, unknown>),
        error: null,
        connected: true,
      };
    }

    const createExtendedGuard = guardOwnerBusinessWritePayload({
      existing: null,
      payload: extendedPayload,
    });
    const createBaseGuard = guardOwnerBusinessWritePayload({
      existing: null,
      payload: basePayload,
    });
    if (!createExtendedGuard.ok) {
      return { data: null, error: createExtendedGuard.error, connected: true };
    }
    if (!createBaseGuard.ok) {
      return { data: null, error: createBaseGuard.error, connected: true };
    }

    let insertRes = await client
      .from('businesses')
      .insert({
        ...createExtendedGuard.payload,
        owner_id: ownerId,
      })
      .select('*')
      .single();

    if (insertRes.error && isMissingColumnError(insertRes.error)) {
      insertRes = await client
        .from('businesses')
        .insert({
          ...createBaseGuard.payload,
          owner_id: ownerId,
        })
        .select('*')
        .single();
    }

    if (insertRes.error) {
      return { data: null, error: sanitizeSupabaseError(insertRes.error.message), connected: true };
    }

    return {
      data: mapOwnerBusinessRow(insertRes.data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  async toggleQueuePaused(
    businessId: string,
    queuePaused: boolean
  ): Promise<ServiceResult<BusinessDiscoveryItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('businesses')
      .update({ queue_paused: queuePaused })
      .eq('id', businessId)
      .select('*')
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: mapOwnerBusinessRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  async setOperatingStatus(
    businessId: string,
    updates: { queue_paused: boolean; booking_enabled: boolean }
  ): Promise<ServiceResult<BusinessDiscoveryItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: existingRow } = await client
      .from('businesses')
      .select('id, status, verification_status, data_source')
      .eq('id', businessId)
      .maybeSingle();

    const guarded = guardOwnerBusinessWritePayload({
      existing: (existingRow as Record<string, unknown> | null) ?? null,
      payload: {
        queue_paused: updates.queue_paused,
        booking_enabled: updates.booking_enabled,
      },
      rejectExplicitEnableOnUnverified: true,
    });

    if (!guarded.ok) {
      return { data: null, error: guarded.error, connected: true };
    }

    const { data, error } = await client
      .from('businesses')
      .update({
        queue_paused: Boolean(guarded.payload.queue_paused),
        booking_enabled: Boolean(guarded.payload.booking_enabled),
      })
      .eq('id', businessId)
      .select('*')
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: mapOwnerBusinessRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  async listServices(businessId: string): Promise<ServiceResult<BusinessServiceItem[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('services')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: true });

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: ((data ?? []) as Record<string, unknown>[]).map(mapServiceRow),
      error: null,
      connected: true,
    };
  },

  async createService(
    businessId: string,
    input: { name: string; estimated_duration_minutes: number; price: number | null; description?: string }
  ): Promise<ServiceResult<BusinessServiceItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    let res = await client
      .from('services')
      .insert({
        business_id: businessId,
        name: input.name.trim(),
        estimated_duration_min: Math.max(1, Math.round(input.estimated_duration_minutes)),
        price: input.price,
        is_active: true,
      })
      .select('*')
      .single();

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      res = await client
        .from('services')
        .insert({
          business_id: businessId,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          estimated_duration_minutes: Math.max(1, Math.round(input.estimated_duration_minutes)),
          price: input.price,
          is_active: true,
        })
        .select('*')
        .single();
    }

    if (res.error) {
      return { data: null, error: sanitizeSupabaseError(res.error.message), connected: true };
    }

    return { data: mapServiceRow(res.data as Record<string, unknown>), error: null, connected: true };
  },

  async toggleServiceActive(
    serviceId: string,
    isActive: boolean
  ): Promise<ServiceResult<BusinessServiceItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('services')
      .update({ is_active: isActive })
      .eq('id', serviceId)
      .select('*')
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return { data: mapServiceRow(data as Record<string, unknown>), error: null, connected: true };
  },

  async deleteService(serviceId: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client.from('services').delete().eq('id', serviceId);
    return { data: null, error: error ? sanitizeSupabaseError(error.message) : null, connected: true };
  },

  async listCounters(businessId: string): Promise<ServiceResult<BusinessCounterItem[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('counters')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: true });

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: ((data ?? []) as Record<string, unknown>[]).map(mapCounterRow),
      error: null,
      connected: true,
    };
  },

  async createCounter(
    businessId: string,
    input: { name: string; counter_number: string | null }
  ): Promise<ServiceResult<BusinessCounterItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    let res = await client
      .from('counters')
      .insert({
        business_id: businessId,
        name: input.name.trim(),
        is_active: true,
      })
      .select('*')
      .single();

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      res = await client
        .from('counters')
        .insert({
          business_id: businessId,
          name: input.name.trim(),
          counter_number: input.counter_number?.trim() || null,
          status: 'open',
          is_active: true,
        })
        .select('*')
        .single();
    }

    if (res.error) {
      return { data: null, error: sanitizeSupabaseError(res.error.message), connected: true };
    }

    return { data: mapCounterRow(res.data as Record<string, unknown>), error: null, connected: true };
  },

  async toggleCounterActive(
    counterId: string,
    isActive: boolean
  ): Promise<ServiceResult<BusinessCounterItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    let res = await client
      .from('counters')
      .update({ is_active: isActive })
      .eq('id', counterId)
      .select('*')
      .single();

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      res = await client
        .from('counters')
        .update({ is_active: isActive, status: isActive ? 'open' : 'closed' })
        .eq('id', counterId)
        .select('*')
        .single();
    }

    if (res.error) {
      return { data: null, error: sanitizeSupabaseError(res.error.message), connected: true };
    }

    return { data: mapCounterRow(res.data as Record<string, unknown>), error: null, connected: true };
  },

  async deleteCounter(counterId: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client.from('counters').delete().eq('id', counterId);
    return { data: null, error: error ? sanitizeSupabaseError(error.message) : null, connected: true };
  },

  async getBusinessDashboard(
    businessId: string,
    days = 30
  ): Promise<ServiceResult<BusinessDashboardPayload>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? null;

    if (accessToken) {
      try {
        const response = await fetch(
          `/api/business/${encodeURIComponent(businessId)}/dashboard?days=${encodeURIComponent(String(days))}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        const body = (await response.json().catch(() => null)) as
          | (BusinessDashboardPayload & { ok?: boolean; error?: string; code?: string })
          | null;

        if (response.ok && body?.ok) {
          return {
            data: {
              summary: body.summary,
              isOsmUnverified: Boolean(body.isOsmUnverified),
              recentTokens: body.recentTokens ?? [],
              recentOrders: body.recentOrders ?? [],
              serviceBreakdown: body.serviceBreakdown ?? [],
              counterBreakdown: body.counterBreakdown ?? [],
            },
            error: null,
            connected: true,
          };
        }

        // Only fall back to RPC if the server is missing service-role config;
        // explicit authorization failures must be returned immediately.
        if (response.status !== 503 && body?.code !== 'MISSING_SERVICE_ROLE_KEY') {
          return {
            data: null,
            error: body?.error ?? `Unable to load business dashboard (HTTP ${response.status}).`,
            connected: true,
          };
        }
      } catch {
        // Fall through to Supabase RPC fallback
      }
    }

    const rpcRes = await client.rpc('get_business_owner_dashboard', {
      p_business_id: businessId,
      p_days: days,
    });

    if (rpcRes.error) {
      return {
        data: null,
        error: sanitizeSupabaseError(rpcRes.error.message),
        connected: true,
      };
    }

    const payload = (rpcRes.data ?? {}) as Record<string, unknown>;

    return {
      data: mapOwnerDashboardRpcPayload(payload, days),
      error: null,
      connected: true,
    };
  },

  async getBusinessCustomers(businessId: string): Promise<ServiceResult<BusinessCustomerRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? null;

    if (accessToken) {
      try {
        const response = await fetch(
          `/api/business/${encodeURIComponent(businessId)}/customers`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        const body = (await response.json().catch(() => null)) as
          | { ok?: boolean; customers?: BusinessCustomerRecord[]; error?: string; code?: string }
          | null;

        if (response.ok && body?.ok) {
          return { data: body.customers ?? [], error: null, connected: true };
        }

        if (response.status !== 503 && body?.code !== 'MISSING_SERVICE_ROLE_KEY') {
          return {
            data: [],
            error: body?.error ?? `Unable to load customer directory (HTTP ${response.status}).`,
            connected: true,
          };
        }
      } catch {
        // Fall through to RPC
      }
    }

    const rpcRes = await client.rpc('get_business_customer_activity', {
      p_business_id: businessId,
      p_limit: 100,
    });

    if (rpcRes.error) {
      return { data: [], error: sanitizeSupabaseError(rpcRes.error.message), connected: true };
    }

    return {
      data: mapOwnerCustomerActivityRpcRows(rpcRes.data),
      error: null,
      connected: true,
    };
  },

  async assignCounterStaff(
    businessId: string,
    counterId: string,
    operatorEmail: string | null
  ): Promise<ServiceResult<BusinessCounterItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const cleanEmail = operatorEmail?.trim() ? operatorEmail.trim().toLowerCase() : null;
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? null;

    if (accessToken) {
      try {
        const response = await fetch(
          `/api/business/${encodeURIComponent(businessId)}/counters/${encodeURIComponent(counterId)}/assign-staff`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ operatorEmail: cleanEmail }),
          }
        );
        const body = (await response.json().catch(() => null)) as
          | { ok?: boolean; counter?: Record<string, unknown>; error?: string; code?: string }
          | null;

        if (response.ok && body?.ok && body.counter) {
          return {
            data: mapCounterRow(body.counter),
            error: null,
            connected: true,
          };
        }

        if (response.status !== 503 && body?.code !== 'MISSING_SERVICE_ROLE_KEY') {
          return {
            data: null,
            error: body?.error ?? `Failed to assign counter staff (HTTP ${response.status}).`,
            connected: true,
          };
        }
      } catch {
        // Fall through to RPC
      }
    }

    const rpcRes = await client.rpc('assign_counter_operator', {
      p_counter_id: counterId,
      p_operator_email: cleanEmail,
    });

    if (rpcRes.error) {
      return { data: null, error: sanitizeSupabaseError(rpcRes.error.message), connected: true };
    }

    const raw = (Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data) as Record<
      string,
      unknown
    > | null;
    if (!raw) {
      return { data: null, error: 'Counter assignment did not return updated row.', connected: true };
    }
    return { data: mapCounterRow(raw), error: null, connected: true };
  },
};
