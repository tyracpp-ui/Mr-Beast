import { Bell, CheckCheck, ChevronRight, Settings } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotifications } from '../contexts/NotificationContext';
import { sanitizeInternalActionUrl } from '../lib/push';
import type { NotificationRecord } from '../services';

interface NotificationBellProps {
  variant?: 'desktop' | 'mobile';
}

function formatCompactTimestamp(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return language === 'hi' ? 'अभी' : 'Just now';
  if (diffMins < 60) return language === 'hi' ? `${diffMins} मि` : `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return language === 'hi' ? `${diffHours} घं` : `${diffHours}h ago`;
  return date.toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'short',
    day: 'numeric',
  });
}

export function NotificationBell({ variant = 'desktop' }: NotificationBellProps) {
  const { isAuthenticated } = useAuth();
  const { language, t } = useLanguage();
  const {
    notifications,
    unreadCount,
    isMarkingAll,
    markAsRead,
    markAllAsRead,
  } = useNotifications();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!isAuthenticated) return null;

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);
  const ariaLabel = t('notifications.bellAria', { count: unreadCount });

  if (variant === 'mobile') {
    return (
      <Link
        to="/notifications"
        aria-label={ariaLabel}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--sq-nav-text)] hover:bg-white/12 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] shrink-0"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--sq-gold)] text-[10px] font-extrabold text-[#102e2a] inline-flex items-center justify-center shadow-xs"
          >
            {badgeText}
          </span>
        ) : null}
      </Link>
    );
  }

  const previewItems = notifications.slice(0, 5);

  const handleItemClick = async (item: NotificationRecord) => {
    setOpen(false);
    if (!item.is_read) {
      await markAsRead(item.id);
    }
    if (item.action_url) {
      navigate(sanitizeInternalActionUrl(item.action_url, '/notifications'));
    } else {
      navigate('/notifications');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/18 bg-white/10 text-[var(--sq-nav-text)] hover:bg-white/18 transition-colors shrink-0 cursor-pointer"
      >
        <Bell className="h-4.5 w-4.5" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[var(--sq-gold)] text-[10px] font-extrabold text-[#102e2a] inline-flex items-center justify-center shadow-xs ring-2 ring-[var(--sq-nav-bg)]"
          >
            {badgeText}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={t('notifications.dropdownTitle')}
          className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] shadow-xl z-50 overflow-hidden text-[var(--sq-text-strong)]"
        >
          <div className="px-4 py-3 border-b border-[var(--sq-border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-[var(--sq-text-strong)] truncate">
                {t('notifications.dropdownTitle')}
              </h3>
              {unreadCount > 0 ? (
                <span className="rounded-md bg-[var(--sq-gold-soft)] border border-[var(--sq-gold-border)] px-2 py-0.5 text-[11px] font-bold text-[var(--sq-gold-text)]">
                  {t('notifications.unreadBadge', { count: unreadCount })}
                </span>
              ) : null}
            </div>

            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                disabled={isMarkingAll}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('notifications.markAllRead')}</span>
              </button>
            ) : null}
          </div>

          {previewItems.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-1">
              <p className="text-sm font-semibold text-[var(--sq-text-strong)]">
                {t('notifications.emptyTitle')}
              </p>
              <p className="text-xs text-[var(--sq-text-muted)]">{t('notifications.emptyDesc')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--sq-border-subtle)] max-h-80 overflow-y-auto">
              {previewItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void handleItemClick(item)}
                    className={`w-full text-left px-4 py-3 transition-colors hover:bg-[var(--sq-surface-hover)] flex items-start gap-3 cursor-pointer ${
                      item.is_read ? 'bg-[var(--sq-surface)]' : 'bg-[var(--sq-sage)]/55'
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                        item.is_read ? 'bg-[var(--sq-border-strong)]' : 'bg-[var(--sq-gold)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p
                          className={`text-xs truncate ${
                            item.is_read
                              ? 'font-semibold text-[var(--sq-text)]'
                              : 'font-bold text-[var(--sq-text-strong)]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <span className="text-[11px] font-mono text-[var(--sq-text-subtle)] whitespace-nowrap shrink-0">
                          {formatCompactTimestamp(item.created_at, language)}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--sq-text-muted)] line-clamp-2 leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="px-4 py-2.5 border-t border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] flex items-center justify-between gap-2">
            <Link
              to="/account#notifications"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[var(--sq-text-muted)] hover:text-[var(--sq-accent)]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('notifications.managePrefs')}</span>
            </Link>

            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-bold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)]"
            >
              <span>{t('notifications.viewAll')}</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
