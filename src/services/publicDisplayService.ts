import { calculateBusinessQueueEtaSummary, isCounterAvailable } from '../lib/eta';
import { isLiveQueueEligibleBusiness, isOpenStreetMapSourceLike } from '../lib/osmSafety';
import {
  DEFAULT_PRIORITY_RATIO,
  clampPriorityRatio,
  isPriorityToken,
  normalizePriorityPolicy,
} from '../lib/priority';
import { ACTIVE_TOKEN_STATUSES, getTodayIsoDate } from '../lib/queue';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import {
  isTodayToken,
  mapCounterRow,
  mapTokenRow,
  readServiceDurationMinutes,
} from './queueService';
import type {
  BusinessCounterItem,
  PublicLiveCounterState,
  PublicLiveQueueSnapshot,
  QueueTokenRecord,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';

// Strictly non-PII column projection for public live displays.
// Never selects customer_id, qr_secret, phone, email, or any private booking field.
const ANONYMIZED_PUBLIC_TOKEN_COLUMNS =
  'id, business_id, service_id, counter_id, token_number, status, is_priority, queue_date, called_at, serving_at, completed_at, no_show_deadline, created_at';

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseTimestampDesc(a: string | null, b: string | null): number {
  const ta = a ? new Date(a).getTime() : 0;
  const tb = b ? new Date(b).getTime() : 0;
  return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
}

function mapAnonymizedTokenRow(raw: Record<string, unknown>): QueueTokenRecord {
  // Explicitly strip any customer/secret fields even if an upstream response included them
  const base = mapTokenRow({
    ...raw,
    customer_id: null,
    user_id: null,
    qr_secret: null,
    verification_secret: null,
  });
  return {
    ...base,
    customer_id: null,
    qr_secret: null,
  };
}

/**
 * Maps each counter to its strictly scoped serving and last-called token numbers.
 * Never mixes tokens belonging to other counters.
 */
export function buildPublicCounterStates(
  counters: BusinessCounterItem[],
  todayTokens: QueueTokenRecord[]
): PublicLiveCounterState[] {
  return counters.map((counter) => {
    const counterTokens = todayTokens.filter((t) => t.counter_id === counter.id);

    const servingToken =
      counterTokens
        .filter((t) => t.status === 'serving')
        .sort((a, b) =>
          parseTimestampDesc(
            a.serving_started_at ?? a.called_at ?? a.created_at,
            b.serving_started_at ?? b.called_at ?? b.created_at
          )
        )[0]?.display_token ?? null;

    const lastCalledToken =
      counterTokens
        .filter((t) => t.status === 'called' || t.status === 'recalled')
        .sort((a, b) =>
          parseTimestampDesc(a.called_at ?? a.created_at, b.called_at ?? b.created_at)
        )[0]?.display_token ?? null;

    return {
      id: counter.id,
      name: counter.name,
      counter_number: counter.counter_number,
      status: counter.status,
      is_active: counter.is_active,
      is_available: isCounterAvailable(counter),
      serving_token: servingToken,
      last_called_token: lastCalledToken,
    };
  });
}

function buildSnapshotFromEntities(params: {
  businessRow: Record<string, unknown>;
  counters: BusinessCounterItem[];
  serviceDurationsById: Map<string, number | null>;
  todayTokens: QueueTokenRecord[];
  nowMs?: number;
}): PublicLiveQueueSnapshot {
  const { businessRow, counters, serviceDurationsById, todayTokens, nowMs = Date.now() } = params;

  const publicDisplayEnabled =
    typeof businessRow.public_display_enabled === 'boolean'
      ? businessRow.public_display_enabled
      : true;

  const businessInfo: NonNullable<PublicLiveQueueSnapshot['business']> = {
    id: String(businessRow.id),
    slug: toStringOrNull(businessRow.slug),
    name: toStringOrNull(businessRow.name) ?? 'SmartQ Business',
    category: toStringOrNull(businessRow.category) ?? 'other',
    locality: toStringOrNull(businessRow.locality),
    city: toStringOrNull(businessRow.city),
    queue_paused: Boolean(businessRow.queue_paused ?? false),
    supports_smartq_booking: Boolean(
      businessRow.booking_enabled ??
        businessRow.supports_smartq_booking ??
        businessRow.is_booking_enabled ??
        false
    ),
    public_display_enabled: publicDisplayEnabled,
    priority_enabled:
      typeof businessRow.priority_enabled === 'boolean' ? businessRow.priority_enabled : true,
    priority_ratio: clampPriorityRatio(
      toNumberOrNull(businessRow.priority_ratio) ?? DEFAULT_PRIORITY_RATIO
    ),
    consecutive_priority_served: Math.max(
      0,
      Math.floor(toNumberOrNull(businessRow.consecutive_priority_served) ?? 0)
    ),
  };

  if (!publicDisplayEnabled) {
    return {
      status: 'disabled',
      business: businessInfo,
      nowServingToken: null,
      recentlyCalledToken: null,
      waitingCount: 0,
      priorityWaitingCount: 0,
      normalWaitingCount: 0,
      approxWaitMinutes: null,
      etaAvailability: 'unavailable',
      counters: [],
      updatedAt: new Date(nowMs).toISOString(),
      errorMessage: null,
    };
  }

  const priorityPolicy = normalizePriorityPolicy({
    priorityEnabled: businessInfo.priority_enabled,
    priorityRatio: businessInfo.priority_ratio,
    consecutivePriorityServed: businessInfo.consecutive_priority_served,
  });
  const servingList = todayTokens
    .filter((t) => t.status === 'serving')
    .sort((a, b) =>
      parseTimestampDesc(
        a.serving_started_at ?? a.called_at ?? a.created_at,
        b.serving_started_at ?? b.called_at ?? b.created_at
      )
    );
  const calledList = todayTokens
    .filter((t) => t.status === 'called' || t.status === 'recalled')
    .sort((a, b) =>
      parseTimestampDesc(a.called_at ?? a.created_at, b.called_at ?? b.created_at)
    );
  const waitingList = todayTokens.filter((t) => t.status === 'waiting');
  const priorityWaitingCount = waitingList.filter(isPriorityToken).length;
  const normalWaitingCount = waitingList.length - priorityWaitingCount;

  const etaSummary = calculateBusinessQueueEtaSummary({
    tokens: todayTokens,
    counters,
    serviceDurationsById,
    queuePaused: businessInfo.queue_paused,
    priorityPolicy,
    nowMs,
  });

  // For public screens, display approximate wait for a newly arriving or waiting customer
  const approxWaitMinutes =
    etaSummary.availability === 'estimated'
      ? waitingList.length > 0
        ? etaSummary.lastWaitingWaitMinutes ?? etaSummary.nextWaitingWaitMinutes
        : 0
      : null;

  return {
    status: 'ok',
    business: businessInfo,
    nowServingToken: servingList[0]?.display_token ?? null,
    recentlyCalledToken: calledList[0]?.display_token ?? null,
    waitingCount: waitingList.length,
    priorityWaitingCount,
    normalWaitingCount,
    approxWaitMinutes,
    etaAvailability: etaSummary.availability,
    counters: buildPublicCounterStates(counters, todayTokens),
    updatedAt: new Date(nowMs).toISOString(),
    errorMessage: null,
  };
}

export async function fetchAnonymizedBusinessLiveQueuePayload(identifier: string): Promise<{
  business: Record<string, unknown>;
  counters: BusinessCounterItem[];
  serviceDurationsById: Map<string, number | null>;
  todayTokens: QueueTokenRecord[];
} | null> {
  if (!identifier) return null;
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const client = getSupabaseClient();
    let hasSession = false;
    if (client) {
      try {
        const { data: sessionData } = await client.auth.getSession();
        const token = sessionData?.session?.access_token;
        if (token) {
          headers.Authorization = `Bearer ${token}`;
          hasSession = true;
        }
      } catch {
        // Proceed anonymously if session lookup fails
      }
    }

    const res = await fetch(`/api/public/live-queue/${encodeURIComponent(identifier)}`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      ok?: boolean;
      business?: Record<string, unknown> | null;
      counters?: Record<string, unknown>[];
      services?: Record<string, unknown>[];
      tokens?: Record<string, unknown>[];
      tokensRestricted?: boolean;
    };
    if (!payload.ok || !payload.business) return null;
    if (payload.tokensRestricted && hasSession) {
      return null;
    }

    const counters = Array.isArray(payload.counters)
      ? payload.counters.map(mapCounterRow)
      : [];
    const todayTokens = Array.isArray(payload.tokens)
      ? payload.tokens.map(mapAnonymizedTokenRow)
      : [];
    const serviceDurationsById = new Map<string, number | null>();
    if (Array.isArray(payload.services)) {
      for (const svc of payload.services) {
        serviceDurationsById.set(String(svc.id), readServiceDurationMinutes(svc));
      }
    }

    return {
      business: payload.business,
      counters,
      serviceDurationsById,
      todayTokens,
    };
  } catch {
    return null;
  }
}

export const publicDisplayService = {
  /**
   * Loads anonymized live queue display state for `/live/:slug` or `/live/id/:id`.
   * Prefers the privacy-hardened `get_public_live_queue` RPC, falls back to the
   * sanitized server `/api/public/live-queue/:identifier` endpoint, and finally
   * strict non-PII table queries if needed.
   */
  async getPublicLiveQueue(lookup: {
    slug?: string;
    businessId?: string;
  }): Promise<PublicLiveQueueSnapshot> {
    const client = getSupabaseClient();
    const nowIso = new Date().toISOString();

    if (!client) {
      return {
        status: 'unconfigured',
        business: null,
        nowServingToken: null,
        recentlyCalledToken: null,
        waitingCount: 0,
        priorityWaitingCount: 0,
        normalWaitingCount: 0,
        approxWaitMinutes: null,
        etaAvailability: 'unavailable',
        counters: [],
        updatedAt: nowIso,
        errorMessage: NOT_CONNECTED_ERROR,
      };
    }

    const cleanSlug = lookup.slug?.trim() || null;
    const cleanId = lookup.businessId?.trim() || null;
    if (!cleanSlug && !cleanId) {
      return {
        status: 'not_found',
        business: null,
        nowServingToken: null,
        recentlyCalledToken: null,
        waitingCount: 0,
        priorityWaitingCount: 0,
        normalWaitingCount: 0,
        approxWaitMinutes: null,
        etaAvailability: 'unavailable',
        counters: [],
        updatedAt: nowIso,
        errorMessage: 'No business identifier provided.',
      };
    }

    // 1. Preferred path: SECURITY DEFINER RPC returning strictly anonymized JSONB
    const rpcRes = await client.rpc('get_public_live_queue', {
      p_slug: cleanSlug,
      p_business_id: cleanId,
    });

    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      const payload = rpcRes.data as Record<string, unknown>;
      const status = toStringOrNull(payload.status);
      if (status === 'not_found') {
        return {
          status: 'not_found',
          business: null,
          nowServingToken: null,
          recentlyCalledToken: null,
          waitingCount: 0,
          priorityWaitingCount: 0,
          normalWaitingCount: 0,
          approxWaitMinutes: null,
          etaAvailability: 'unavailable',
          counters: [],
          updatedAt: nowIso,
          errorMessage: 'Business live display not found.',
        };
      }

      const rawBusiness = payload.business as Record<string, unknown> | null;
      if (rawBusiness) {
        if (isOpenStreetMapSourceLike(rawBusiness)) {
          return {
            status: 'not_found',
            business: null,
            nowServingToken: null,
            recentlyCalledToken: null,
            waitingCount: 0,
            priorityWaitingCount: 0,
            normalWaitingCount: 0,
            approxWaitMinutes: null,
            etaAvailability: 'unavailable',
            counters: [],
            updatedAt: nowIso,
            errorMessage: 'Business live display not found.',
          };
        }
        const rawCounters = Array.isArray(payload.counters)
          ? (payload.counters as Record<string, unknown>[]).map(mapCounterRow)
          : [];
        const rawTokens = Array.isArray(payload.tokens)
          ? (payload.tokens as Record<string, unknown>[]).map(mapAnonymizedTokenRow)
          : [];
        const serviceDurationsById = new Map<string, number | null>();
        if (Array.isArray(payload.services)) {
          for (const svc of payload.services as Record<string, unknown>[]) {
            serviceDurationsById.set(String(svc.id), readServiceDurationMinutes(svc));
          }
        }
        return buildSnapshotFromEntities({
          businessRow: rawBusiness,
          counters: rawCounters,
          serviceDurationsById,
          todayTokens: rawTokens,
        });
      }
    }

    const isMissingRpc =
      Boolean(rpcRes.error) &&
      (rpcRes.error?.code === 'PGRST202' ||
        rpcRes.error?.code === '42883' ||
        (rpcRes.error?.message ?? '').toLowerCase().includes('get_public_live_queue'));

    // 2. Server-side anonymized live-queue API (works reliably even when anon RLS restricts queue_tokens)
    const lookupIdentifier = cleanSlug ?? cleanId;
    if (lookupIdentifier) {
      const apiPayload = await fetchAnonymizedBusinessLiveQueuePayload(lookupIdentifier);
      if (apiPayload && !isOpenStreetMapSourceLike(apiPayload.business)) {
        return buildSnapshotFromEntities({
          businessRow: apiPayload.business,
          counters: apiPayload.counters,
          serviceDurationsById: apiPayload.serviceDurationsById,
          todayTokens: apiPayload.todayTokens,
        });
      }
    }

    if (rpcRes.error && !isMissingRpc) {
      return {
        status: 'error',
        business: null,
        nowServingToken: null,
        recentlyCalledToken: null,
        waitingCount: 0,
        priorityWaitingCount: 0,
        normalWaitingCount: 0,
        approxWaitMinutes: null,
        etaAvailability: 'unavailable',
        counters: [],
        updatedAt: nowIso,
        errorMessage: sanitizeSupabaseError(rpcRes.error.message),
      };
    }

    // 3. Fallback path (direct non-PII reads on public tables)
    const key = cleanSlug ? 'slug' : 'id';
    const val = (cleanSlug ?? cleanId) as string;

    let { data: businessRow, error: businessError } = await client
      .from('businesses')
      .select('*')
      .eq(key, val)
      .in('status', ['verified', 'active', 'bookable'])
      .maybeSingle();

    if (
      businessError &&
      (businessError.message.toLowerCase().includes('invalid input value for enum') ||
        businessError.message.toLowerCase().includes('22p02'))
    ) {
      const retry = await client
        .from('businesses')
        .select('*')
        .eq(key, val)
        .in('status', ['verified', 'bookable'])
        .maybeSingle();
      businessRow = retry.data;
      businessError = retry.error;
    }

    if (businessError) {
      return {
        status: 'error',
        business: null,
        nowServingToken: null,
        recentlyCalledToken: null,
        waitingCount: 0,
        priorityWaitingCount: 0,
        normalWaitingCount: 0,
        approxWaitMinutes: null,
        etaAvailability: 'unavailable',
        counters: [],
        updatedAt: nowIso,
        errorMessage: sanitizeSupabaseError(businessError.message),
      };
    }

    if (!businessRow) {
      return {
        status: 'not_found',
        business: null,
        nowServingToken: null,
        recentlyCalledToken: null,
        waitingCount: 0,
        priorityWaitingCount: 0,
        normalWaitingCount: 0,
        approxWaitMinutes: null,
        etaAvailability: 'unavailable',
        counters: [],
        updatedAt: nowIso,
        errorMessage: 'Business not found or inactive.',
      };
    }

    const rawBiz = businessRow as Record<string, unknown>;
    if (!isLiveQueueEligibleBusiness(rawBiz)) {
      return {
        status: 'not_found',
        business: null,
        nowServingToken: null,
        recentlyCalledToken: null,
        waitingCount: 0,
        priorityWaitingCount: 0,
        normalWaitingCount: 0,
        approxWaitMinutes: null,
        etaAvailability: 'unavailable',
        counters: [],
        updatedAt: nowIso,
        errorMessage: 'Business not found or inactive.',
      };
    }
    const bizId = String(rawBiz.id);

    if (rawBiz.public_display_enabled === false) {
      return buildSnapshotFromEntities({
        businessRow: rawBiz,
        counters: [],
        serviceDurationsById: new Map(),
        todayTokens: [],
      });
    }

    const todayDate = getTodayIsoDate();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [countersRes, servicesRes, tokensRes] = await Promise.all([
      client
        .from('counters')
        .select('id, business_id, name, is_active')
        .eq('business_id', bizId)
        .limit(30),
      client
        .from('services')
        .select('id, estimated_duration_min')
        .eq('business_id', bizId)
        .eq('is_active', true)
        .limit(50),
      client
        .from('queue_tokens')
        .select(ANONYMIZED_PUBLIC_TOKEN_COLUMNS)
        .eq('business_id', bizId)
        .in('status', [...ACTIVE_TOKEN_STATUSES, 'completed'])
        .gte('created_at', startOfToday.toISOString())
        .order('created_at', { ascending: false })
        .limit(300),
    ]);

    const counters = countersRes.error
      ? []
      : ((countersRes.data ?? []) as Record<string, unknown>[]).map(mapCounterRow);

    const serviceDurationsById = new Map<string, number | null>();
    if (!servicesRes.error && servicesRes.data) {
      for (const svc of servicesRes.data as Record<string, unknown>[]) {
        serviceDurationsById.set(String(svc.id), readServiceDurationMinutes(svc));
      }
    }

    const todayTokens = tokensRes.error
      ? []
      : ((tokensRes.data ?? []) as Record<string, unknown>[])
          .map(mapAnonymizedTokenRow)
          .filter((t) => isTodayToken(t, todayDate));

    return buildSnapshotFromEntities({
      businessRow: rawBiz,
      counters,
      serviceDurationsById,
      todayTokens,
    });
  },
};
