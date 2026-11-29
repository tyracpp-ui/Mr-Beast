import { isSafeInternalActionUrl } from '../lib/push';
import { getSupabaseClient } from '../lib/supabase';
import type {
  EtaAlertKind,
  NotificationCategory,
  NotificationPreferencesRecord,
  NotificationRecord,
  NotificationRoleScope,
  PaginatedResult,
  PushSubscriptionRecord,
  ServiceResult,
} from './types';

export interface NotificationListResult extends PaginatedResult<NotificationRecord> {
  tableUnavailable?: boolean;
}

export interface ListNotificationsParams {
  page?: number;
  pageSize?: number;
  unreadOnly?: boolean;
  categories?: NotificationCategory[];
}

export interface SavePreferencesInput {
  queue_updates: boolean;
  eta_alerts: boolean;
  order_updates: boolean;
  promotional_updates: boolean;
  push_enabled: boolean;
}

export interface SavePushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: Omit<
  NotificationPreferencesRecord,
  'user_id' | 'updated_at'
> = {
  queue_updates: true,
  eta_alerts: true,
  order_updates: true,
  promotional_updates: false,
  push_enabled: false,
};

const VALID_ROLE_SCOPES = new Set<NotificationRoleScope>([
  'customer',
  'business_owner',
  'staff',
  'admin',
  'system',
]);

const VALID_CATEGORIES = new Set<NotificationCategory>([
  'queue',
  'eta',
  'priority',
  'order',
  'staff',
  'owner',
  'security',
  'promotional',
]);

export function isMissingNotificationSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string; details?: string };
  const code = String(err.code || '').toUpperCase();
  if (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST205' ||
    code === 'PGRST202'
  ) {
    return true;
  }
  const msg = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return (
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('relation "public.notifications" does not exist') ||
    msg.includes('relation "public.notification_preferences" does not exist') ||
    msg.includes('relation "public.push_subscriptions" does not exist') ||
    msg.includes('schema cache')
  );
}

export function mapNotificationRow(raw: Record<string, unknown>): NotificationRecord {
  const rawRole = typeof raw.role_scope === 'string' ? raw.role_scope : 'customer';
  const roleScope: NotificationRoleScope = VALID_ROLE_SCOPES.has(rawRole as NotificationRoleScope)
    ? (rawRole as NotificationRoleScope)
    : 'customer';

  const rawCategory = typeof raw.category === 'string' ? raw.category : 'queue';
  const category: NotificationCategory = VALID_CATEGORIES.has(rawCategory as NotificationCategory)
    ? (rawCategory as NotificationCategory)
    : 'queue';

  const rawAction = typeof raw.action_url === 'string' ? raw.action_url : null;
  const safeActionUrl = isSafeInternalActionUrl(rawAction) ? rawAction.trim() : null;

  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    role_scope: roleScope,
    category,
    event_type: typeof raw.event_type === 'string' ? raw.event_type : 'notification',
    title: typeof raw.title === 'string' ? raw.title : 'SmartQ Notification',
    body: typeof raw.body === 'string' ? raw.body : '',
    action_url: safeActionUrl,
    business_id: typeof raw.business_id === 'string' ? raw.business_id : null,
    entity_type: typeof raw.entity_type === 'string' ? raw.entity_type : null,
    entity_id: typeof raw.entity_id === 'string' ? raw.entity_id : null,
    metadata:
      raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata)
        ? (raw.metadata as Record<string, unknown>)
        : {},
    dedupe_key: typeof raw.dedupe_key === 'string' ? raw.dedupe_key : null,
    is_read: Boolean(raw.is_read),
    read_at: typeof raw.read_at === 'string' ? raw.read_at : null,
    push_dispatched_at:
      typeof raw.push_dispatched_at === 'string' ? raw.push_dispatched_at : null,
    created_at:
      typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

function mapPreferencesRow(
  raw: Record<string, unknown>,
  userId: string
): NotificationPreferencesRecord {
  return {
    user_id: typeof raw.user_id === 'string' ? raw.user_id : userId,
    queue_updates:
      typeof raw.queue_updates === 'boolean'
        ? raw.queue_updates
        : DEFAULT_NOTIFICATION_PREFERENCES.queue_updates,
    eta_alerts:
      typeof raw.eta_alerts === 'boolean'
        ? raw.eta_alerts
        : DEFAULT_NOTIFICATION_PREFERENCES.eta_alerts,
    order_updates:
      typeof raw.order_updates === 'boolean'
        ? raw.order_updates
        : DEFAULT_NOTIFICATION_PREFERENCES.order_updates,
    promotional_updates:
      typeof raw.promotional_updates === 'boolean'
        ? raw.promotional_updates
        : DEFAULT_NOTIFICATION_PREFERENCES.promotional_updates,
    push_enabled:
      typeof raw.push_enabled === 'boolean'
        ? raw.push_enabled
        : DEFAULT_NOTIFICATION_PREFERENCES.push_enabled,
    updated_at:
      typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

function mapPushSubscriptionRow(raw: Record<string, unknown>): PushSubscriptionRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    endpoint: String(raw.endpoint ?? ''),
    p256dh: String(raw.p256dh ?? ''),
    auth: String(raw.auth ?? ''),
    user_agent: typeof raw.user_agent === 'string' ? raw.user_agent : null,
    is_active: Boolean(raw.is_active),
    failure_count: typeof raw.failure_count === 'number' ? raw.failure_count : 0,
    last_error: typeof raw.last_error === 'string' ? raw.last_error : null,
    last_used_at: typeof raw.last_used_at === 'string' ? raw.last_used_at : null,
    created_at:
      typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at:
      typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export const notificationService = {
  async listNotifications(
    params: ListNotificationsParams = {}
  ): Promise<ServiceResult<NotificationListResult>> {
    const client = getSupabaseClient();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 20));

    if (!client) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: null,
        connected: false,
      };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: authError?.message ?? 'Sign in required to load notifications.',
        connected: true,
      };
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = client
      .from('notifications')
      .select(
        'id, user_id, role_scope, category, event_type, title, body, action_url, business_id, entity_type, entity_id, metadata, dedupe_key, is_read, read_at, push_dispatched_at, created_at',
        { count: 'exact' }
      )
      .eq('user_id', authData.user.id)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params.unreadOnly) {
      query = query.eq('is_read', false);
    }

    if (params.categories && params.categories.length > 0) {
      query = query.in('category', params.categories);
    }

    const { data, error, count } = await query;

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return {
          data: {
            items: [],
            page,
            pageSize,
            totalCount: 0,
            hasMore: false,
            tableUnavailable: true,
          },
          error: null,
          connected: true,
        };
      }
      return {
        data: null,
        error: error.message,
        connected: true,
      };
    }

    const items = (data ?? []).map((row) =>
      mapNotificationRow(row as Record<string, unknown>)
    );
    const totalCount = typeof count === 'number' ? count : items.length;

    return {
      data: {
        items,
        page,
        pageSize,
        totalCount,
        hasMore: from + items.length < totalCount,
        tableUnavailable: false,
      },
      error: null,
      connected: true,
    };
  },

  async getUnreadCount(): Promise<ServiceResult<{ count: number; tableUnavailable?: boolean }>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: { count: 0 }, error: null, connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: { count: 0 }, error: null, connected: true };
    }

    const { count, error } = await client
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', authData.user.id)
      .eq('is_read', false);

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return {
          data: { count: 0, tableUnavailable: true },
          error: null,
          connected: true,
        };
      }
      return { data: null, error: error.message, connected: true };
    }

    return {
      data: { count: typeof count === 'number' ? count : 0, tableUnavailable: false },
      error: null,
      connected: true,
    };
  },

  async markAsRead(notificationId: string): Promise<ServiceResult<boolean>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: false, error: 'Supabase not connected.', connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: false, error: 'Sign in required.', connected: true };
    }

    const rpcResult = await client.rpc('mark_notification_read', {
      p_notification_id: notificationId,
    });

    if (!rpcResult.error) {
      return { data: Boolean(rpcResult.data ?? true), error: null, connected: true };
    }

    // Fallback to scoped direct UPDATE if RPC is not deployed yet
    const { error } = await client
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('user_id', authData.user.id);

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return { data: false, error: null, connected: true };
      }
      return { data: false, error: error.message, connected: true };
    }

    return { data: true, error: null, connected: true };
  },

  async markAllAsRead(): Promise<ServiceResult<number>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: 0, error: 'Supabase not connected.', connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: 0, error: 'Sign in required.', connected: true };
    }

    const rpcResult = await client.rpc('mark_all_notifications_read');
    if (!rpcResult.error) {
      return {
        data: typeof rpcResult.data === 'number' ? rpcResult.data : 0,
        error: null,
        connected: true,
      };
    }

    const { error } = await client
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', authData.user.id)
      .eq('is_read', false);

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return { data: 0, error: null, connected: true };
      }
      return { data: 0, error: error.message, connected: true };
    }

    return { data: 1, error: null, connected: true };
  },

  async getPreferences(): Promise<
    ServiceResult<{ preferences: NotificationPreferencesRecord; tableUnavailable?: boolean }>
  > {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: null, connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: null, error: 'Sign in required.', connected: true };
    }

    const userId = authData.user.id;
    const defaultRecord: NotificationPreferencesRecord = {
      user_id: userId,
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await client
      .from('notification_preferences')
      .select(
        'user_id, queue_updates, eta_alerts, order_updates, promotional_updates, push_enabled, updated_at'
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return {
          data: { preferences: defaultRecord, tableUnavailable: true },
          error: null,
          connected: true,
        };
      }
      return { data: null, error: error.message, connected: true };
    }

    return {
      data: {
        preferences: data
          ? mapPreferencesRow(data as Record<string, unknown>, userId)
          : defaultRecord,
        tableUnavailable: false,
      },
      error: null,
      connected: true,
    };
  },

  async savePreferences(
    input: SavePreferencesInput
  ): Promise<
    ServiceResult<{ preferences: NotificationPreferencesRecord; tableUnavailable?: boolean }>
  > {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase not connected.', connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: null, error: 'Sign in required.', connected: true };
    }

    const userId = authData.user.id;
    const payload = {
      user_id: userId,
      queue_updates: Boolean(input.queue_updates),
      eta_alerts: Boolean(input.eta_alerts),
      order_updates: Boolean(input.order_updates),
      promotional_updates: Boolean(input.promotional_updates),
      push_enabled: Boolean(input.push_enabled),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await client
      .from('notification_preferences')
      .upsert(payload, { onConflict: 'user_id' })
      .select(
        'user_id, queue_updates, eta_alerts, order_updates, promotional_updates, push_enabled, updated_at'
      )
      .single();

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return {
          data: { preferences: payload, tableUnavailable: true },
          error:
            'Phase 16 notification tables have not been applied in Supabase yet. Run the Phase 16 SQL migration to persist preferences.',
          connected: true,
        };
      }
      return { data: null, error: error.message, connected: true };
    }

    return {
      data: {
        preferences: mapPreferencesRow(data as Record<string, unknown>, userId),
        tableUnavailable: false,
      },
      error: null,
      connected: true,
    };
  },

  async listPushSubscriptions(): Promise<
    ServiceResult<{ subscriptions: PushSubscriptionRecord[]; tableUnavailable?: boolean }>
  > {
    const client = getSupabaseClient();
    if (!client) {
      return { data: { subscriptions: [] }, error: null, connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: { subscriptions: [] }, error: null, connected: true };
    }

    const { data, error } = await client
      .from('push_subscriptions')
      .select(
        'id, user_id, endpoint, p256dh, auth, user_agent, is_active, failure_count, last_error, last_used_at, created_at, updated_at'
      )
      .eq('user_id', authData.user.id)
      .eq('is_active', true)
      .order('updated_at', { ascending: false });

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return {
          data: { subscriptions: [], tableUnavailable: true },
          error: null,
          connected: true,
        };
      }
      return { data: null, error: error.message, connected: true };
    }

    return {
      data: {
        subscriptions: (data ?? []).map((row) =>
          mapPushSubscriptionRow(row as Record<string, unknown>)
        ),
        tableUnavailable: false,
      },
      error: null,
      connected: true,
    };
  },

  async savePushSubscription(
    input: SavePushSubscriptionInput
  ): Promise<ServiceResult<PushSubscriptionRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase not connected.', connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: null, error: 'Sign in required.', connected: true };
    }

    if (!input.endpoint.startsWith('https://')) {
      return { data: null, error: 'Push subscription endpoint must use HTTPS.', connected: true };
    }

    const nowIso = new Date().toISOString();
    const { data, error } = await client
      .from('push_subscriptions')
      .upsert(
        {
          user_id: authData.user.id,
          endpoint: input.endpoint.trim(),
          p256dh: input.p256dh.trim(),
          auth: input.auth.trim(),
          user_agent: input.userAgent?.slice(0, 240) ?? null,
          is_active: true,
          failure_count: 0,
          last_error: null,
          updated_at: nowIso,
        },
        { onConflict: 'user_id,endpoint' }
      )
      .select(
        'id, user_id, endpoint, p256dh, auth, user_agent, is_active, failure_count, last_error, last_used_at, created_at, updated_at'
      )
      .single();

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return {
          data: null,
          error:
            'Phase 16 push_subscriptions table is not applied in Supabase yet. Apply the Phase 16 migration first.',
          connected: true,
        };
      }
      return { data: null, error: error.message, connected: true };
    }

    return {
      data: mapPushSubscriptionRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  async deactivatePushSubscription(endpoint?: string | null): Promise<ServiceResult<boolean>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: false, error: 'Supabase not connected.', connected: false };
    }

    const { data: authData } = await client.auth.getUser();
    if (!authData.user) {
      return { data: false, error: 'Sign in required.', connected: true };
    }

    let query = client
      .from('push_subscriptions')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('user_id', authData.user.id);

    if (endpoint && endpoint.trim()) {
      query = query.eq('endpoint', endpoint.trim());
    }

    const { error } = await query;
    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return { data: true, error: null, connected: true };
      }
      return { data: false, error: error.message, connected: true };
    }

    return { data: true, error: null, connected: true };
  },

  async reportCustomerEtaAlert(params: {
    tokenId: string;
    alertKind: EtaAlertKind;
    customersAhead: number;
    etaMinutes: number | null;
  }): Promise<ServiceResult<string | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: null, connected: false };
    }

    const { data, error } = await client.rpc('report_customer_eta_alert', {
      p_token_id: params.tokenId,
      p_alert_kind: params.alertKind,
      p_customers_ahead: Math.max(0, Math.floor(params.customersAhead)),
      p_eta_minutes:
        params.etaMinutes === null ? null : Math.max(0, Math.round(params.etaMinutes)),
    });

    if (error) {
      if (isMissingNotificationSchemaError(error)) {
        return { data: null, error: null, connected: true };
      }
      return { data: null, error: error.message, connected: true };
    }

    return {
      data: typeof data === 'string' ? data : null,
      error: null,
      connected: true,
    };
  },
};
