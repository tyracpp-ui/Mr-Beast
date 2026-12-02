import {
  ArrowLeft,
  Clock,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Users,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { StatusSurface } from '../../components';
import { useLanguage } from '../../contexts/LanguageContext';
import { formatCategoryLabel } from '../../lib/categories';
import { formatCompactEtaDuration, getQueueCrowdLevel } from '../../lib/eta';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  publicDisplayService,
  realtimeService,
  type PublicLiveQueueSnapshot,
} from '../../services';

type RealtimeHealthState = 'idle' | 'connecting' | 'connected' | 'error';

export function PublicLiveDisplayPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const { language, t } = useLanguage();

  const [snapshot, setSnapshot] = useState<PublicLiveQueueSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [realtimeState, setRealtimeState] = useState<RealtimeHealthState>('idle');

  const debounceRef = useRef<number | null>(null);

  const fetchDisplay = useCallback(
    async (options?: { silent?: boolean }) => {
      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      const result = await publicDisplayService.getPublicLiveQueue({
        slug,
        businessId: id,
      });

      setSnapshot(result);
      setIsLoading(false);
      setIsRefreshing(false);
    },
    [slug, id]
  );

  const scheduleRefresh = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void fetchDisplay({ silent: true });
    }, 350);
  }, [fetchDisplay]);

  useEffect(() => {
    void fetchDisplay();
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [fetchDisplay]);

  const loadedBusinessId =
    snapshot?.status === 'ok' || snapshot?.status === 'disabled'
      ? snapshot.business?.id ?? null
      : null;

  // Realtime subscriptions scoped strictly to this business ID
  useEffect(() => {
    if (!isSupabaseConfigured || !loadedBusinessId) {
      setRealtimeState('idle');
      return;
    }

    setRealtimeState('connecting');

    const tokenSub = realtimeService.subscribeToTableChanges({
      channelName: `public-live-tokens-${loadedBusinessId}`,
      table: 'queue_tokens',
      event: '*',
      filter: `business_id=eq.${loadedBusinessId}`,
      onChange: () => {
        scheduleRefresh();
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

    const counterSub = realtimeService.subscribeToTableChanges({
      channelName: `public-live-counters-${loadedBusinessId}`,
      table: 'counters',
      event: '*',
      filter: `business_id=eq.${loadedBusinessId}`,
      onChange: () => {
        scheduleRefresh();
      },
    });

    const businessSub = realtimeService.subscribeToTableChanges({
      channelName: `public-live-business-${loadedBusinessId}`,
      table: 'businesses',
      event: 'UPDATE',
      filter: `id=eq.${loadedBusinessId}`,
      onChange: () => {
        scheduleRefresh();
      },
    });

    return () => {
      void realtimeService.unsubscribeChannel(tokenSub.channel);
      void realtimeService.unsubscribeChannel(counterSub.channel);
      void realtimeService.unsubscribeChannel(businessSub.channel);
    };
  }, [loadedBusinessId, scheduleRefresh]);

  // Gentle fallback sync if Realtime disconnects on public display screens
  useEffect(() => {
    if (realtimeState !== 'error' || !loadedBusinessId) return;
    const timer = window.setInterval(() => {
      void fetchDisplay({ silent: true });
    }, 25_000);
    return () => window.clearInterval(timer);
  }, [realtimeState, loadedBusinessId, fetchDisplay]);

  if (isLoading) {
    return (
      <div className="space-y-5 py-4" role="status" aria-live="polite">
        <div className="h-10 w-64 rounded-xl bg-[var(--sq-surface-muted)] animate-pulse" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="sq-glass-card h-44 animate-pulse" />
          <div className="sq-glass-card h-44 animate-pulse" />
        </div>
        <div className="sq-glass-card h-36 animate-pulse" />
      </div>
    );
  }

  if (!snapshot || snapshot.status === 'unconfigured') {
    return (
      <div className="space-y-6">
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Live Now Serving displays require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
        />
        <Link
          to="/explore"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('shop.backToExplore')}</span>
        </Link>
      </div>
    );
  }

  if (snapshot.status === 'not_found' || snapshot.status === 'error') {
    return (
      <div className="space-y-6">
        <StatusSurface
          tone={snapshot.status === 'error' ? 'error' : 'warning'}
          title={snapshot.status === 'not_found' ? t('liveDisplay.notFoundTitle') : 'Display error'}
          description={snapshot.errorMessage ?? t('liveDisplay.notFoundDesc')}
          action={
            snapshot.status === 'error' ? (
              <button
                type="button"
                onClick={() => void fetchDisplay()}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                {t('tokens.refresh')}
              </button>
            ) : undefined
          }
        />
        <Link
          to="/explore"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('shop.backToExplore')}</span>
        </Link>
      </div>
    );
  }

  const business = snapshot.business;
  if (!business) return null;

  const shopProfilePath = business.slug
    ? `/shop/${encodeURIComponent(business.slug)}`
    : `/business-profile/${encodeURIComponent(business.id)}`;

  if (snapshot.status === 'disabled') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sq-text-strong)]">
              {business.name}
            </h1>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              {[formatCategoryLabel(business.category), business.locality, business.city]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <Link
            to={shopProfilePath}
            className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('liveDisplay.bookOnline')}</span>
          </Link>
        </div>

        <StatusSurface
          tone="warning"
          title={t('liveDisplay.disabledTitle')}
          description={t('liveDisplay.disabledDesc')}
        />
      </div>
    );
  }

  const formattedApproxWait =
    snapshot.etaAvailability === 'paused'
      ? t('tokens.etaPaused')
      : snapshot.etaAvailability === 'no_active_counters'
        ? t('tokens.etaNoCounters')
        : snapshot.etaAvailability === 'estimated' && snapshot.approxWaitMinutes !== null
          ? snapshot.approxWaitMinutes === 0
            ? t('tokens.now')
            : formatCompactEtaDuration(snapshot.approxWaitMinutes, language) ??
              `~${snapshot.approxWaitMinutes} min`
          : t('tokens.etaUnavailable');

  const lastUpdatedLabel = new Date(snapshot.updatedAt).toLocaleTimeString(
    language === 'hi' ? 'hi-IN' : 'en-IN',
    { hour: 'numeric', minute: '2-digit', second: '2-digit' }
  );

  const openCountersCount = snapshot.counters.filter((c) => c.is_available).length;
  const crowdLevel = getQueueCrowdLevel(snapshot.waitingCount, openCountersCount);

  return (
    <div className="space-y-6">
      {/* Top Display Header Bar */}
      <section className="sq-glass-card p-5 sm:p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-[var(--sq-accent)]">
              <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('liveDisplay.title')}</span>
            </span>
            <span className="text-[var(--sq-border-strong)]" aria-hidden="true">
              ·
            </span>
            <span
              className={
                business.queue_paused
                  ? 'text-[var(--sq-warn-text)]'
                  : 'text-[var(--sq-success-text)]'
              }
            >
              {business.queue_paused
                ? t('liveDisplay.queuePaused')
                : t('liveDisplay.queueOpen')}
            </span>
            <span className="text-[var(--sq-border-strong)]" aria-hidden="true">
              ·
            </span>
            <span
              className={
                realtimeState === 'connected'
                  ? 'text-[var(--sq-success-text)]'
                  : realtimeState === 'error'
                    ? 'text-[var(--sq-warn-text)]'
                    : 'text-[var(--sq-text-subtle)]'
              }
            >
              {realtimeState === 'connected'
                ? t('liveDisplay.synced')
                : realtimeState === 'error'
                  ? t('liveDisplay.disconnected')
                  : t('tokens.realtimeConnecting')}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--sq-text-strong)] truncate">
            {business.name}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--sq-text-muted)]">
            {[formatCategoryLabel(business.category), business.locality, business.city]
              .filter(Boolean)
              .join(' · ')}
            {' · '}
            {t('liveDisplay.lastUpdated')}: <span className="font-mono">{lastUpdatedLabel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {business.supports_smartq_booking && !business.queue_paused ? (
            <Link
              to={shopProfilePath}
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap"
            >
              <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('liveDisplay.bookOnline')}</span>
            </Link>
          ) : (
            <Link
              to={shopProfilePath}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Shop Profile</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => void fetchDisplay({ silent: true })}
            disabled={isRefreshing}
            className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`h-4 w-4 text-[var(--sq-accent)] ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{t('tokens.refresh')}</span>
          </button>
        </div>
      </section>

      {realtimeState === 'error' ? (
        <div
          role="status"
          className="rounded-2xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--sq-warn-text)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('liveDisplay.disconnected')}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchDisplay({ silent: true })}
            className="sq-btn-secondary min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('tokens.refresh')}
          </button>
        </div>
      ) : null}

      {/* High-Contrast Now Serving & Recently Called Spotlight */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="sq-hero-emerald rounded-2xl border p-6 sm:p-8 flex flex-col justify-between min-h-[180px]">
          <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[var(--sq-gold)]">
            {t('liveDisplay.nowServing')}
          </p>
          <p
            className={`mt-3 font-extrabold tracking-tight leading-none text-[var(--sq-cta-text)] ${
              snapshot.nowServingToken
                ? 'text-6xl sm:text-7xl font-mono tabular-nums'
                : 'text-2xl sm:text-3xl'
            }`}
          >
            {snapshot.nowServingToken ?? 'No token serving'}
          </p>
          <p className="mt-3 text-xs text-[var(--sq-cta-muted)]">
            {snapshot.nowServingToken
              ? 'Currently active at the service counter.'
              : t('liveDisplay.noTokenActive')}
          </p>
        </div>

        <div className="sq-glass-card p-6 sm:p-8 flex flex-col justify-between min-h-[180px] border-[var(--sq-gold-border)]">
          <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[var(--sq-gold-text)]">
            {t('liveDisplay.lastCalled')}
          </p>
          <p className="mt-3 text-5xl sm:text-6xl font-extrabold font-mono tabular-nums tracking-tight leading-none text-[var(--sq-text-strong)]">
            {snapshot.recentlyCalledToken ?? '—'}
          </p>
          <p className="mt-3 text-xs text-[var(--sq-text-muted)]">
            {snapshot.recentlyCalledToken
              ? 'Please proceed to the assigned counter.'
              : t('liveDisplay.noTokenActive')}
          </p>
        </div>
      </section>

      {/* Queue Volume, Crowd Level & Approximate Wait Metrics */}
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sq-glass-card p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <dt className="text-xs font-semibold text-[var(--sq-text-subtle)] flex items-center gap-1.5">
              <Users className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
              <span>{t('liveDisplay.waitingCount')}</span>
            </dt>
            <dd className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
              {snapshot.waitingCount}
            </dd>
            {business.priority_enabled && snapshot.priorityWaitingCount > 0 ? (
              <p className="text-xs text-[var(--sq-text-muted)]">
                {t('priority.badge')}: {snapshot.priorityWaitingCount} · {t('priority.normalLabel')}:{' '}
                {snapshot.normalWaitingCount}
              </p>
            ) : null}
          </div>
        </div>

        <div className="sq-glass-card p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Crowd Level</dt>
            <dd
              className={`text-2xl sm:text-3xl font-extrabold ${
                crowdLevel.level === 'quiet'
                  ? 'text-[var(--sq-success-text)]'
                  : crowdLevel.level === 'moderate'
                    ? 'text-[var(--sq-warn-text)]'
                    : 'text-[var(--sq-danger-text)]'
              }`}
            >
              {crowdLevel.label}
            </dd>
            <p className="text-xs text-[var(--sq-text-subtle)]">{crowdLevel.description}</p>
          </div>
        </div>

        <div className="sq-glass-card p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <dt className="text-xs font-semibold text-[var(--sq-text-subtle)] flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0" aria-hidden="true" />
              <span>{t('liveDisplay.approxWait')}</span>
            </dt>
            <dd className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
              {formattedApproxWait}
            </dd>
            <p className="text-xs text-[var(--sq-text-subtle)]">{t('liveDisplay.estimateNote')}</p>
          </div>
        </div>
      </dl>

      {/* Multi-Counter Status Board (Strictly Scoped per Counter) */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)] flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            {t('liveDisplay.countersHeading')}
          </h2>
          <span className="text-xs font-mono font-semibold text-[var(--sq-text-subtle)]">
            {snapshot.counters.length}
          </span>
        </div>

        {snapshot.counters.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
            {t('liveDisplay.noCounters')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.counters.map((counter) => (
              <article
                key={counter.id}
                className={`rounded-2xl border p-4 space-y-3 ${
                  counter.is_available
                    ? 'border-[var(--sq-border)] bg-[var(--sq-surface)]'
                    : 'border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--sq-text-strong)] truncate">
                    {counter.name}
                    {counter.counter_number ? ` (#${counter.counter_number})` : ''}
                  </h3>
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      counter.is_available
                        ? 'text-[var(--sq-success-text)]'
                        : 'text-[var(--sq-warn-text)]'
                    }`}
                  >
                    {counter.is_available
                      ? t('liveDisplay.counterOpen')
                      : t('liveDisplay.counterInactive')}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--sq-border-subtle)]">
                  <div className="sq-sage-panel rounded-xl border p-3">
                    <dt className="text-[11px] font-semibold text-[var(--sq-text-muted)]">
                      {t('liveDisplay.counterServing')}
                    </dt>
                    <dd className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
                      {counter.serving_token ?? '—'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-[var(--sq-surface-soft)] p-3 border border-[var(--sq-border-subtle)]">
                    <dt className="text-[11px] font-semibold text-[var(--sq-text-subtle)]">
                      {t('liveDisplay.counterLastCalled')}
                    </dt>
                    <dd className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                      {counter.last_called_token ?? '—'}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Privacy Notice Footer */}
      <footer className="sq-glass-subtle px-4 py-3 flex items-center gap-2 text-xs text-[var(--sq-text-muted)]">
        <ShieldCheck className="h-4 w-4 text-[var(--sq-success)] shrink-0" aria-hidden="true" />
        <span>{t('liveDisplay.privacyFooter')}</span>
      </footer>
    </div>
  );
}
