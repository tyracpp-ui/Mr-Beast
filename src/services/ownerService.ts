import { hasValidCoordinates } from '../lib/location';
import { clampPriorityRatio, DEFAULT_PRIORITY_RATIO } from '../lib/priority';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import type {
  BusinessCounterItem,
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

const ACTIVE_BUSINESS_STATUSES = ['verified', 'active', 'bookable'] as const;

function mapOwnerBusinessRow(raw: Record<string, unknown>): BusinessDiscoveryItem {
  const lat = toNumberOrNull(raw.lat ?? raw.latitude);
  const lng = toNumberOrNull(raw.lng ?? raw.longitude);
  const businessStatus = toStringOrNull(raw.status)?.toLowerCase() ?? null;
  const verificationStatus = toStringOrNull(raw.verification_status) ?? businessStatus;
  const isVerified =
    typeof raw.is_verified === 'boolean'
      ? raw.is_verified
      : verificationStatus?.toLowerCase() === 'verified' ||
        verificationStatus?.toLowerCase() === 'approved' ||
        businessStatus === 'verified' ||
        businessStatus === 'bookable';
  const isActive = businessStatus
    ? (ACTIVE_BUSINESS_STATUSES as readonly string[]).includes(businessStatus)
    : true;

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
    phone: toStringOrNull(raw.phone ?? raw.contact_phone),
    opening_hours:
      typeof raw.opening_hours === 'string'
        ? raw.opening_hours
        : raw.opening_hours && typeof raw.opening_hours === 'object'
          ? (raw.opening_hours as Record<string, string>)
          : null,
    is_verified: isVerified,
    verification_status: verificationStatus,
    status: businessStatus,
    is_active: isActive,
    supports_smartq_booking: Boolean(
      raw.booking_enabled ?? raw.supports_smartq_booking ?? raw.is_booking_enabled ?? false
    ),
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
    average_rating: toNumberOrNull(raw.average_rating ?? raw.rating),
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
  };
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
      description: payload.description?.trim() || null,
      address: payload.address?.trim() || null,
      locality: payload.locality?.trim() || null,
      city: payload.city.trim() || 'Bhopal',
      lat: hasValidCoordinates(payload.lat, payload.lng) ? payload.lat : null,
      lng: hasValidCoordinates(payload.lat, payload.lng) ? payload.lng : null,
      phone: payload.phone?.trim() || null,
      opening_hours: payload.opening_hours?.trim() || null,
      no_show_grace_minutes: Math.max(1, Math.min(120, Math.round(payload.no_show_grace_minutes))),
      booking_enabled: payload.booking_enabled,
      queue_paused: payload.queue_paused,
    };

    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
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
        msg.includes('priority_enabled') ||
        msg.includes('priority_ratio') ||
        msg.includes('public_display_enabled')
      );
    };

    if (businessId) {
      let res = await client
        .from('businesses')
        .update(extendedPayload)
        .eq('id', businessId)
        .select('*')
        .single();

      if (res.error && isMissingColumnError(res.error)) {
        res = await client
          .from('businesses')
          .update(basePayload)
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

    let insertRes = await client
      .from('businesses')
      .insert({
        ...extendedPayload,
        owner_id: ownerId,
      })
      .select('*')
      .single();

    if (insertRes.error && isMissingColumnError(insertRes.error)) {
      insertRes = await client
        .from('businesses')
        .insert({
          ...basePayload,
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

    const { data, error } = await client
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

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return { data: mapServiceRow(data as Record<string, unknown>), error: null, connected: true };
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

    const { data, error } = await client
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

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return { data: mapCounterRow(data as Record<string, unknown>), error: null, connected: true };
  },

  async toggleCounterActive(
    counterId: string,
    isActive: boolean
  ): Promise<ServiceResult<BusinessCounterItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('counters')
      .update({ is_active: isActive, status: isActive ? 'open' : 'closed' })
      .eq('id', counterId)
      .select('*')
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return { data: mapCounterRow(data as Record<string, unknown>), error: null, connected: true };
  },

  async deleteCounter(counterId: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client.from('counters').delete().eq('id', counterId);
    return { data: null, error: error ? sanitizeSupabaseError(error.message) : null, connected: true };
  },
};
