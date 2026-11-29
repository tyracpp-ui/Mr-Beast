import {
  getSupabaseClient,
  getSupabaseConfigStatus,
  getSupabaseInitError,
  sanitizeSupabaseError,
} from '../lib/supabase';
import type { HealthCheckResult, ServiceResult } from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const HEALTH_CHECK_TIMEOUT_MS = 8000;

export interface SelectOptions {
  columns?: string;
  limit?: number;
  orderBy?: {
    column: string;
    ascending?: boolean;
  };
  filters?: Record<string, string | number | boolean>;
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
   * Performs a live Supabase connectivity check using the initialized Supabase client
   * against public.businesses (compatible with both anon JWT and sb_publishable_ keys).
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

    let timeoutId: number | undefined;
    try {
      const queryPromise = supabase
        .from('businesses')
        .select('id', { count: 'exact', head: true });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          reject(new Error(`Connection timed out after ${HEALTH_CHECK_TIMEOUT_MS / 1000}s`));
        }, HEALTH_CHECK_TIMEOUT_MS);
      });

      const { error, status, count } = await Promise.race([queryPromise, timeoutPromise]);

      if (!error) {
        const recordNote =
          typeof count === 'number'
            ? ` (${count} ${count === 1 ? 'business record' : 'business records'} accessible)`
            : '';

        return {
          connected: true,
          configured: true,
          clientInitialized: true,
          checkedAt,
          statusLabel: 'Supabase Connected',
          detail: `Supabase client connected and verified live database query on public.businesses${recordNote}.`,
          errorMessage: null,
          httpStatus: typeof status === 'number' ? status : 200,
          capabilities: {
            auth: 'ready',
            database: 'ready',
            storage: 'ready',
            realtime: 'ready',
          },
        };
      }

      const errorMessage = sanitizeSupabaseError(
        error.message || 'Unable to verify Supabase database query.'
      );

      return {
        connected: false,
        configured: true,
        clientInitialized: true,
        checkedAt,
        statusLabel: 'Supabase Connection Failed',
        detail: errorMessage,
        errorMessage,
        httpStatus: typeof status === 'number' ? status : null,
        capabilities: {
          auth: 'error',
          database: 'error',
          storage: 'error',
          realtime: 'error',
        },
      };
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Network error reaching Supabase';
      const errorMessage = sanitizeSupabaseError(rawMessage);

      return {
        connected: false,
        configured: true,
        clientInitialized: true,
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
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    }
  },
};
