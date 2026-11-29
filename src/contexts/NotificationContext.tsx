import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  dispatchOwnNotificationPush,
  fetchPushServerConfig,
  mergeUniqueNotifications,
} from '../lib/push';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  mapNotificationRow,
  notificationService,
  realtimeService,
  type NotificationPreferencesRecord,
  type NotificationRecord,
  type PushServerConfig,
  type SavePreferencesInput,
} from '../services';
import { useAuth } from './AuthContext';

export type NotificationRealtimeState = 'idle' | 'connecting' | 'connected' | 'error';

interface NotificationContextValue {
  notifications: NotificationRecord[];
  unreadCount: number;
  totalCount: number;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  isMarkingAll: boolean;
  errorMessage: string | null;
  tableUnavailable: boolean;
  realtimeState: NotificationRealtimeState;
  preferences: NotificationPreferencesRecord | null;
  isLoadingPreferences: boolean;
  isSavingPreferences: boolean;
  pushServerConfig: PushServerConfig | null;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  loadMore: () => Promise<void>;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  updatePreferences: (
    next: SavePreferencesInput
  ) => Promise<{ ok: boolean; error: string | null }>;
  refreshPushConfig: () => Promise<PushServerConfig>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const PAGE_SIZE = 20;

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, session, isAuthenticated } = useAuth();

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tableUnavailable, setTableUnavailable] = useState(false);
  const [realtimeState, setRealtimeState] = useState<NotificationRealtimeState>('idle');

  const [preferences, setPreferences] = useState<NotificationPreferencesRecord | null>(null);
  const [isLoadingPreferences, setIsLoadingPreferences] = useState(false);
  const [isSavingPreferences, setIsSavingPreferences] = useState(false);
  const [pushServerConfig, setPushServerConfig] = useState<PushServerConfig | null>(null);

  const preferencesRef = useRef<NotificationPreferencesRecord | null>(null);
  const pushConfigRef = useRef<PushServerConfig | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const dispatchedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    pushConfigRef.current = pushServerConfig;
  }, [pushServerConfig]);

  useEffect(() => {
    sessionTokenRef.current = session?.access_token ?? null;
  }, [session?.access_token]);

  const refreshPushConfig = useCallback(async (): Promise<PushServerConfig> => {
    const cfg = await fetchPushServerConfig();
    setPushServerConfig(cfg);
    return cfg;
  }, []);

  const fetchInitialData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!isAuthenticated || !user?.id || !isSupabaseConfigured) {
        setNotifications([]);
        setUnreadCount(0);
        setTotalCount(0);
        setPage(1);
        setHasMore(false);
        setErrorMessage(null);
        setTableUnavailable(false);
        setPreferences(null);
        setIsLoading(false);
        return;
      }

      if (!options?.silent) {
        setIsLoading(true);
      }
      setIsLoadingPreferences(true);

      const [listResult, unreadResult, prefsResult] = await Promise.all([
        notificationService.listNotifications({ page: 1, pageSize: PAGE_SIZE }),
        notificationService.getUnreadCount(),
        notificationService.getPreferences(),
      ]);

      if (listResult.error) {
        setErrorMessage(listResult.error);
      } else {
        setErrorMessage(null);
      }

      const schemaMissing = Boolean(
        listResult.data?.tableUnavailable ||
          unreadResult.data?.tableUnavailable ||
          prefsResult.data?.tableUnavailable
      );
      setTableUnavailable(schemaMissing);

      if (listResult.data) {
        setNotifications(mergeUniqueNotifications([], listResult.data.items));
        setPage(1);
        setTotalCount(listResult.data.totalCount);
        setHasMore(listResult.data.hasMore);
      }

      if (unreadResult.data) {
        setUnreadCount(unreadResult.data.count);
      }

      if (prefsResult.data?.preferences) {
        setPreferences(prefsResult.data.preferences);
      } else {
        setPreferences({
          user_id: user.id,
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          updated_at: new Date().toISOString(),
        });
      }

      setIsLoading(false);
      setIsLoadingPreferences(false);
    },
    [isAuthenticated, user?.id]
  );

  useEffect(() => {
    void fetchInitialData();
  }, [fetchInitialData]);

  useEffect(() => {
    if (!isAuthenticated) {
      setPushServerConfig(null);
      return;
    }
    void refreshPushConfig();
  }, [isAuthenticated, refreshPushConfig]);

  // Listen for Service Worker pushsubscriptionchange messages to re-persist rotated keys
  useEffect(() => {
    if (!isAuthenticated || !user?.id || typeof navigator === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data as
        | {
            type?: string;
            subscription?: {
              endpoint?: string;
              keys?: { p256dh?: string; auth?: string };
            };
          }
        | undefined;
      if (payload?.type !== 'SMARTQ_PUSH_SUBSCRIPTION_CHANGED') return;
      const endpoint = payload.subscription?.endpoint;
      const p256dh = payload.subscription?.keys?.p256dh;
      const auth = payload.subscription?.keys?.auth;
      if (endpoint && p256dh && auth) {
        void notificationService.savePushSubscription({
          endpoint,
          p256dh,
          auth,
          userAgent: navigator.userAgent,
        });
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [isAuthenticated, user?.id]);

  // Single user-scoped Realtime subscription on public.notifications
  useEffect(() => {
    if (!isAuthenticated || !user?.id || !isSupabaseConfigured || tableUnavailable) {
      setRealtimeState('idle');
      return;
    }

    setRealtimeState('connecting');

    const sub = realtimeService.subscribeToTableChanges({
      channelName: `user-notifications-${user.id}`,
      table: 'notifications',
      event: '*',
      filter: `user_id=eq.${user.id}`,
      onChange: (payload) => {
        if (payload.eventType === 'DELETE') {
          const deletedId =
            typeof (payload.old as Record<string, unknown> | null)?.id === 'string'
              ? String((payload.old as Record<string, unknown>).id)
              : null;
          if (!deletedId) return;
          setNotifications((prev) => {
            const target = prev.find((n) => n.id === deletedId);
            if (target && !target.is_read) {
              setUnreadCount((count) => Math.max(0, count - 1));
            }
            return prev.filter((n) => n.id !== deletedId);
          });
          setTotalCount((count) => Math.max(0, count - 1));
          return;
        }

        const rawRow = payload.new as Record<string, unknown> | null;
        if (!rawRow || typeof rawRow.id !== 'string') return;
        const mapped = mapNotificationRow(rawRow);
        if (mapped.user_id !== user.id) return;

        if (payload.eventType === 'INSERT') {
          setNotifications((prev) => {
            const alreadyPresent = prev.some(
              (n) =>
                n.id === mapped.id ||
                (Boolean(mapped.dedupe_key) && n.dedupe_key === mapped.dedupe_key)
            );
            if (!alreadyPresent && !mapped.is_read) {
              setUnreadCount((count) => count + 1);
              setTotalCount((count) => count + 1);
            }
            return mergeUniqueNotifications(prev, [mapped]);
          });

          // If browser push is enabled and server VAPID is configured, trigger server dispatch
          // for notifications not yet dispatched by a Supabase Database Webhook.
          if (
            !mapped.push_dispatched_at &&
            !dispatchedIdsRef.current.has(mapped.id) &&
            preferencesRef.current?.push_enabled &&
            pushConfigRef.current?.configured &&
            sessionTokenRef.current
          ) {
            dispatchedIdsRef.current.add(mapped.id);
            void dispatchOwnNotificationPush(sessionTokenRef.current, mapped.id);
          }
          return;
        }

        if (payload.eventType === 'UPDATE') {
          setNotifications((prev) => {
            const existing = prev.find((n) => n.id === mapped.id);
            if (existing && !existing.is_read && mapped.is_read) {
              setUnreadCount((count) => Math.max(0, count - 1));
            } else if (existing && existing.is_read && !mapped.is_read) {
              setUnreadCount((count) => count + 1);
            }
            return mergeUniqueNotifications(prev, [mapped]);
          });
        }
      },
      onStatusChange: (status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeState('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeState('error');
        } else if (status === 'CLOSED') {
          setRealtimeState('idle');
        }
      },
    });

    return () => {
      void realtimeService.unsubscribeChannel(sub.channel);
    };
  }, [isAuthenticated, user?.id, tableUnavailable]);

  const loadMore = useCallback(async () => {
    if (!isAuthenticated || !user?.id || !hasMore || isLoadingMore || tableUnavailable) return;

    setIsLoadingMore(true);
    const nextPage = page + 1;
    const result = await notificationService.listNotifications({
      page: nextPage,
      pageSize: PAGE_SIZE,
    });

    if (result.error) {
      setErrorMessage(result.error);
    } else if (result.data) {
      setNotifications((prev) => mergeUniqueNotifications(prev, result.data!.items));
      setPage(nextPage);
      setTotalCount(result.data.totalCount);
      setHasMore(result.data.hasMore);
    }

    setIsLoadingMore(false);
  }, [isAuthenticated, user?.id, hasMore, isLoadingMore, tableUnavailable, page]);

  const markAsRead = useCallback(async (notificationId: string) => {
    let wasUnread = false;
    setNotifications((prev) =>
      prev.map((item) => {
        if (item.id === notificationId) {
          if (!item.is_read) wasUnread = true;
          return {
            ...item,
            is_read: true,
            read_at: item.read_at ?? new Date().toISOString(),
          };
        }
        return item;
      })
    );
    if (wasUnread) {
      setUnreadCount((count) => Math.max(0, count - 1));
    }

    const result = await notificationService.markAsRead(notificationId);
    if (result.error) {
      setErrorMessage(result.error);
      await fetchInitialData({ silent: true });
    }
  }, [fetchInitialData]);

  const markAllAsRead = useCallback(async () => {
    if (unreadCount === 0 && notifications.every((n) => n.is_read)) return;

    setIsMarkingAll(true);
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((item) =>
        item.is_read ? item : { ...item, is_read: true, read_at: item.read_at ?? nowIso }
      )
    );
    setUnreadCount(0);

    const result = await notificationService.markAllAsRead();
    if (result.error) {
      setErrorMessage(result.error);
      await fetchInitialData({ silent: true });
    }
    setIsMarkingAll(false);
  }, [unreadCount, notifications, fetchInitialData]);

  const updatePreferences = useCallback(
    async (next: SavePreferencesInput): Promise<{ ok: boolean; error: string | null }> => {
      setIsSavingPreferences(true);
      const result = await notificationService.savePreferences(next);
      setIsSavingPreferences(false);

      if (result.data?.preferences) {
        setPreferences(result.data.preferences);
      }
      if (result.data?.tableUnavailable) {
        setTableUnavailable(true);
      }

      if (result.error) {
        return { ok: false, error: result.error };
      }

      return { ok: true, error: null };
    },
    []
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      totalCount,
      hasMore,
      isLoading,
      isLoadingMore,
      isMarkingAll,
      errorMessage,
      tableUnavailable,
      realtimeState,
      preferences,
      isLoadingPreferences,
      isSavingPreferences,
      pushServerConfig,
      refresh: fetchInitialData,
      loadMore,
      markAsRead,
      markAllAsRead,
      updatePreferences,
      refreshPushConfig,
    }),
    [
      notifications,
      unreadCount,
      totalCount,
      hasMore,
      isLoading,
      isLoadingMore,
      isMarkingAll,
      errorMessage,
      tableUnavailable,
      realtimeState,
      preferences,
      isLoadingPreferences,
      isSavingPreferences,
      pushServerConfig,
      fetchInitialData,
      loadMore,
      markAsRead,
      markAllAsRead,
      updatePreferences,
      refreshPushConfig,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
