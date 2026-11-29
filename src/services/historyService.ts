import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import { mapOrderRow } from './orderService';
import { mapTokenRow } from './queueService';
import type {
  OrderRecord,
  OrderStatus,
  PaginatedResult,
  QueueTokenRecord,
  ServiceResult,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const ORDER_COLUMNS =
  'id, business_id, customer_id, items, total_amount, order_status, payment_method, payment_status, created_at';

export type HistoryDateRange = 'all' | 'today' | '7d' | '30d';
export type BookingHistoryStatusFilter =
  | 'all'
  | 'waiting'
  | 'completed'
  | 'cancelled'
  | 'no_show';
export type OrderHistoryStatusFilter = 'all' | OrderStatus;

export interface CustomerBookingHistoryItem {
  token: QueueTokenRecord;
  businessUnavailable: boolean;
}

export interface CustomerOrderHistoryItem {
  order: OrderRecord;
  businessUnavailable: boolean;
}

export interface HistoryQueryParams<TStatus extends string> {
  page?: number;
  pageSize?: number;
  statusFilter?: TStatus;
  dateRange?: HistoryDateRange;
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function getDateRangeStartIso(dateRange: HistoryDateRange | undefined): string | null {
  if (!dateRange || dateRange === 'all') return null;

  const now = new Date();
  if (dateRange === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return start.toISOString();
  }
  if (dateRange === '7d') {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return start.toISOString();
  }
  if (dateRange === '30d') {
    const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return start.toISOString();
  }
  return null;
}

export const historyService = {
  /**
   * Fetches paginated queue token booking history strictly for the currently authenticated user.
   * Enforces `customer_id = auth.uid()` in query and RLS, and handles deleted/unavailable
   * businesses gracefully without breaking the list.
   */
  async getCustomerBookingHistory(
    params: HistoryQueryParams<BookingHistoryStatusFilter> = {}
  ): Promise<ServiceResult<PaginatedResult<CustomerBookingHistoryItem>>> {
    const client = getSupabaseClient();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 15));

    if (!client) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: NOT_CONNECTED_ERROR,
        connected: false,
      };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: 'Please sign in to view your booking history.',
        connected: true,
      };
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = client
      .from('queue_tokens')
      .select('*', { count: 'exact' })
      .eq('customer_id', authData.user.id);

    if (params.statusFilter && params.statusFilter !== 'all') {
      if (params.statusFilter === 'waiting') {
        query = query.in('status', ['waiting', 'called', 'recalled', 'serving']);
      } else {
        query = query.eq('status', params.statusFilter);
      }
    }

    const startIso = getDateRangeStartIso(params.dateRange);
    if (startIso) {
      query = query.gte('created_at', startIso);
    }

    const { data: rows, error, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: sanitizeSupabaseError(error.message),
        connected: true,
      };
    }

    const tokens = ((rows ?? []) as Record<string, unknown>[]).map(mapTokenRow);
    const totalCount = typeof count === 'number' ? count : tokens.length;

    if (tokens.length === 0) {
      return {
        data: { items: [], page, pageSize, totalCount, hasMore: false },
        error: null,
        connected: true,
      };
    }

    const businessIds = Array.from(new Set(tokens.map((t) => t.business_id)));
    const serviceIds = Array.from(
      new Set(tokens.map((t) => t.service_id).filter((id): id is string => Boolean(id)))
    );
    const counterIds = Array.from(
      new Set(tokens.map((t) => t.counter_id).filter((id): id is string => Boolean(id)))
    );

    const [bizRes, svcRes, ctrRes] = await Promise.all([
      client.from('businesses').select('id, name, slug').in('id', businessIds),
      serviceIds.length > 0
        ? client.from('services').select('id, name').in('id', serviceIds)
        : Promise.resolve({ data: [], error: null }),
      counterIds.length > 0
        ? client.from('counters').select('id, name, counter_number').in('id', counterIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const bizMap = new Map<string, { name: string; slug: string | null }>();
    if (!bizRes.error && bizRes.data) {
      for (const row of bizRes.data as Record<string, unknown>[]) {
        bizMap.set(String(row.id), {
          name: toStringOrNull(row.name) ?? 'SmartQ Business',
          slug: toStringOrNull(row.slug),
        });
      }
    }

    const svcMap = new Map<string, string>();
    if (!svcRes.error && svcRes.data) {
      for (const row of svcRes.data as Record<string, unknown>[]) {
        const name = toStringOrNull(row.name);
        if (name) svcMap.set(String(row.id), name);
      }
    }

    const ctrMap = new Map<string, string>();
    if (!ctrRes.error && ctrRes.data) {
      for (const row of ctrRes.data as Record<string, unknown>[]) {
        const name = toStringOrNull(row.name);
        const num = toStringOrNull(row.counter_number);
        if (name) {
          ctrMap.set(String(row.id), num ? `${name} (#${num})` : name);
        }
      }
    }

    const items: CustomerBookingHistoryItem[] = tokens.map((token) => {
      const biz = bizMap.get(token.business_id);
      const businessUnavailable = !biz;
      return {
        token: {
          ...token,
          business_name: biz?.name ?? null,
          business_slug: biz?.slug ?? null,
          service_name: token.service_id ? svcMap.get(token.service_id) ?? null : null,
          counter_name: token.counter_id ? ctrMap.get(token.counter_id) ?? null : null,
        },
        businessUnavailable,
      };
    });

    const hasMore = from + tokens.length < totalCount;

    return {
      data: {
        items,
        page,
        pageSize,
        totalCount,
        hasMore,
      },
      error: null,
      connected: true,
    };
  },

  /**
   * Fetches paginated order history strictly for the currently authenticated user,
   * aligned with the exact `public.orders` schema (`items` JSONB, `total_amount`,
   * `order_status`, `payment_method`, `payment_status`, `created_at`).
   */
  async getCustomerOrderHistory(
    params: HistoryQueryParams<OrderHistoryStatusFilter> = {}
  ): Promise<ServiceResult<PaginatedResult<CustomerOrderHistoryItem>>> {
    const client = getSupabaseClient();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 15));

    if (!client) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: NOT_CONNECTED_ERROR,
        connected: false,
      };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: 'Please sign in to view your order history.',
        connected: true,
      };
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = client
      .from('orders')
      .select(ORDER_COLUMNS, { count: 'exact' })
      .eq('customer_id', authData.user.id);

    if (params.statusFilter && params.statusFilter !== 'all') {
      query = query.eq('order_status', params.statusFilter);
    }

    const startIso = getDateRangeStartIso(params.dateRange);
    if (startIso) {
      query = query.gte('created_at', startIso);
    }

    const { data: rows, error, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: sanitizeSupabaseError(error.message),
        connected: true,
      };
    }

    const orders = ((rows ?? []) as Record<string, unknown>[]).map(mapOrderRow);
    const totalCount = typeof count === 'number' ? count : orders.length;

    if (orders.length === 0) {
      return {
        data: { items: [], page, pageSize, totalCount, hasMore: false },
        error: null,
        connected: true,
      };
    }

    const businessIds = Array.from(new Set(orders.map((o) => o.business_id)));
    const { data: bizRows, error: bizError } = await client
      .from('businesses')
      .select('*')
      .in('id', businessIds);

    const bizMap = new Map<
      string,
      { name: string; slug: string | null; address: string | null; phone: string | null }
    >();
    if (!bizError && bizRows) {
      for (const row of bizRows as Record<string, unknown>[]) {
        const addressParts = [
          toStringOrNull(row.address),
          toStringOrNull(row.locality),
          toStringOrNull(row.city),
        ].filter(Boolean);
        bizMap.set(String(row.id), {
          name: toStringOrNull(row.name) ?? 'SmartQ Business',
          slug: toStringOrNull(row.slug),
          address: addressParts.length > 0 ? addressParts.join(', ') : null,
          phone: toStringOrNull(row.public_phone ?? row.phone ?? row.contact_phone),
        });
      }
    }

    const items: CustomerOrderHistoryItem[] = orders.map((order) => {
      const biz = bizMap.get(order.business_id);
      const businessUnavailable = !biz;
      return {
        order: {
          ...order,
          business_name: biz?.name ?? null,
          business_slug: biz?.slug ?? null,
          business_address: biz?.address ?? null,
          business_phone: biz?.phone ?? null,
        },
        businessUnavailable,
      };
    });

    const hasMore = from + orders.length < totalCount;

    return {
      data: {
        items,
        page,
        pageSize,
        totalCount,
        hasMore,
      },
      error: null,
      connected: true,
    };
  },
};
