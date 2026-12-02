import { calculateSmartTokenEta } from '../lib/eta';
import {
  clampPriorityRatio,
  DEFAULT_PRIORITY_RATIO,
  NORMAL_PRIORITY_LEVEL,
  SENIOR_PRIORITY_LEVEL,
} from '../lib/priority';
import {
  ACTIVE_TOKEN_STATUSES,
  getIstStartOfTodayIso,
  getTodayIsoDate,
  isActiveTokenStatus,
  parseTokenQrInput,
} from '../lib/queue';
import { isBookableBusinessRow, isOpenStreetMapSourceLike } from '../lib/osmSafety';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import type {
  BusinessCounterItem,
  CustomerTokenLiveView,
  QueueTokenRecord,
  QueueTokenStatus,
  ServiceResult,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const VALID_STATUSES: readonly QueueTokenStatus[] = [
  'waiting',
  'called',
  'serving',
  'recalled',
  'completed',
  'cancelled',
  'no_show',
];

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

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

function normalizeStatus(value: unknown): QueueTokenStatus {
  if (typeof value === 'string' && (VALID_STATUSES as readonly string[]).includes(value)) {
    return value as QueueTokenStatus;
  }
  return 'waiting';
}

function isRpcMissingError(error: { code?: string; message?: string }): boolean {
  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    message.includes('could not find the function') ||
    message.includes('does not exist')
  );
}

export function readServiceDurationMinutes(raw: Record<string, unknown>): number | null {
  const value = toNumberOrNull(
    raw.estimated_duration_min ??
      raw.estimated_duration_minutes ??
      raw.avg_duration_minutes ??
      raw.duration_minutes
  );
  return value !== null && value > 0 ? value : null;
}

export function mapCounterRow(raw: Record<string, unknown>): BusinessCounterItem {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    name: toStringOrNull(raw.name) ?? 'Counter',
    counter_number: toStringOrNull(raw.counter_number ?? raw.code),
    status: toStringOrNull(raw.status),
    is_active: typeof raw.is_active === 'boolean' ? raw.is_active : true,
    operator_id: toStringOrNull(raw.operator_id),
  };
}

export function mapTokenRow(raw: Record<string, unknown>): QueueTokenRecord {
  const tokenNumber = toNumber(raw.token_number, 0);
  const explicitDisplay = toStringOrNull(raw.display_token ?? raw.token_code);
  const displayToken = explicitDisplay ?? (tokenNumber > 0 ? `#${tokenNumber}` : '#—');

  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    service_id: toStringOrNull(raw.service_id),
    counter_id: toStringOrNull(raw.counter_id),
    customer_id: toStringOrNull(raw.customer_id ?? raw.user_id),
    token_number: tokenNumber,
    display_token: displayToken,
    status: normalizeStatus(raw.status),
    priority:
      typeof raw.is_priority === 'boolean'
        ? raw.is_priority
          ? SENIOR_PRIORITY_LEVEL
          : NORMAL_PRIORITY_LEVEL
        : toNumber(raw.priority, 0),
    source: toStringOrNull(raw.source ?? raw.booking_source),
    qr_secret: toStringOrNull(raw.qr_secret ?? raw.verification_secret),
    no_show_deadline: toStringOrNull(raw.no_show_deadline),
    status_reason: toStringOrNull(raw.status_reason ?? raw.cancel_reason ?? raw.reason),
    queue_date: toStringOrNull(raw.queue_date),
    called_at: toStringOrNull(raw.called_at),
    serving_started_at: toStringOrNull(raw.serving_started_at ?? raw.serving_at),
    completed_at: toStringOrNull(raw.completed_at),
    created_at: toStringOrNull(raw.created_at) ?? new Date().toISOString(),
  };
}

export function sortQueueTokens(tokens: QueueTokenRecord[]): QueueTokenRecord[] {
  return [...tokens].sort((a, b) => {
    const aActive = isActiveTokenStatus(a.status) ? 0 : 1;
    const bActive = isActiveTokenStatus(b.status) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.token_number !== b.token_number) return a.token_number - b.token_number;
    return a.created_at.localeCompare(b.created_at);
  });
}

export function isTodayToken(token: QueueTokenRecord, todayDate: string = getTodayIsoDate()): boolean {
  if (token.queue_date) {
    return token.queue_date.slice(0, 10) === todayDate;
  }
  const created = new Date(token.created_at);
  if (Number.isNaN(created.getTime())) return false;
  const createdDate = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
  return createdDate === todayDate;
}

export interface BookTokenParams {
  businessId: string;
  serviceId?: string | null;
  counterId?: string | null;
  source?: string;
  priority?: number;
}

export interface CallNextFairTokenParams {
  businessId: string;
  counterId?: string | null;
  fallbackTokenId?: string | null;
}

export interface UpdateTokenStatusParams {
  tokenId: string;
  newStatus: QueueTokenStatus;
  reason?: string | null;
  counterId?: string | null;
}

export interface TokenVerificationResult {
  matched: boolean;
  token: QueueTokenRecord | null;
  message: string;
}

export interface CustomerLiveQueueSnapshot {
  userTokens: QueueTokenRecord[];
  businesses: Record<
    string,
    {
      name: string;
      slug: string | null;
      queuePaused: boolean;
      priorityEnabled: boolean;
      priorityRatio: number;
      consecutivePriorityServed: number;
    }
  >;
  services: Record<string, { name: string; duration: number | null }>;
  countersByBusiness: Record<string, BusinessCounterItem[]>;
  todayTokensByBusiness: Record<string, QueueTokenRecord[]>;
  queueDataUnavailable: boolean;
}

export interface BusinessLiveQueueSnapshot {
  tokens: QueueTokenRecord[];
  counters: BusinessCounterItem[];
  serviceDurationsById: Record<string, number | null>;
}

/**
 * Pure projection from a CustomerLiveQueueSnapshot + timestamp into live token views with Smart ETA.
 * Enables zero-query recalculation on clock ticks and Realtime row patches.
 */
export function buildCustomerLiveViewsFromSnapshot(
  snapshot: CustomerLiveQueueSnapshot,
  nowMs: number = Date.now()
): CustomerTokenLiveView[] {
  const serviceDurationsById = new Map<string, number | null>();
  for (const [serviceId, svc] of Object.entries(snapshot.services)) {
    serviceDurationsById.set(serviceId, svc.duration);
  }

  const counterNameById = new Map<string, string>();
  for (const counters of Object.values(snapshot.countersByBusiness)) {
    for (const counter of counters) {
      counterNameById.set(counter.id, counter.name);
    }
  }

  return snapshot.userTokens.map((token) => {
    const biz = snapshot.businesses[token.business_id];
    const svc = token.service_id ? snapshot.services[token.service_id] : undefined;
    const counterName = token.counter_id ? counterNameById.get(token.counter_id) ?? null : null;

    const enrichedToken: QueueTokenRecord = {
      ...token,
      business_name: biz?.name ?? token.business_name ?? null,
      business_slug: biz?.slug ?? token.business_slug ?? null,
      service_name: svc?.name ?? token.service_name ?? null,
      service_duration_minutes: svc?.duration ?? token.service_duration_minutes ?? null,
      counter_name: counterName ?? token.counter_name ?? null,
    };

    const bizCounters = snapshot.countersByBusiness[token.business_id] ?? [];
    const bizTodayTokens = snapshot.todayTokensByBusiness[token.business_id] ?? [];
    // Ensure the customer's own active token is always present in the business snapshot for calculation
    const hasOwnToken = bizTodayTokens.some((t) => t.id === enrichedToken.id);
    const businessTokens =
      !hasOwnToken && isActiveTokenStatus(enrichedToken.status)
        ? [...bizTodayTokens, enrichedToken]
        : bizTodayTokens;

    const queuePaused = biz?.queuePaused ?? false;
    const eta = calculateSmartTokenEta({
      targetToken: enrichedToken,
      businessTokens,
      counters: bizCounters,
      serviceDurationsById,
      queuePaused,
      queueDataUnavailable: snapshot.queueDataUnavailable,
      priorityPolicy: biz
        ? {
            priorityEnabled: biz.priorityEnabled,
            priorityRatio: biz.priorityRatio,
            consecutivePriorityServed: biz.consecutivePriorityServed,
          }
        : undefined,
      nowMs,
    });

    return {
      token: enrichedToken,
      positionAhead: eta.customersAhead,
      estimatedWaitMinutes: eta.estimatedWaitMinutes,
      estimatedTurnAt: eta.estimatedTurnAt,
      nowServingToken: eta.nowServingToken,
      activeCountersCount: eta.activeCountersCount,
      totalCountersCount: eta.totalCountersCount,
      queuePaused,
      eta,
    };
  });
}

export const queueService = {
  /**
   * Books a digital queue token via the Supabase RPC `book_queue_token`.
   */
  async bookQueueToken(params: BookTokenParams): Promise<ServiceResult<QueueTokenRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: preflightBiz, error: preflightError } = await client
      .from('businesses')
      .select('id, status, booking_enabled, queue_paused, is_active, data_source, verification_status')
      .eq('id', params.businessId)
      .maybeSingle();

    if (!preflightError && preflightBiz) {
      const bizRecord = preflightBiz as Record<string, unknown>;
      if (isOpenStreetMapSourceLike(bizRecord)) {
        return {
          data: null,
          error: 'Unverified OpenStreetMap listings do not support SmartQ token booking.',
          connected: true,
        };
      }
      if (!isBookableBusinessRow(bizRecord)) {
        return {
          data: null,
          error: 'This business is not verified or currently accepting SmartQ token bookings.',
          connected: true,
        };
      }
    }

    const normalizedPriority =
      params.priority === SENIOR_PRIORITY_LEVEL ? SENIOR_PRIORITY_LEVEL : NORMAL_PRIORITY_LEVEL;

    // Prefer the Phase 13 priority-aware signature first; gracefully fall back to the
    // existing 4-argument RPC signature if the migration has not been applied yet.
    let response = await client.rpc('book_queue_token', {
      p_business_id: params.businessId,
      p_service_id: params.serviceId ?? null,
      p_counter_id: params.counterId ?? null,
      p_source: params.source ?? 'web',
      p_priority: normalizedPriority,
    });

    if (response.error && response.error.code === 'PGRST202') {
      response = await client.rpc('book_queue_token', {
        p_business_id: params.businessId,
        p_service_id: params.serviceId ?? null,
        p_counter_id: params.counterId ?? null,
        p_source: params.source ?? 'web',
      });
    }

    // Fallback to unprefixed parameter names only if the function signature does not match p_*
    if (response.error && response.error.code === 'PGRST202') {
      response = await client.rpc('book_queue_token', {
        business_id: params.businessId,
        service_id: params.serviceId ?? null,
        counter_id: params.counterId ?? null,
        source: params.source ?? 'web',
      });
    }

    if (response.error) {
      return {
        data: null,
        error: sanitizeSupabaseError(response.error.message),
        connected: true,
      };
    }

    const rawData = Array.isArray(response.data) ? response.data[0] : response.data;
    if (!rawData || typeof rawData !== 'object') {
      return {
        data: null,
        error: 'Token booking completed but no token record was returned.',
        connected: true,
      };
    }

    return {
      data: mapTokenRow(rawData as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  /**
   * Calls the next fair-scheduled waiting token via the atomic `call_next_token` RPC.
   * Gracefully falls back to `update_token_status` on the client-computed fair next token
   * when the Phase 13 SQL migration has not yet been applied.
   */
  async callNextFairToken(
    params: CallNextFairTokenParams
  ): Promise<ServiceResult<QueueTokenRecord | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const rpcRes = await client.rpc('call_next_token', {
      p_business_id: params.businessId,
      p_counter_id: params.counterId ?? null,
    });

    if (!rpcRes.error) {
      const rawData = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
      if (!rawData || typeof rawData !== 'object') {
        return {
          data: null,
          error: 'No eligible waiting tokens in the queue.',
          connected: true,
        };
      }
      return {
        data: mapTokenRow(rawData as Record<string, unknown>),
        error: null,
        connected: true,
      };
    }

    const isMissingRpc =
      rpcRes.error.code === 'PGRST202' ||
      rpcRes.error.code === '42883' ||
      rpcRes.error.message.toLowerCase().includes('call_next_token');

    if (isMissingRpc && params.fallbackTokenId) {
      return this.updateTokenStatus({
        tokenId: params.fallbackTokenId,
        newStatus: 'called',
        counterId: params.counterId ?? null,
      });
    }

    return {
      data: null,
      error: sanitizeSupabaseError(rpcRes.error.message),
      connected: true,
    };
  },

  /**
   * Updates token status via the Supabase RPC `update_token_status`.
   */
  async updateTokenStatus(
    params: UpdateTokenStatusParams
  ): Promise<ServiceResult<QueueTokenRecord | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const primaryPayload = {
      p_token_id: params.tokenId,
      p_new_status: params.newStatus,
      p_reason: params.reason ?? null,
      p_counter_id: params.counterId ?? null,
    };

    let response = await client.rpc('update_token_status', primaryPayload);

    if (response.error && response.error.code === 'PGRST202') {
      response = await client.rpc('update_token_status', {
        token_id: params.tokenId,
        new_status: params.newStatus,
        reason: params.reason ?? null,
        counter_id: params.counterId ?? null,
      });
    }

    if (response.error && response.error.code === 'PGRST202') {
      response = await client.rpc('update_token_status', {
        p_token_id: params.tokenId,
        p_status: params.newStatus,
        p_reason: params.reason ?? null,
      });
    }

    if (response.error) {
      return {
        data: null,
        error: sanitizeSupabaseError(response.error.message),
        connected: true,
      };
    }

    const rawData = Array.isArray(response.data) ? response.data[0] : response.data;
    const mapped =
      rawData && typeof rawData === 'object'
        ? mapTokenRow(rawData as Record<string, unknown>)
        : null;

    return {
      data: mapped,
      error: null,
      connected: true,
    };
  },

  /**
   * Checks whether an authenticated customer already holds an active token today at this business.
   */
  async getTodayActiveTokenForBusiness(
    userId: string,
    businessId: string
  ): Promise<ServiceResult<QueueTokenRecord | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('queue_tokens')
      .select('*')
      .eq('customer_id', userId)
      .eq('business_id', businessId)
      .in('status', [...ACTIVE_TOKEN_STATUSES])
      .order('created_at', { ascending: false })
      .limit(5);

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    const today = getTodayIsoDate();
    const mapped = ((data ?? []) as Record<string, unknown>[])
      .map(mapTokenRow)
      .find((t) => isTodayToken(t, today));

    return {
      data: mapped ?? null,
      error: null,
      connected: true,
    };
  },

  /**
   * Loads the raw live queue snapshot for a customer so views can compute Smart ETA
   * and patch Realtime changes in memory without unnecessary repeated database queries.
   */
  async getCustomerLiveSnapshot(userId: string): Promise<ServiceResult<CustomerLiveQueueSnapshot>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: tokenRows, error: tokenError } = await client
      .from('queue_tokens')
      .select('*')
      .eq('customer_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (tokenError) {
      return {
        data: null,
        error: sanitizeSupabaseError(tokenError.message),
        connected: true,
      };
    }

    const userTokens = ((tokenRows ?? []) as Record<string, unknown>[]).map(mapTokenRow);
    if (userTokens.length === 0) {
      return {
        data: {
          userTokens: [],
          businesses: {},
          services: {},
          countersByBusiness: {},
          todayTokensByBusiness: {},
          queueDataUnavailable: false,
        },
        error: null,
        connected: true,
      };
    }

    const businessIds = Array.from(new Set(userTokens.map((t) => t.business_id)));
    const activeBusinessIds = Array.from(
      new Set(
        userTokens.filter((t) => isActiveTokenStatus(t.status)).map((t) => t.business_id)
      )
    );
    const serviceIds = Array.from(
      new Set(userTokens.map((t) => t.service_id).filter((id): id is string => Boolean(id)))
    );

    const [businessesRes, servicesRes, countersRes, todayQueueRes] = await Promise.all([
      client.from('businesses').select('*').in('id', businessIds),
      activeBusinessIds.length > 0
        ? client.from('services').select('*').in('business_id', activeBusinessIds)
        : serviceIds.length > 0
          ? client.from('services').select('*').in('id', serviceIds)
          : Promise.resolve({ data: [], error: null }),
      activeBusinessIds.length > 0
        ? client.from('counters').select('*').in('business_id', activeBusinessIds)
        : Promise.resolve({ data: [], error: null }),
      activeBusinessIds.length > 0
        ? client
            .from('queue_tokens')
            .select(
              'id, business_id, service_id, counter_id, token_number, status, is_priority, queue_date, called_at, serving_at, completed_at, no_show_deadline, created_at'
            )
            .in('business_id', activeBusinessIds)
            .in('status', [...ACTIVE_TOKEN_STATUSES, 'completed'])
            .order('created_at', { ascending: false })
            .limit(350)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const businesses: CustomerLiveQueueSnapshot['businesses'] = {};
    if (!businessesRes.error && businessesRes.data) {
      for (const row of businessesRes.data as Record<string, unknown>[]) {
        businesses[String(row.id)] = {
          name: toStringOrNull(row.name) ?? 'Business',
          slug: toStringOrNull(row.slug),
          queuePaused: Boolean(row.queue_paused),
          priorityEnabled:
            typeof row.priority_enabled === 'boolean' ? row.priority_enabled : true,
          priorityRatio: clampPriorityRatio(
            toNumberOrNull(row.priority_ratio) ?? DEFAULT_PRIORITY_RATIO
          ),
          consecutivePriorityServed: Math.max(
            0,
            Math.floor(toNumberOrNull(row.consecutive_priority_served) ?? 0)
          ),
        };
      }
    }

    const services: CustomerLiveQueueSnapshot['services'] = {};
    if (!servicesRes.error && servicesRes.data) {
      for (const row of servicesRes.data as Record<string, unknown>[]) {
        services[String(row.id)] = {
          name: toStringOrNull(row.name) ?? 'Service',
          duration: readServiceDurationMinutes(row),
        };
      }
    }

    const countersByBusiness: CustomerLiveQueueSnapshot['countersByBusiness'] = {};
    if (!countersRes.error && countersRes.data) {
      for (const row of countersRes.data as Record<string, unknown>[]) {
        const counter = mapCounterRow(row);
        if (!countersByBusiness[counter.business_id]) {
          countersByBusiness[counter.business_id] = [];
        }
        countersByBusiness[counter.business_id].push(counter);
      }
    }

    const todayDate = getTodayIsoDate();
    const todayTokensByBusiness: CustomerLiveQueueSnapshot['todayTokensByBusiness'] = {};
    let queueDataUnavailable = Boolean(activeBusinessIds.length > 0 && todayQueueRes.error);
    if (!todayQueueRes.error && todayQueueRes.data) {
      const mappedToday = ((todayQueueRes.data ?? []) as Record<string, unknown>[])
        .map(mapTokenRow)
        .filter((t) => isTodayToken(t, todayDate));

      for (const t of mappedToday) {
        if (!todayTokensByBusiness[t.business_id]) {
          todayTokensByBusiness[t.business_id] = [];
        }
        todayTokensByBusiness[t.business_id].push(t);
      }
    }

    // Supplement active businesses with anonymized server live queue tokens so RLS restricting
    // peer customer rows never blinds Now Serving or positionAhead on MyTokensPage.
    if (activeBusinessIds.length > 0) {
      const supplementHeaders: Record<string, string> = { Accept: 'application/json' };
      try {
        const { data: sessionData } = await client.auth.getSession();
        if (sessionData?.session?.access_token) {
          supplementHeaders.Authorization = `Bearer ${sessionData.session.access_token}`;
        }
      } catch {
        // Proceed without Bearer header if session unavailable
      }
      const supplementResults = await Promise.all(
        activeBusinessIds.map(async (bizId) => {
          try {
            const res = await fetch(`/api/public/live-queue/${encodeURIComponent(bizId)}`, {
              method: 'GET',
              headers: supplementHeaders,
            });
            if (!res.ok) return null;
            const payload = (await res.json()) as {
              ok?: boolean;
              tokens?: Record<string, unknown>[];
            };
            if (!payload.ok || !Array.isArray(payload.tokens)) return null;
            return {
              bizId,
              tokens: payload.tokens.map((row) =>
                mapTokenRow({
                  ...row,
                  customer_id: null,
                  qr_secret: null,
                })
              ),
            };
          } catch {
            return null;
          }
        })
      );

      let supplementedAny = false;
      for (const item of supplementResults) {
        if (!item) continue;
        supplementedAny = true;
        const existingList = todayTokensByBusiness[item.bizId] ?? [];
        const byId = new Map<string, QueueTokenRecord>();
        for (const anonTok of item.tokens) {
          byId.set(anonTok.id, anonTok);
        }
        // Keep customer's own full token rows authoritative (preserving qr_secret & customer_id)
        for (const ownOrDirect of existingList) {
          byId.set(ownOrDirect.id, ownOrDirect);
        }
        todayTokensByBusiness[item.bizId] = Array.from(byId.values());
      }

      if (supplementedAny) {
        queueDataUnavailable = false;
      }
    }

    return {
      data: {
        userTokens,
        businesses,
        services,
        countersByBusiness,
        todayTokensByBusiness,
        queueDataUnavailable,
      },
      error: null,
      connected: true,
    };
  },

  /**
   * Fetches all customer tokens (active + past) enriched with Smart ETA,
   * customers ahead, Now Serving token, and estimated turn time.
   */
  async getCustomerLiveTokens(userId: string): Promise<ServiceResult<CustomerTokenLiveView[]>> {
    const snapshotRes = await this.getCustomerLiveSnapshot(userId);
    if (!snapshotRes.connected) {
      return { data: [], error: snapshotRes.error, connected: false };
    }
    if (snapshotRes.error || !snapshotRes.data) {
      return { data: [], error: snapshotRes.error, connected: true };
    }

    return {
      data: buildCustomerLiveViewsFromSnapshot(snapshotRes.data),
      error: null,
      connected: true,
    };
  },

  /**
   * Fetches today's queue tokens, business services, and full counter availability in a single
   * parallel batch for Staff and Business Owner live queue dashboards + Smart ETA.
   */
  async getBusinessQueueSnapshot(
    businessId: string
  ): Promise<ServiceResult<BusinessLiveQueueSnapshot>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const todayIst = getTodayIsoDate();
    const startOfIstTodayIso = getIstStartOfTodayIso();

    const [tokensRes, servicesRes, countersRes] = await Promise.all([
      client
        .from('queue_tokens')
        .select('*')
        .eq('business_id', businessId)
        .or(`queue_date.eq.${todayIst},created_at.gte.${startOfIstTodayIso}`)
        .limit(300),
      client.from('services').select('*').eq('business_id', businessId),
      client.from('counters').select('*').eq('business_id', businessId),
    ]);

    if (tokensRes.error) {
      return {
        data: null,
        error: sanitizeSupabaseError(tokensRes.error.message),
        connected: true,
      };
    }

    const serviceMap = new Map<string, { name: string; duration: number | null }>();
    const serviceDurationsById: Record<string, number | null> = {};
    if (!servicesRes.error && servicesRes.data) {
      for (const row of servicesRes.data as Record<string, unknown>[]) {
        const id = String(row.id);
        const duration = readServiceDurationMinutes(row);
        serviceMap.set(id, {
          name: toStringOrNull(row.name) ?? 'Service',
          duration,
        });
        serviceDurationsById[id] = duration;
      }
    }

    const counters: BusinessCounterItem[] = [];
    const counterMap = new Map<string, string>();
    if (!countersRes.error && countersRes.data) {
      for (const row of countersRes.data as Record<string, unknown>[]) {
        const mappedCounter = mapCounterRow(row);
        counters.push(mappedCounter);
        counterMap.set(mappedCounter.id, mappedCounter.name);
      }
    }

    const mapped = ((tokensRes.data ?? []) as Record<string, unknown>[]).map((row) => {
      const base = mapTokenRow(row);
      const svc = base.service_id ? serviceMap.get(base.service_id) : undefined;
      return {
        ...base,
        service_name: svc?.name ?? null,
        service_duration_minutes: svc?.duration ?? null,
        counter_name: base.counter_id ? counterMap.get(base.counter_id) ?? null : null,
      };
    });

    return {
      data: {
        tokens: sortQueueTokens(mapped),
        counters,
        serviceDurationsById,
      },
      error: null,
      connected: true,
    };
  },

  /**
   * Fetches today's queue tokens for the Business Owner / Operator Console,
   * sorted by active state, priority DESC, and token_number ASC.
   */
  async getBusinessTodayQueue(businessId: string): Promise<ServiceResult<QueueTokenRecord[]>> {
    const snapshotRes = await this.getBusinessQueueSnapshot(businessId);
    if (!snapshotRes.connected) {
      return { data: [], error: snapshotRes.error, connected: false };
    }
    if (snapshotRes.error || !snapshotRes.data) {
      return { data: [], error: snapshotRes.error, connected: true };
    }

    return {
      data: snapshotRes.data.tokens,
      error: null,
      connected: true,
    };
  },

  /**
   * Verifies an arriving customer's Token QR payload or manual QR secret against this business.
   */
  verifyTokenForBusiness(
    businessId: string,
    rawInput: string,
    todayTokens: QueueTokenRecord[]
  ): TokenVerificationResult {
    const parsed = parseTokenQrInput(rawInput);
    if (!parsed.rawInput) {
      return {
        matched: false,
        token: null,
        message: 'Scan a Token QR code or enter a verification secret.',
      };
    }

    if (parsed.businessId && parsed.businessId !== businessId) {
      return {
        matched: false,
        token: null,
        message: 'This QR token belongs to a different business.',
      };
    }

    const matchedToken =
      todayTokens.find((t) => {
        if (parsed.tokenId && parsed.qrSecret) {
          return t.id === parsed.tokenId && t.qr_secret === parsed.qrSecret;
        }
        if (parsed.qrSecret && t.qr_secret) {
          return t.qr_secret.toLowerCase() === parsed.qrSecret.toLowerCase();
        }
        return false;
      }) ?? null;

    if (!matchedToken) {
      return {
        matched: false,
        token: null,
        message: 'No matching token found in today’s queue for that QR or verification secret.',
      };
    }

    return {
      matched: true,
      token: matchedToken,
      message: `Verified ${matchedToken.display_token} (${matchedToken.status}).`,
    };
  },

  /**
   * Allows a customer to switch their counter preference while their token is still waiting.
   */
  async switchTokenCounter(
    tokenId: string,
    counterId: string | null
  ): Promise<ServiceResult<QueueTokenRecord | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const rpcRes = await client.rpc('customer_switch_token_counter', {
      p_token_id: tokenId,
      p_counter_id: counterId,
    });

    if (!rpcRes.error && rpcRes.data) {
      const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
      if (row && typeof row === 'object') {
        return {
          data: mapTokenRow(row as Record<string, unknown>),
          error: null,
          connected: true,
        };
      }
    }

    if (rpcRes.error && !isRpcMissingError(rpcRes.error)) {
      return {
        data: null,
        error: sanitizeSupabaseError(rpcRes.error.message),
        connected: true,
      };
    }

    const { data: authData, error: authErr } = await client.auth.getUser();
    if (authErr || !authData.user) {
      return { data: null, error: 'Please sign in to switch counter.', connected: true };
    }

    const { data, error } = await client
      .from('queue_tokens')
      .update({ counter_id: counterId })
      .eq('id', tokenId)
      .eq('customer_id', authData.user.id)
      .eq('status', 'waiting')
      .select('*')
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: mapTokenRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },
};
