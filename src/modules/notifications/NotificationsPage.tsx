import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  CheckCheck,
  Clock,
  Headphones,
  HeartHandshake,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Ticket,
  WifiOff,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNotifications } from '../../contexts/NotificationContext';
import type { TranslationKey } from '../../lib/i18n';
import { isSafeInternalActionUrl, sanitizeInternalActionUrl } from '../../lib/push';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { NotificationCategory, NotificationRecord, UserRole } from '../../services';

type FilterId =
  | 'all'
  | 'unread'
  | 'queue_eta'
  | 'priority'
  | 'order'
  | 'owner'
  | 'staff'
  | 'security';

interface FilterOption {
  id: FilterId;
  labelKey: TranslationKey;
  matches: (item: NotificationRecord) => boolean;
}

const ALL_FILTER_OPTIONS: Record<FilterId, FilterOption> = {
  all: {
    id: 'all',
    labelKey: 'notifications.filterAll',
    matches: () => true,
  },
  unread: {
    id: 'unread',
    labelKey: 'notifications.filterUnread',
    matches: (item) => !item.is_read,
  },
  queue_eta: {
    id: 'queue_eta',
    labelKey: 'notifications.filterQueue',
    matches: (item) => item.category === 'queue' || item.category === 'eta',
  },
  priority: {
    id: 'priority',
    labelKey: 'notifications.filterPriority',
    matches: (item) => item.category === 'priority',
  },
  order: {
    id: 'order',
    labelKey: 'notifications.filterOrders',
    matches: (item) => item.category === 'order',
  },
  owner: {
    id: 'owner',
    labelKey: 'notifications.filterOwner',
    matches: (item) => item.category === 'owner' || item.role_scope === 'business_owner',
  },
  staff: {
    id: 'staff',
    labelKey: 'notifications.filterStaff',
    matches: (item) => item.category === 'staff' || item.role_scope === 'staff',
  },
  security: {
    id: 'security',
    labelKey: 'notifications.filterSecurity',
    matches: (item) => item.category === 'security',
  },
};

function getRoleFilterIds(role: UserRole | null): FilterId[] {
  if (role === 'staff') {
    return ['all', 'unread', 'staff', 'security'];
  }
  if (role === 'business_owner') {
    return ['all', 'unread', 'owner', 'queue_eta', 'priority', 'order', 'security'];
  }
  if (role === 'admin') {
    return ['all', 'unread', 'owner', 'staff', 'queue_eta', 'order', 'security'];
  }
  return ['all', 'unread', 'queue_eta', 'priority', 'order', 'security'];
}

function getCategoryBadgeMeta(category: NotificationCategory): {
  labelKey: TranslationKey;
  className: string;
  Icon: typeof Bell;
} {
  switch (category) {
    case 'priority':
      return {
        labelKey: 'notifications.category.priority',
        className: 'bg-[var(--sq-gold-soft)] text-[var(--sq-gold-text)] border-[var(--sq-gold-border)]',
        Icon: HeartHandshake,
      };
    case 'eta':
      return {
        labelKey: 'notifications.category.eta',
        className: 'bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)] border-[var(--sq-warn-border)]',
        Icon: Clock,
      };
    case 'order':
      return {
        labelKey: 'notifications.category.order',
        className:
          'bg-[var(--sq-success-bg)] text-[var(--sq-success-text)] border-[var(--sq-success-border)]',
        Icon: ShoppingBag,
      };
    case 'staff':
      return {
        labelKey: 'notifications.category.staff',
        className:
          'bg-[var(--sq-accent-2-soft)] text-[var(--sq-accent-2)] border-[var(--sq-accent-2-border)]',
        Icon: Headphones,
      };
    case 'owner':
      return {
        labelKey: 'notifications.category.owner',
        className:
          'bg-[var(--sq-sage)] text-[var(--sq-accent)] border-[var(--sq-sage-border)]',
        Icon: Building2,
      };
    case 'security':
      return {
        labelKey: 'notifications.category.security',
        className:
          'bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)] border-[var(--sq-danger-border)]',
        Icon: ShieldAlert,
      };
    case 'promotional':
      return {
        labelKey: 'notifications.category.promotional',
        className:
          'bg-[var(--sq-surface-muted)] text-[var(--sq-text)] border-[var(--sq-border)]',
        Icon: Bell,
      };
    case 'queue':
    default:
      return {
        labelKey: 'notifications.category.queue',
        className:
          'bg-[var(--sq-sage)] text-[var(--sq-accent)] border-[var(--sq-sage-border)]',
        Icon: Ticket,
      };
  }
}

function formatNotificationTimestamp(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function NotificationsPage() {
  const { role } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const {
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
    refresh,
    loadMore,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [activeFilter, setActiveFilter] = useState<FilterId>('all');

  const roleFilterOptions = useMemo(
    () => getRoleFilterIds(role).map((id) => ALL_FILTER_OPTIONS[id]),
    [role]
  );

  const filteredNotifications = useMemo(() => {
    const selected = ALL_FILTER_OPTIONS[activeFilter] ?? ALL_FILTER_OPTIONS.all;
    return notifications.filter(selected.matches);
  }, [notifications, activeFilter]);

  const handleOpenNotification = async (item: NotificationRecord) => {
    if (!item.is_read) {
      await markAsRead(item.id);
    }
    if (isSafeInternalActionUrl(item.action_url)) {
      navigate(sanitizeInternalActionUrl(item.action_url, '/notifications'));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('notifications.title')}
        description={t('notifications.description')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                disabled={isMarkingAll}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCheck className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>
                  {isMarkingAll
                    ? t('notifications.markingAllRead')
                    : t('notifications.markAllRead')}
                </span>
              </button>
            ) : null}

            <Link
              to="/account#notifications"
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Settings className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
              <span>{t('notifications.managePrefs')}</span>
            </Link>

            <button
              type="button"
              onClick={() => void refresh({ silent: true })}
              disabled={isLoading}
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{t('notifications.refresh')}</span>
            </button>
          </div>
        }
      />

      {!isSupabaseConfigured ? (
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Live notifications require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
          action={
            <Link
              to="/health"
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold"
            >
              System Health
            </Link>
          }
        />
      ) : null}

      {tableUnavailable ? (
        <StatusSurface
          tone="warning"
          title={t('notifications.migrationPendingTitle')}
          description={t('notifications.migrationPendingDesc')}
        />
      ) : null}

      {realtimeState === 'error' && !tableUnavailable ? (
        <div
          role="status"
          className="rounded-2xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--sq-warn-text)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('notifications.realtimeDisconnected')}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh({ silent: true })}
            className="sq-btn-secondary min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('notifications.refresh')}
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load notifications"
          description={errorMessage}
        />
      ) : null}

      {/* Role-aware filter strip + unread status */}
      <section className="sq-glass-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[var(--sq-text-strong)]">
              {unreadCount > 0
                ? t('notifications.unreadBadge', { count: unreadCount })
                : t('notifications.allCaughtUp')}
            </span>
            {totalCount > 0 ? (
              <span className="text-[var(--sq-text-subtle)]">· {totalCount} total</span>
            ) : null}
          </div>

          {isSupabaseConfigured && !tableUnavailable && realtimeState === 'connected' ? (
            <span className="font-semibold text-[var(--sq-success-text)]">
              {t('notifications.realtimeSynced')}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Notification filters">
          {roleFilterOptions.map((option) => {
            const isSelected = activeFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveFilter(option.id)}
                className={`inline-flex min-h-[40px] items-center justify-center rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'sq-btn-primary'
                    : 'bg-[var(--sq-surface)] text-[var(--sq-text-muted)] border border-[var(--sq-border)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)]'
                }`}
              >
                {t(option.labelKey)}
              </button>
            );
          })}
        </div>
      </section>

      {/* Notification List */}
      {isLoading ? (
        <div className="space-y-3" role="status" aria-live="polite">
          <div className="sq-glass-card h-24 animate-pulse" />
          <div className="sq-glass-card h-24 animate-pulse" />
          <p className="text-xs text-[var(--sq-text-subtle)]">{t('notifications.loading')}</p>
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="sq-glass-card p-6 sm:p-8 text-center space-y-2">
          <div className="mx-auto h-11 w-11 rounded-2xl bg-[var(--sq-sage)] text-[var(--sq-accent)] flex items-center justify-center">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-base font-bold text-[var(--sq-text-strong)]">
            {activeFilter === 'unread'
              ? t('notifications.emptyUnreadTitle')
              : t('notifications.emptyTitle')}
          </p>
          <p className="text-sm text-[var(--sq-text-muted)] max-w-md mx-auto">
            {activeFilter === 'unread'
              ? t('notifications.emptyUnreadDesc')
              : t('notifications.emptyDesc')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredNotifications.map((item) => {
            const badge = getCategoryBadgeMeta(item.category);
            const BadgeIcon = badge.Icon;
            const hasSafeAction = isSafeInternalActionUrl(item.action_url);

            return (
              <article
                key={item.id}
                className={`sq-glass-card p-4 sm:p-5 transition-all ${
                  item.is_read
                    ? 'opacity-90'
                    : 'border-[var(--sq-gold-border)] ring-1 ring-[var(--sq-gold-border)]'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className={`mt-2 h-2.5 w-2.5 rounded-full shrink-0 ${
                        item.is_read ? 'bg-[var(--sq-border-strong)]' : 'bg-[var(--sq-gold)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badge.className}`}
                        >
                          <BadgeIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{t(badge.labelKey)}</span>
                        </span>

                        <time
                          dateTime={item.created_at}
                          className="text-xs font-mono text-[var(--sq-text-subtle)] tabular-nums"
                        >
                          {formatNotificationTimestamp(item.created_at, language)}
                        </time>
                      </div>

                      <h3
                        className={`text-sm sm:text-base leading-snug ${
                          item.is_read
                            ? 'font-semibold text-[var(--sq-text)]'
                            : 'font-bold text-[var(--sq-text-strong)]'
                        }`}
                      >
                        {item.title}
                      </h3>

                      <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pl-5 sm:pl-0 shrink-0">
                    {!item.is_read ? (
                      <button
                        type="button"
                        onClick={() => void markAsRead(item.id)}
                        className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                        <span>{t('notifications.markRead')}</span>
                      </button>
                    ) : null}

                    {hasSafeAction ? (
                      <button
                        type="button"
                        onClick={() => void handleOpenNotification(item)}
                        className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <span>{t('notifications.openAction')}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}

          {hasMore ? (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={isLoadingMore}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {isLoadingMore
                  ? t('notifications.loadingMore')
                  : t('notifications.loadMore')}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
