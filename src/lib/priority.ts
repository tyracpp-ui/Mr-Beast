import type { PriorityPolicyConfig, QueueTokenRecord } from '../services/types.ts';

export const NORMAL_PRIORITY_LEVEL = 0;
export const SENIOR_PRIORITY_LEVEL = 1;
export const DEFAULT_PRIORITY_RATIO = 2;
export const MIN_PRIORITY_RATIO = 1;
export const MAX_PRIORITY_RATIO = 5;

export const DEFAULT_PRIORITY_POLICY: PriorityPolicyConfig = {
  priorityEnabled: true,
  priorityRatio: DEFAULT_PRIORITY_RATIO,
  consecutivePriorityServed: 0,
};

export function clampPriorityRatio(value: unknown): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(num)) return DEFAULT_PRIORITY_RATIO;
  return Math.min(MAX_PRIORITY_RATIO, Math.max(MIN_PRIORITY_RATIO, Math.round(num)));
}

export function normalizePriorityPolicy(
  partial?: Partial<PriorityPolicyConfig> | null
): PriorityPolicyConfig {
  return {
    priorityEnabled: partial?.priorityEnabled ?? true,
    priorityRatio: clampPriorityRatio(partial?.priorityRatio),
    consecutivePriorityServed: Math.max(
      0,
      Math.floor(
        typeof partial?.consecutivePriorityServed === 'number' &&
          Number.isFinite(partial.consecutivePriorityServed)
          ? partial.consecutivePriorityServed
          : 0
      )
    ),
  };
}

export function isPriorityToken(token: Pick<QueueTokenRecord, 'priority'>): boolean {
  return (token.priority ?? 0) > 0;
}

function compareArrivalOrder(a: QueueTokenRecord, b: QueueTokenRecord): number {
  if (a.token_number !== b.token_number) return a.token_number - b.token_number;
  return a.created_at.localeCompare(b.created_at);
}

/**
 * Produces the deterministic fair-scheduling service sequence for waiting tokens.
 *
 * Rules:
 * - When priority scheduling is disabled, all waiting tokens are served strictly in arrival/token_number order.
 * - When enabled, serves up to `priorityRatio` consecutive priority tokens before serving 1 normal token
 *   whenever BOTH priority and normal queues have waiting tokens.
 * - Respects the current `consecutivePriorityServed` streak from the business record so normal tokens
 *   are never indefinitely starved.
 * - Handles empty priority or empty normal queues cleanly.
 */
export function buildFairWaitingOrder(
  waitingTokens: ReadonlyArray<QueueTokenRecord>,
  policy?: Partial<PriorityPolicyConfig> | null
): QueueTokenRecord[] {
  const normalized = normalizePriorityPolicy(policy);

  if (!normalized.priorityEnabled) {
    return [...waitingTokens].sort(compareArrivalOrder);
  }

  const priorityQueue = waitingTokens.filter(isPriorityToken).sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return compareArrivalOrder(a, b);
  });
  const normalQueue = waitingTokens.filter((t) => !isPriorityToken(t)).sort(compareArrivalOrder);

  if (priorityQueue.length === 0) return normalQueue;
  if (normalQueue.length === 0) return priorityQueue;

  const result: QueueTokenRecord[] = [];
  let pIdx = 0;
  let nIdx = 0;
  let streak = normalized.consecutivePriorityServed;

  while (pIdx < priorityQueue.length || nIdx < normalQueue.length) {
    const hasPriority = pIdx < priorityQueue.length;
    const hasNormal = nIdx < normalQueue.length;

    if (hasPriority && hasNormal) {
      if (streak >= normalized.priorityRatio) {
        result.push(normalQueue[nIdx++]);
        streak = 0;
      } else {
        result.push(priorityQueue[pIdx++]);
        streak += 1;
      }
    } else if (hasPriority) {
      result.push(priorityQueue[pIdx++]);
    } else if (hasNormal) {
      result.push(normalQueue[nIdx++]);
    }
  }

  return result;
}

/**
 * Selects the single next eligible waiting token according to the business's fair scheduling policy.
 */
export function pickNextFairWaitingToken(
  waitingTokens: ReadonlyArray<QueueTokenRecord>,
  policy?: Partial<PriorityPolicyConfig> | null
): {
  token: QueueTokenRecord | null;
  reason: 'priority_slot' | 'fairness_normal_slot' | 'only_priority' | 'only_normal' | 'fifo' | 'empty';
} {
  if (waitingTokens.length === 0) {
    return { token: null, reason: 'empty' };
  }

  const normalized = normalizePriorityPolicy(policy);
  const ordered = buildFairWaitingOrder(waitingTokens, normalized);
  const next = ordered[0] ?? null;
  if (!next) {
    return { token: null, reason: 'empty' };
  }

  if (!normalized.priorityEnabled) {
    return { token: next, reason: 'fifo' };
  }

  const hasPriority = waitingTokens.some(isPriorityToken);
  const hasNormal = waitingTokens.some((t) => !isPriorityToken(t));

  if (hasPriority && !hasNormal) {
    return { token: next, reason: 'only_priority' };
  }
  if (!hasPriority && hasNormal) {
    return { token: next, reason: 'only_normal' };
  }

  return {
    token: next,
    reason: isPriorityToken(next) ? 'priority_slot' : 'fairness_normal_slot',
  };
}

export function describeFairSchedulingPolicy(
  policy: Partial<PriorityPolicyConfig> | null | undefined,
  lang: 'en' | 'hi' = 'en'
): string {
  const normalized = normalizePriorityPolicy(policy);
  if (!normalized.priorityEnabled) {
    return lang === 'hi'
      ? 'सभी टोकन पहले आओ, पहले पाओ (सामान्य क्रम) के अनुसार बुलाए जाते हैं।'
      : 'All tokens are served in standard first-come, first-served order.';
  }

  const r = normalized.priorityRatio;
  if (lang === 'hi') {
    return `दोनों लाइन में ग्राहक होने पर अधिकतम ${r} सीनियर सिटीजन प्राथमिकता टोकन के बाद 1 सामान्य टोकन अवश्य बुलाया जाता है, ताकि किसी को अनावश्यक प्रतीक्षा न करनी पड़े।`;
  }
  return `When both queues are waiting, up to ${r} Senior Citizen Priority token${r === 1 ? '' : 's'} are served before 1 normal token so normal queues are never blocked.`;
}
