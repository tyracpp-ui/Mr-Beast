import {
  getSupabaseClient,
  getSupabaseConfigStatus,
  getSupabaseInitError,
  sanitizeSupabaseError,
} from '../lib/supabase';
import type { HealthCheckResult, ServiceResult } from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const HEALTH_CHECK_TIMEOUT_MS = 8000;
const REALTIME_PROBE_TIMEOUT_MS = 4000;

export interface SelectOptions {
  columns?: string;
  limit?: number;
  orderBy?: {
    column: string;
    ascending?: boolean;
  };
  filters?: Record<string, string | number | boolean>;
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
    }, ms);
    Promise.resolve(promise)
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

export const databaseService = {
  async selectRows<T>(table: string, options: SelectOptions = {}): Promise<ServiceResult<T[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    let query = client.from(table).select(options.columns ?? '*');

    if (options.filters) {
      for (const [column, value] of Object.entries(options.filters)) {
        query = query.eq(column, value);
      }
    }

    if (options.orderBy) {
      query = query.order(options.orderBy.column, {
        ascending: options.orderBy.ascending ?? true,
      });
    }

    if (typeof options.limit === 'number') {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;
    return {
      data: (data as T[] | null) ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async insertRow<T>(table: string, payload: Record<string, unknown>): Promise<ServiceResult<T>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client.from(table).insert(payload).select().single();
    return {
      data: (data as T | null) ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async updateRow<T>(
    table: string,
    id: string,
    payload: Record<string, unknown>
  ): Promise<ServiceResult<T>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from(table)
      .update(payload)
      .eq('id', id)
      .select()
      .single();

    return {
      data: (data as T | null) ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async deleteRow(table: string, id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client.from(table).delete().eq('id', id);
    return {
      data: null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  /**
   * Performs independent live Supabase connectivity checks for Database, Auth,
   * Storage, and Realtime without fabricating readiness states.
   */
  async checkBackendHealth(): Promise<HealthCheckResult> {
    const checkedAt = new Date().toISOString();
    const config = getSupabaseConfigStatus();
    const supabase = getSupabaseClient();
    const initError = getSupabaseInitError();

    if (!config.hasUrl || !config.hasKey) {
      return {
        connected: false,
        configured: false,
        clientInitialized: false,
        checkedAt,
        statusLabel: 'Supabase not connected yet',
        detail:
          'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) to connect to your Supabase project.',
        errorMessage: null,
        httpStatus: null,
        capabilities: {
          auth: 'unconfigured',
          database: 'unconfigured',
          storage: 'unconfigured',
          realtime: 'unconfigured',
        },
      };
    }

    if (!config.urlValid || config.keyRejectedReason || initError || !supabase) {
      const errorMessage = sanitizeSupabaseError(
        config.keyRejectedReason ||
          initError ||
          (!config.urlValid
            ? 'VITE_SUPABASE_URL is not a valid HTTP/HTTPS URL.'
            : 'Supabase client failed to initialize.')
      );

      return {
        connected: false,
        configured: true,
        clientInitialized: false,
        checkedAt,
        statusLabel: 'Supabase Connection Failed',
        detail: errorMessage,
        errorMessage,
        httpStatus: null,
        capabilities: {
          auth: 'error',
          database: 'error',
          storage: 'error',
          realtime: 'error',
        },
      };
    }

    // 1. Database probe
    const dbProbe = async (): Promise<{
      ok: boolean;
      status: number | null;
      count: number | null;
      error: string | null;
    }> => {
      try {
        const res = await withTimeout(
          supabase.from('businesses').select('id', { count: 'exact', head: true }),
          HEALTH_CHECK_TIMEOUT_MS,
          'Database check'
        );
        return {
          ok: !res.error,
          status: typeof res.status === 'number' ? res.status : null,
          count: typeof res.count === 'number' ? res.count : null,
          error: res.error ? sanitizeSupabaseError(res.error.message) : null,
        };
      } catch (err) {
        return {
          ok: false,
          status: null,
          count: null,
          error: sanitizeSupabaseError(
            err instanceof Error ? err.message : 'Network error reaching Supabase database'
          ),
        };
      }
    };

    // 2. Auth probe
    const authProbe = async (): Promise<'ready' | 'error'> => {
      try {
        const res = await withTimeout(
          supabase.auth.getSession(),
          HEALTH_CHECK_TIMEOUT_MS,
          'Auth check'
        );
        return res.error ? 'error' : 'ready';
      } catch {
        return 'error';
      }
    };

    // 3. Storage probe (anon listBuckets may return [] or RLS 401/403 while still reachable)
    const storageProbe = async (): Promise<'ready' | 'error'> => {
      try {
        const res = await withTimeout(
          supabase.storage.listBuckets(),
          HEALTH_CHECK_TIMEOUT_MS,
          'Storage check'
        );
        if (!res.error) return 'ready';
        const msg = (res.error.message || '').toLowerCase();
        if (
          msg.includes('permission') ||
          msg.includes('unauthorized') ||
          msg.includes('not allowed') ||
          msg.includes('rls')
        ) {
          return 'ready';
        }
        return 'error';
      } catch {
        return 'error';
      }
    };

    // 4. Realtime probe (brief ephemeral channel handshake)
    const realtimeProbe = (): Promise<'ready' | 'error'> =>
      new Promise<'ready' | 'error'>((resolve) => {
        let settled = false;
        const channelName = `smartq-health-${Date.now()}`;
        const channel = supabase.channel(channelName);

        const finish = (result: 'ready' | 'error') => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          void supabase.removeChannel(channel);
          resolve(result);
        };

        const timer = window.setTimeout(() => finish('error'), REALTIME_PROBE_TIMEOUT_MS);

        try {
          channel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              finish('ready');
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              finish('error');
            }
          });
        } catch {
          finish('error');
        }
      });

    const [dbResult, authState, storageState, realtimeState] = await Promise.all([
      dbProbe(),
      authProbe(),
      storageProbe(),
      realtimeProbe(),
    ]);

    if (dbResult.ok) {
      const recordNote =
        typeof dbResult.count === 'number'
          ? ` (${dbResult.count} ${dbResult.count === 1 ? 'business record' : 'business records'} accessible)`
          : '';
      const sourceNote =
        config.configSource === 'runtime_server'
          ? ' via runtime server config'
          : ' via Vite environment config';

      return {
        connected: true,
        configured: true,
        clientInitialized: true,
        checkedAt,
        statusLabel: 'Supabase Connected',
        detail: `Supabase client connected${sourceNote} and verified live query on public.businesses${recordNote}.`,
        errorMessage: null,
        httpStatus: dbResult.status ?? 200,
        capabilities: {
          auth: authState,
          database: 'ready',
          storage: storageState,
          realtime: realtimeState,
        },
      };
    }

    const errorMessage = dbResult.error || 'Unable to verify Supabase database query.';
    return {
      connected: false,
      configured: true,
      clientInitialized: true,
      checkedAt,
      statusLabel: 'Supabase Connection Failed',
      detail: errorMessage,
      errorMessage,
      httpStatus: dbResult.status,
      capabilities: {
        auth: authState,
        database: 'error',
        storage: storageState,
        realtime: realtimeState,
      },
    };
  },
};
