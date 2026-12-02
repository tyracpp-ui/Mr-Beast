import { buildFairWaitingOrder } from './priority.ts';
import type {
  BusinessCounterItem,
  EtaAvailability,
  EtaDurationSource,
  PriorityPolicyConfig,
  QueueTokenRecord,
  QueueTokenStatus,
  TokenEtaDetails,
} from '../services/types.ts';

export const DEFAULT_SERVICE_DURATION_MIN = 10;
export const MIN_VALID_DURATION_MIN = 1;
export const MAX_VALID_DURATION_MIN = 180;
export const MAX_REALISTIC_ETA_MINUTES = 480;
export const MIN_HISTORICAL_SAMPLES = 3;
const MAX_HISTORICAL_WINDOW = 20;

const UNAVAILABLE_COUNTER_STATUSES = new Set([
  'paused',
  'closed',
  'inactive',
  'offline',
  'break',
  'disabled',
]);

export interface CounterAvailabilitySummary {
  totalCountersCount: number;
  availableCountersCount: number;
  hasConfiguredCounters: boolean;
  effectiveCapacity: number;
  unavailableBecauseNoActiveCounters: boolean;
}

export interface BusinessQueueEtaSummary {
  availability: Exclude<EtaAvailability, 'called' | 'serving' | 'terminal'>;
  nextWaitingWaitMinutes: number | null;
  nextWaitingTurnAt: string | null;
  lastWaitingWaitMinutes: number | null;
  lastWaitingTurnAt: string | null;
  averageServiceMinutes: number;
  durationSource: EtaDurationSource;
  historicalSampleCount: number;
  availableCountersCount: number;
  totalCountersCount: number;
  waitingCount: number;
  servingCount: number;
  calledCount: number;
  nowServingToken: string | null;
}

/**
 * Determines whether a counter record is currently open and able to serve tokens.
 * Respects `counters.is_active` and optional `counters.status` values.
 */
export function isCounterAvailable(counter: Pick<BusinessCounterItem, 'is_active' | 'status'>): boolean {
  if (!counter.is_active) return false;
  if (counter.status) {
    const normalized = counter.status.trim().toLowerCase();
    if (UNAVAILABLE_COUNTER_STATUSES.has(normalized)) {
      return false;
    }
  }
  return true;
}

/**
 * Summarizes counter capacity for a business.
 * - If counters are configured (`counters.length > 0`) and none are available -> capacity is 0 (ETA unavailable).
 * - If no counters rows are configured at all (`counters.length === 0`) -> single-desk fallback capacity of 1.
 */
export function summarizeCounterAvailability(
  counters: ReadonlyArray<Pick<BusinessCounterItem, 'id' | 'is_active' | 'status'>>
): CounterAvailabilitySummary {
  const totalCountersCount = counters.length;
  if (totalCountersCount === 0) {
    return {
      totalCountersCount: 0,
      availableCountersCount: 1,
      hasConfiguredCounters: false,
      effectiveCapacity: 1,
      unavailableBecauseNoActiveCounters: false,
    };
  }

  const availableCountersCount = counters.filter(isCounterAvailable).length;
  return {
    totalCountersCount,
    availableCountersCount,
    hasConfiguredCounters: true,
    effectiveCapacity: availableCountersCount,
    unavailableBecauseNoActiveCounters: availableCountersCount === 0,
  };
}

/**
 * Extracts valid observed service durations (in minutes) from completed tokens
 * that have both `serving_started_at` and `completed_at` timestamps.
 * Excludes cancelled, no-show, negative, or extreme outlier records.
 */
export function extractCompletedServiceDurations(
  tokens: ReadonlyArray<QueueTokenRecord>,
  serviceId?: string | null
): number[] {
  const completed = tokens
    .filter((t) => {
      if (t.status !== 'completed') return false;
      if (serviceId && t.service_id !== serviceId) return false;
      return Boolean(t.serving_started_at && t.completed_at);
    })
    .sort((a, b) => {
      const aTime = Date.parse(a.completed_at ?? a.created_at);
      const bTime = Date.parse(b.completed_at ?? b.created_at);
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    })
    .slice(0, MAX_HISTORICAL_WINDOW);

  const durations: number[] = [];
  for (const token of completed) {
    const startMs = Date.parse(token.serving_started_at as string);
    const endMs = Date.parse(token.completed_at as string);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    const diffMin = (endMs - startMs) / 60_000;
    if (diffMin >= MIN_VALID_DURATION_MIN && diffMin <= MAX_VALID_DURATION_MIN) {
      durations.push(diffMin);
    }
  }

  return durations;
}

/**
 * Computes a robust average duration from valid historical samples.
 * - For >= 5 samples: trimmed mean (drops single min and single max outlier).
 * - For 3-4 samples: median.
 */
function computeRobustAverage(samples: number[]): number | null {
  if (samples.length < MIN_HISTORICAL_SAMPLES) return null;
  const sorted = [...samples].sort((a, b) => a - b);

  if (sorted.length >= 5) {
    const trimmed = sorted.slice(1, -1);
    const sum = trimmed.reduce((acc, v) => acc + v, 0);
    return clampDuration(sum / trimmed.length);
  }

  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return clampDuration(median);
}

function clampDuration(minutes: number): number {
  if (!Number.isFinite(minutes)) return DEFAULT_SERVICE_DURATION_MIN;
  return Math.min(MAX_VALID_DURATION_MIN, Math.max(MIN_VALID_DURATION_MIN, minutes));
}

function clampEtaMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 1;
  return Math.min(MAX_REALISTIC_ETA_MINUTES, Math.max(1, Math.round(minutes)));
}

/**
 * Resolves the best service duration estimate in minutes with strict precedence:
 * 1. Reliable historical duration for the exact `service_id` (>= 3 valid completed tokens)
 * 2. Configured `services.estimated_duration_min` / `estimated_duration_minutes`
 * 3. Reliable historical duration across the business (>= 3 valid completed tokens)
 * 4. Safe fallback (`DEFAULT_SERVICE_DURATION_MIN` = 10 min)
 */
export function resolveEffectiveServiceDuration(params: {
  serviceId?: string | null;
  configuredDurationMin?: number | null;
  completedTokens: ReadonlyArray<QueueTokenRecord>;
  serviceDurationsById?: ReadonlyMap<string, number | null>;
}): {
  minutes: number;
  source: EtaDurationSource;
  sampleCount: number;
} {
  // 1. Service-specific historical pace
  if (params.serviceId) {
    const serviceSamples = extractCompletedServiceDurations(
      params.completedTokens,
      params.serviceId
    );
    const serviceAvg = computeRobustAverage(serviceSamples);
    if (serviceAvg !== null) {
      return {
        minutes: serviceAvg,
        source: 'historical_service',
        sampleCount: serviceSamples.length,
      };
    }
  }

  // 2. Configured service duration from `services.estimated_duration_min` / `estimated_duration_minutes`
  const mappedDuration =
    params.configuredDurationMin ??
    (params.serviceId ? params.serviceDurationsById?.get(params.serviceId) ?? null : null);
  if (typeof mappedDuration === 'number' && Number.isFinite(mappedDuration) && mappedDuration > 0) {
    return {
      minutes: clampDuration(mappedDuration),
      source: 'service_configured',
      sampleCount: 0,
    };
  }

  // 3. Business-wide historical pace
  const businessSamples = extractCompletedServiceDurations(params.completedTokens, null);
  const businessAvg = computeRobustAverage(businessSamples);
  if (businessAvg !== null) {
    return {
      minutes: businessAvg,
      source: 'historical_business',
      sampleCount: businessSamples.length,
    };
  }

  // 4. Safe default fallback
  return {
    minutes: DEFAULT_SERVICE_DURATION_MIN,
    source: 'default_fallback',
    sampleCount: 0,
  };
}

/**
 * Sorts tokens in strict SmartQ service order:
 * priority DESC -> token_number ASC -> created_at ASC
 */
export function sortTokensInQueueOrder(tokens: ReadonlyArray<QueueTokenRecord>): QueueTokenRecord[] {
  return [...tokens].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.token_number !== b.token_number) return a.token_number - b.token_number;
    return a.created_at.localeCompare(b.created_at);
  });
}

function estimateRemainingMinutesForServingToken(
  token: QueueTokenRecord,
  expectedDurationMin: number,
  nowMs: number
): number {
  if (token.serving_started_at) {
    const startedMs = Date.parse(token.serving_started_at);
    if (Number.isFinite(startedMs)) {
      const elapsedMin = Math.max(0, (nowMs - startedMs) / 60_000);
      // Never negative; if running slightly over average, expect at least 1 minute remaining
      return Math.max(1, expectedDurationMin - elapsedMin);
    }
  }
  // If serving_started_at is unavailable, assume half the service remains
  return Math.max(1, expectedDurationMin * 0.5);
}

function estimateRemainingMinutesForCalledToken(
  token: QueueTokenRecord,
  expectedDurationMin: number,
  nowMs: number
): number {
  if (token.no_show_deadline) {
    const deadlineMs = Date.parse(token.no_show_deadline);
    if (Number.isFinite(deadlineMs) && nowMs >= deadlineMs) {
      // Grace period expired — likely to be skipped or served very soon
      return Math.max(1, Math.min(2, expectedDurationMin * 0.25));
    }
  }
  return expectedDurationMin;
}

/**
 * Finds the privacy-safe `display_token` strictly being served (`status === 'serving'`).
 * Never exposes customer PII or substitutes non-serving tokens when no token is actively serving.
 */
export function resolveNowServingDisplayToken(
  tokens: ReadonlyArray<QueueTokenRecord>
): string | null {
  const serving = tokens
    .filter((t) => t.status === 'serving')
    .sort((a, b) => {
      const aMs = Date.parse(a.serving_started_at ?? a.called_at ?? a.created_at);
      const bMs = Date.parse(b.serving_started_at ?? b.called_at ?? b.created_at);
      return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
    });
  if (serving.length > 0) {
    return serving[0].display_token;
  }

  return null;
}

export type QueueCrowdLevel = 'quiet' | 'moderate' | 'busy';

export interface QueueCrowdSummary {
  level: QueueCrowdLevel;
  label: string;
  description: string;
  toneClass: string;
}

/**
 * Computes a truthful queue crowd-level indicator strictly from active waiting tokens
 * divided by available counter capacity.
 */
export function getQueueCrowdLevel(
  waitingCount: number,
  activeCountersCount: number
): QueueCrowdSummary {
  const safeWaiting = Math.max(0, Math.floor(waitingCount));
  const capacity = Math.max(1, Math.floor(activeCountersCount || 1));
  const perCounter = safeWaiting / capacity;

  if (perCounter <= 2) {
    return {
      level: 'quiet',
      label: 'Quiet Queue',
      description: 'Short or minimal wait expected right now',
      toneClass:
        'border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] text-[var(--sq-success-text)]',
    };
  }
  if (perCounter <= 6) {
    return {
      level: 'moderate',
      label: 'Moderate Crowd',
      description: 'Steady queue movement across active counters',
      toneClass:
        'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)]',
    };
  }
  return {
    level: 'busy',
    label: 'Busy Queue',
    description: 'Higher wait time than usual due to active demand',
    toneClass:
      'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]',
  };
}

export interface CalculateSmartTokenEtaParams {
  targetToken: QueueTokenRecord;
  businessTokens: ReadonlyArray<QueueTokenRecord>;
  counters: ReadonlyArray<Pick<BusinessCounterItem, 'id' | 'is_active' | 'status'>>;
  serviceDurationsById?: ReadonlyMap<string, number | null>;
  priorityPolicy?: Partial<PriorityPolicyConfig> | null;
  queuePaused: boolean;
  queueDataUnavailable?: boolean;
  nowMs?: number;
}

/**
 * Centralized Smart ETA calculation for a single token.
 *
 * Factors considered:
 * - Historical completed token durations (`completed_at - serving_started_at`), outlier-filtered
 * - Fallback to `services.estimated_duration_min` / `estimated_duration_minutes`, then 10 min default
 * - Remaining duration of currently `serving` tokens (using `serving_started_at`)
 * - Pending duration of `called` / `recalled` tokens (respecting expired `no_show_deadline`)
 * - Waiting tokens ahead in strict queue order (`priority DESC`, `token_number ASC`, `created_at ASC`)
 * - Counter availability (`counters.is_active` and `counters.status`) and `businesses.queue_paused`
 * - Excludes `cancelled` and `no_show` tokens from workload
 */
export function calculateSmartTokenEta(params: CalculateSmartTokenEtaParams): TokenEtaDetails {
  const nowMs = params.nowMs ?? Date.now();
  const { targetToken, businessTokens, counters, serviceDurationsById, queuePaused } = params;

  const counterSummary = summarizeCounterAvailability(counters);
  const completedTokens = businessTokens.filter((t) => t.status === 'completed');

  const targetDurationInfo = resolveEffectiveServiceDuration({
    serviceId: targetToken.service_id,
    configuredDurationMin: targetToken.service_duration_minutes ?? null,
    completedTokens,
    serviceDurationsById,
  });

  // Scope tokens to target counter if bound, otherwise full business queue
  const scopedBusinessTokens = targetToken.counter_id
    ? businessTokens.filter(
        (t) => t.counter_id === null || t.counter_id === targetToken.counter_id
      )
    : businessTokens;

  const nowServingToken = resolveNowServingDisplayToken(scopedBusinessTokens);

  // Terminal token states
  if (
    targetToken.status === 'completed' ||
    targetToken.status === 'cancelled' ||
    targetToken.status === 'no_show'
  ) {
    return {
      availability: 'terminal',
      estimatedWaitMinutes: null,
      estimatedTurnAt: null,
      customersAhead: 0,
      nowServingToken,
      activeCountersCount: counterSummary.availableCountersCount,
      totalCountersCount: counterSummary.totalCountersCount,
      effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
      durationSource: targetDurationInfo.source,
      historicalSampleCount: targetDurationInfo.sampleCount,
      isEstimate: true,
    };
  }

  // Currently serving
  if (targetToken.status === 'serving') {
    return {
      availability: 'serving',
      estimatedWaitMinutes: 0,
      estimatedTurnAt: null,
      customersAhead: 0,
      nowServingToken: targetToken.display_token,
      activeCountersCount: counterSummary.availableCountersCount,
      totalCountersCount: counterSummary.totalCountersCount,
      effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
      durationSource: targetDurationInfo.source,
      historicalSampleCount: targetDurationInfo.sampleCount,
      isEstimate: true,
    };
  }

  // Currently called / recalled
  if (targetToken.status === 'called' || targetToken.status === 'recalled') {
    return {
      availability: 'called',
      estimatedWaitMinutes: 0,
      estimatedTurnAt: null,
      customersAhead: 0,
      nowServingToken: nowServingToken ?? targetToken.display_token,
      activeCountersCount: counterSummary.availableCountersCount,
      totalCountersCount: counterSummary.totalCountersCount,
      effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
      durationSource: targetDurationInfo.source,
      historicalSampleCount: targetDurationInfo.sampleCount,
      isEstimate: true,
    };
  }

  // Waiting token: compute customers ahead accurately even if paused or counters inactive
  if (params.queueDataUnavailable) {
    return {
      availability: 'unavailable',
      estimatedWaitMinutes: null,
      estimatedTurnAt: null,
      customersAhead: 0,
      nowServingToken,
      activeCountersCount: counterSummary.availableCountersCount,
      totalCountersCount: counterSummary.totalCountersCount,
      effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
      durationSource: targetDurationInfo.source,
      historicalSampleCount: targetDurationInfo.sampleCount,
      isEstimate: true,
    };
  }

  const waitingPool = scopedBusinessTokens.filter((t) => t.status === 'waiting');
  const waitingPoolWithTarget = waitingPool.some((t) => t.id === targetToken.id)
    ? waitingPool
    : [...waitingPool, targetToken];
  const waitingOrdered = buildFairWaitingOrder(waitingPoolWithTarget, params.priorityPolicy);
  const myWaitingIndex = waitingOrdered.findIndex((t) => t.id === targetToken.id);
  const waitingAheadTokens = myWaitingIndex >= 0 ? waitingOrdered.slice(0, myWaitingIndex) : [];

  const calledTokensInScope = scopedBusinessTokens.filter(
    (t) => (t.status === 'called' || t.status === 'recalled') && t.id !== targetToken.id
  );
  const servingTokensInScope = scopedBusinessTokens.filter(
    (t) => t.status === 'serving' && t.id !== targetToken.id
  );

  // Customers ahead of this waiting token = waiting ahead + called/recalled awaiting service
  const customersAhead = waitingAheadTokens.length + calledTokensInScope.length;

  // Check paused business queue
  if (queuePaused) {
    return {
      availability: 'paused',
      estimatedWaitMinutes: null,
      estimatedTurnAt: null,
      customersAhead,
      nowServingToken,
      activeCountersCount: counterSummary.availableCountersCount,
      totalCountersCount: counterSummary.totalCountersCount,
      effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
      durationSource: targetDurationInfo.source,
      historicalSampleCount: targetDurationInfo.sampleCount,
      isEstimate: true,
    };
  }

  // Check bound counter or business-wide counter availability
  let effectiveCapacity = counterSummary.effectiveCapacity;
  let noActiveCounters = counterSummary.unavailableBecauseNoActiveCounters;

  if (targetToken.counter_id && counters.length > 0) {
    const boundCounter = counters.find((c) => c.id === targetToken.counter_id);
    if (boundCounter) {
      if (!isCounterAvailable(boundCounter)) {
        effectiveCapacity = 0;
        noActiveCounters = true;
      } else {
        effectiveCapacity = 1;
        noActiveCounters = false;
      }
    }
  }

  if (noActiveCounters || effectiveCapacity <= 0) {
    return {
      availability: 'no_active_counters',
      estimatedWaitMinutes: null,
      estimatedTurnAt: null,
      customersAhead,
      nowServingToken,
      activeCountersCount: 0,
      totalCountersCount: counterSummary.totalCountersCount,
      effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
      durationSource: targetDurationInfo.source,
      historicalSampleCount: targetDurationInfo.sampleCount,
      isEstimate: true,
    };
  }

  const getTokenDurationMin = (token: QueueTokenRecord): number =>
    resolveEffectiveServiceDuration({
      serviceId: token.service_id,
      configuredDurationMin: token.service_duration_minutes ?? null,
      completedTokens,
      serviceDurationsById,
    }).minutes;

  const servingRemainingList = servingTokensInScope.map((t) =>
    estimateRemainingMinutesForServingToken(t, getTokenDurationMin(t), nowMs)
  );
  const calledRemainingList = calledTokensInScope.map((t) =>
    estimateRemainingMinutesForCalledToken(t, getTokenDurationMin(t), nowMs)
  );

  let rawWaitMinutes: number;

  if (waitingAheadTokens.length === 0 && calledRemainingList.length === 0) {
    if (servingRemainingList.length === 0) {
      // Counter is free and you are #1 in line — brief counter readiness estimate
      rawWaitMinutes = 1;
    } else if (servingRemainingList.length < effectiveCapacity) {
      // At least one active counter is free right now
      rawWaitMinutes = 1;
    } else {
      // All active counters are busy; next turn opens when the earliest counter finishes
      rawWaitMinutes = Math.min(...servingRemainingList);
    }
  } else {
    const inProgressTotal =
      servingRemainingList.reduce((acc, v) => acc + v, 0) +
      calledRemainingList.reduce((acc, v) => acc + v, 0);
    const waitingAheadWork = waitingAheadTokens.reduce(
      (acc, t) => acc + getTokenDurationMin(t),
      0
    );

    rawWaitMinutes = (inProgressTotal + waitingAheadWork) / effectiveCapacity;
  }

  const estimatedWaitMinutes = clampEtaMinutes(rawWaitMinutes);
  const estimatedTurnAt = new Date(nowMs + estimatedWaitMinutes * 60_000).toISOString();

  return {
    availability: 'estimated',
    estimatedWaitMinutes,
    estimatedTurnAt,
    customersAhead,
    nowServingToken,
    activeCountersCount: counterSummary.availableCountersCount,
    totalCountersCount: counterSummary.totalCountersCount,
    effectiveServiceMinutes: Math.round(targetDurationInfo.minutes),
    durationSource: targetDurationInfo.source,
    historicalSampleCount: targetDurationInfo.sampleCount,
    isEstimate: true,
  };
}

/**
 * Computes a business/counter-level ETA summary for Staff & Owner dashboards.
 */
export function calculateBusinessQueueEtaSummary(params: {
  tokens: ReadonlyArray<QueueTokenRecord>;
  counters: ReadonlyArray<Pick<BusinessCounterItem, 'id' | 'is_active' | 'status'>>;
  serviceDurationsById?: ReadonlyMap<string, number | null>;
  priorityPolicy?: Partial<PriorityPolicyConfig> | null;
  queuePaused: boolean;
  nowMs?: number;
}): BusinessQueueEtaSummary {
  const nowMs = params.nowMs ?? Date.now();
  const counterSummary = summarizeCounterAvailability(params.counters);
  const completedTokens = params.tokens.filter((t) => t.status === 'completed');
  const waitingOrdered = buildFairWaitingOrder(
    params.tokens.filter((t) => t.status === 'waiting'),
    params.priorityPolicy
  );
  const servingCount = params.tokens.filter((t) => t.status === 'serving').length;
  const calledCount = params.tokens.filter(
    (t) => t.status === 'called' || t.status === 'recalled'
  ).length;
  const nowServingToken = resolveNowServingDisplayToken(params.tokens);

  const nextToken = waitingOrdered[0] ?? null;
  const lastToken = waitingOrdered[waitingOrdered.length - 1] ?? null;

  const avgPace = resolveEffectiveServiceDuration({
    serviceId: nextToken?.service_id ?? null,
    configuredDurationMin: nextToken?.service_duration_minutes ?? null,
    completedTokens,
    serviceDurationsById: params.serviceDurationsById,
  });

  if (params.queuePaused) {
    return {
      availability: 'paused',
      nextWaitingWaitMinutes: null,
      nextWaitingTurnAt: null,
      lastWaitingWaitMinutes: null,
      lastWaitingTurnAt: null,
      averageServiceMinutes: Math.round(avgPace.minutes),
      durationSource: avgPace.source,
      historicalSampleCount: avgPace.sampleCount,
      availableCountersCount: counterSummary.availableCountersCount,
      totalCountersCount: counterSummary.totalCountersCount,
      waitingCount: waitingOrdered.length,
      servingCount,
      calledCount,
      nowServingToken,
    };
  }

  if (counterSummary.unavailableBecauseNoActiveCounters) {
    return {
      availability: 'no_active_counters',
      nextWaitingWaitMinutes: null,
      nextWaitingTurnAt: null,
      lastWaitingWaitMinutes: null,
      lastWaitingTurnAt: null,
      averageServiceMinutes: Math.round(avgPace.minutes),
      durationSource: avgPace.source,
      historicalSampleCount: avgPace.sampleCount,
      availableCountersCount: 0,
      totalCountersCount: counterSummary.totalCountersCount,
      waitingCount: waitingOrdered.length,
      servingCount,
      calledCount,
      nowServingToken,
    };
  }

  const nextEta = nextToken
    ? calculateSmartTokenEta({
        targetToken: nextToken,
        businessTokens: params.tokens,
        counters: params.counters,
        serviceDurationsById: params.serviceDurationsById,
        priorityPolicy: params.priorityPolicy,
        queuePaused: false,
        nowMs,
      })
    : null;

  const lastEta = lastToken
    ? calculateSmartTokenEta({
        targetToken: lastToken,
        businessTokens: params.tokens,
        counters: params.counters,
        serviceDurationsById: params.serviceDurationsById,
        priorityPolicy: params.priorityPolicy,
        queuePaused: false,
        nowMs,
      })
    : null;

  return {
    availability: 'estimated',
    nextWaitingWaitMinutes: nextEta?.estimatedWaitMinutes ?? null,
    nextWaitingTurnAt: nextEta?.estimatedTurnAt ?? null,
    lastWaitingWaitMinutes: lastEta?.estimatedWaitMinutes ?? null,
    lastWaitingTurnAt: lastEta?.estimatedTurnAt ?? null,
    averageServiceMinutes: Math.round(avgPace.minutes),
    durationSource: avgPace.source,
    historicalSampleCount: avgPace.sampleCount,
    availableCountersCount: counterSummary.availableCountersCount,
    totalCountersCount: counterSummary.totalCountersCount,
    waitingCount: waitingOrdered.length,
    servingCount,
    calledCount,
    nowServingToken,
  };
}

/**
 * Formats an estimated turn timestamp (ISO string) into a compact locale-aware clock time
 * (e.g., "2:45 PM"). Returns null if input is missing or invalid.
 */
export function formatEstimatedTurnTime(
  isoString: string | null | undefined,
  lang: 'en' | 'hi' = 'en'
): string | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;

  try {
    return date.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return date.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
}

/**
 * Formats duration minutes cleanly for compact display (e.g. "~12 min" or "~1h 15m").
 */
export function formatCompactEtaDuration(
  minutes: number | null | undefined,
  lang: 'en' | 'hi' = 'en'
): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return null;
  const rounded = Math.round(minutes);
  if (rounded === 0) {
    return lang === 'hi' ? 'अभी' : 'Now';
  }
  if (rounded < 60) {
    return lang === 'hi' ? `~${rounded} मिनट` : `~${rounded} min`;
  }
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (lang === 'hi') {
    return mins > 0 ? `~${hrs} घं ${mins} मि` : `~${hrs} घंटे`;
  }
  return mins > 0 ? `~${hrs}h ${mins}m` : `~${hrs}h`;
}

/**
 * Simple status-aware fallback helper preserved for backwards compatibility.
 */
export function calculateBasicWaitMinutes(params: {
  status: QueueTokenStatus;
  waitingAhead: number;
  serviceDurationMinutes: number | null | undefined;
  activeCountersCount: number;
}): number | null {
  if (params.status === 'called' || params.status === 'recalled' || params.status === 'serving') {
    return 0;
  }
  if (params.status !== 'waiting') {
    return null;
  }

  const duration =
    typeof params.serviceDurationMinutes === 'number' &&
    Number.isFinite(params.serviceDurationMinutes) &&
    params.serviceDurationMinutes > 0
      ? clampDuration(params.serviceDurationMinutes)
      : DEFAULT_SERVICE_DURATION_MIN;

  const counters = Math.max(1, params.activeCountersCount || 1);
  if (params.waitingAhead <= 0) {
    return clampEtaMinutes(duration / counters);
  }

  return clampEtaMinutes((params.waitingAhead * duration) / counters);
}
