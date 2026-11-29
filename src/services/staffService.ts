import { clampPriorityRatio, DEFAULT_PRIORITY_RATIO } from '../lib/priority';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import { queueService } from './queueService';
import type {
  BusinessCounterItem,
  QueueTokenRecord,
  QueueTokenStatus,
  ServiceResult,
  StaffCounterAssignment,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';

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

function mapStaffCounterRow(raw: Record<string, unknown>): BusinessCounterItem {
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

export interface StaffTokenActionParams {
  assignment: StaffCounterAssignment;
  token: QueueTokenRecord;
  newStatus: Extract<QueueTokenStatus, 'called' | 'recalled' | 'serving' | 'completed' | 'no_show'>;
  reason?: string | null;
}

export const staffService = {
  /**
   * Loads counters assigned to the currently authenticated staff operator via `counters.operator_id`,
   * enriched with parent business metadata and active counter count for ETA estimates.
   */
  async getAssignedCounters(): Promise<ServiceResult<StaffCounterAssignment[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: [], error: 'Please sign in to access the Staff Workspace.', connected: true };
    }

    const { data: counterRows, error: counterError } = await client
      .from('counters')
      .select('*')
      .eq('operator_id', authData.user.id)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: true });

    if (counterError) {
      return {
        data: [],
        error: sanitizeSupabaseError(counterError.message),
        connected: true,
      };
    }

    const counters = ((counterRows ?? []) as Record<string, unknown>[]).map(mapStaffCounterRow);
    if (counters.length === 0) {
      return { data: [], error: null, connected: true };
    }

    const businessIds = Array.from(new Set(counters.map((c) => c.business_id)));

    const [businessesRes, businessCountersRes] = await Promise.all([
      client.from('businesses').select('*').in('id', businessIds),
      client
        .from('counters')
        .select('id, business_id, is_active, status')
        .in('business_id', businessIds),
    ]);

    const businessMap = new Map<string, NonNullable<StaffCounterAssignment['business']>>();
    if (!businessesRes.error && businessesRes.data) {
      for (const row of businessesRes.data as Record<string, unknown>[]) {
        businessMap.set(String(row.id), {
          id: String(row.id),
          name: toStringOrNull(row.name) ?? 'Assigned Business',
          slug: toStringOrNull(row.slug),
          locality: toStringOrNull(row.locality),
          city: toStringOrNull(row.city),
          queue_paused: Boolean(row.queue_paused ?? false),
          no_show_grace_minutes: Math.max(
            1,
            Math.floor(toNumberOrNull(row.no_show_grace_minutes) ?? 5)
          ),
          status: toStringOrNull(row.status),
          priority_enabled:
            typeof row.priority_enabled === 'boolean' ? row.priority_enabled : true,
          priority_ratio: clampPriorityRatio(
            toNumberOrNull(row.priority_ratio) ?? DEFAULT_PRIORITY_RATIO
          ),
          consecutive_priority_served: Math.max(
            0,
            Math.floor(toNumberOrNull(row.consecutive_priority_served) ?? 0)
          ),
        });
      }
    }

    const activeCountByBusiness = new Map<string, number>();
    if (!businessCountersRes.error && businessCountersRes.data) {
      for (const row of businessCountersRes.data as Record<string, unknown>[]) {
        const bId = String(row.business_id);
        const isActive = typeof row.is_active === 'boolean' ? row.is_active : true;
        const status = toStringOrNull(row.status);
        const available =
          isActive &&
          (!status ||
            !['paused', 'closed', 'inactive', 'offline', 'break', 'disabled'].includes(
              status.toLowerCase()
            ));
        if (available) {
          activeCountByBusiness.set(bId, (activeCountByBusiness.get(bId) ?? 0) + 1);
        }
      }
    }

    const assignments: StaffCounterAssignment[] = counters.map((counter) => ({
      counter,
      business: businessMap.get(counter.business_id) ?? null,
      activeCountersCount: activeCountByBusiness.get(counter.business_id) ?? 0,
    }));

    return {
      data: assignments,
      error: null,
      connected: true,
    };
  },

  /**
   * Checks whether a token is eligible to be operated by the staff member's assigned counter.
   * Rejects tokens belonging to another business or explicitly bound to a different counter.
   */
  isTokenEligibleForCounter(token: QueueTokenRecord, counter: BusinessCounterItem): boolean {
    if (token.business_id !== counter.business_id) {
      return false;
    }
    return token.counter_id === null || token.counter_id === counter.id;
  },

  /**
   * Performs a staff token state transition strictly through the existing secure
   * `update_token_status` RPC (never via direct table updates).
   * Enforces local business/counter scope and valid state transitions before invoking the RPC.
   */
  async performTokenAction(
    params: StaffTokenActionParams
  ): Promise<ServiceResult<QueueTokenRecord | null>> {
    const { assignment, token, newStatus, reason } = params;
    const { counter } = assignment;

    if (!counter.is_active) {
      return {
        data: null,
        error: 'Your assigned counter is currently inactive. Ask your business owner to activate it before handling tokens.',
        connected: true,
      };
    }

    if (token.business_id !== counter.business_id) {
      return {
        data: null,
        error: 'Action blocked: this token belongs to a different business.',
        connected: true,
      };
    }

    if (token.counter_id !== null && token.counter_id !== counter.id) {
      return {
        data: null,
        error: 'Action blocked: this token is assigned to another counter.',
        connected: true,
      };
    }

    // Validate allowed state transitions for staff operators
    const allowedFrom: Record<StaffTokenActionParams['newStatus'], readonly QueueTokenStatus[]> = {
      called: ['waiting'],
      recalled: ['called', 'recalled'],
      serving: ['waiting', 'called', 'recalled'],
      completed: ['serving'],
      no_show: ['called', 'recalled'],
    };

    if (!allowedFrom[newStatus].includes(token.status)) {
      return {
        data: null,
        error: `Cannot mark token ${token.display_token} as ${newStatus.replace('_', ' ')} from status ${token.status}.`,
        connected: true,
      };
    }

    // Delegate strictly to the existing secure RPC `update_token_status`
    return queueService.updateTokenStatus({
      tokenId: token.id,
      newStatus,
      reason: reason ?? null,
      counterId: counter.id,
    });
  },

  /**
   * Calls the next fair-scheduled eligible waiting token for the staff operator's counter.
   * Uses the atomic server-side `call_next_token` RPC with graceful pre-migration fallback.
   */
  async callNextEligibleToken(params: {
    assignment: StaffCounterAssignment;
    fallbackToken?: QueueTokenRecord | null;
  }): Promise<ServiceResult<QueueTokenRecord | null>> {
    const { assignment, fallbackToken } = params;
    const { counter } = assignment;

    if (!counter.is_active) {
      return {
        data: null,
        error:
          'Your assigned counter is currently inactive. Ask your business owner to activate it before handling tokens.',
        connected: true,
      };
    }

    if (fallbackToken) {
      if (fallbackToken.business_id !== counter.business_id) {
        return {
          data: null,
          error: 'Action blocked: this token belongs to a different business.',
          connected: true,
        };
      }
      if (fallbackToken.counter_id !== null && fallbackToken.counter_id !== counter.id) {
        return {
          data: null,
          error: 'Action blocked: this token is assigned to another counter.',
          connected: true,
        };
      }
    }

    return queueService.callNextFairToken({
      businessId: counter.business_id,
      counterId: counter.id,
      fallbackTokenId: fallbackToken?.id ?? null,
    });
  },
};
