import {
  Bell,
  BellOff,
  Clock,
  HeartHandshake,
  History,
  QrCode,
  RefreshCw,
  ShoppingBag,
  Ticket,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, QrCodeImage, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { formatCompactEtaDuration, formatEstimatedTurnTime } from '../../lib/eta';
import { getLocalizedTokenStatusLabel } from '../../lib/i18n';
import {
  DEFAULT_PRIORITY_RATIO,
  clampPriorityRatio,
  isPriorityToken,
} from '../../lib/priority';
import {
  TOKEN_STATUS_META,
  buildSafeTokenQrString,
  canCustomerCancelToken,
  formatRemainingDeadline,
  getNotificationPermissionState,
  isActiveTokenStatus,
  requestBrowserNotificationPermission,
  sendTokenCallNotification,
} from '../../lib/queue';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  buildCustomerLiveViewsFromSnapshot,
  isTodayToken,
  mapCounterRow,
  mapTokenRow,
  notificationService,
  queueService,
  realtimeService,
  type CustomerLiveQueueSnapshot,
  type QueueTokenStatus,
} from '../../services';

type RealtimeHealthState = 'idle' | 'connecting' | 'connected' | 'error';

export function MyTokensPage() {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { preferences } = useNotifications();

  const [snapshot, setSnapshot] = useState<CustomerLiveQueueSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [switchingTokenId, setSwitchingTokenId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [realtimeState, setRealtimeState] = useState<RealtimeHealthState>('idle');
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermissionState());

  const prevStatusMapRef = useRef<Map<string, QueueTokenStatus>>(new Map());
  const hasLoadedOnceRef = useRef(false);
  const activeBusinessIdsRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);
  const turnApproachingNotifiedRef = useRef<Set<string>>(new Set());
  const baselineEtaMapRef = useRef<Map<string, number>>(new Map());
  const delayNotifiedMapRef = useRef<Map<string, number>>(new Map());

  const tokenViews = useMemo(
    () => (snapshot ? buildCustomerLiveViewsFromSnapshot(snapshot, nowMs) : []),
    [snapshot, nowMs]
  );

  // Keep active business IDs ref synced for zero-query Realtime event filtering
  useEffect(() => {
    const nextIds = new Set<string>();
    if (snapshot) {
      for (const token of snapshot.userTokens) {
        if (isActiveTokenStatus(token.status)) {
          nextIds.add(token.business_id);
        }
      }
    }
    activeBusinessIdsRef.current = nextIds;
  }, [snapshot]);

  // Trigger browser notification on real transitions to 'called' or 'recalled'
  // and persist deduplicated Smart ETA turn-approaching / significant-delay alerts.
  useEffect(() => {
    if (!snapshot) return;

    const queueAlertsAllowed = preferences?.queue_updates ?? true;
    const etaAlertsAllowed = preferences?.eta_alerts ?? true;

    if (hasLoadedOnceRef.current) {
      for (const view of tokenViews) {
        const previous = prevStatusMapRef.current.get(view.token.id);
        const current = view.token.status;
        if (
          queueAlertsAllowed &&
          previous &&
          previous !== current &&
          (current === 'called' || current === 'recalled')
        ) {
          const shopName = view.token.business_name ?? 'SmartQ Business';
          sendTokenCallNotification(
            `${view.token.display_token} ${current === 'recalled' ? 'Recalled' : 'Called'} — ${shopName}`,
            'Please proceed to the counter and present your Token QR code.'
          );
        }
      }
    }

    if (etaAlertsAllowed && isSupabaseConfigured) {
      for (const view of tokenViews) {
        if (view.token.status !== 'waiting') continue;
        if (view.eta?.availability !== 'estimated') continue;

        const etaMins = view.estimatedWaitMinutes;
        const ahead = view.positionAhead;

        // 1. Turn approaching alert (next up or <= 1 ahead or <= 5 min wait), once per token
        if (
          (ahead <= 1 || (etaMins !== null && etaMins <= 5)) &&
          !turnApproachingNotifiedRef.current.has(view.token.id)
        ) {
          turnApproachingNotifiedRef.current.add(view.token.id);
          void notificationService.reportCustomerEtaAlert({
            tokenId: view.token.id,
            alertKind: 'turn_approaching',
            customersAhead: ahead,
            etaMinutes: etaMins,
          });
        }

        // 2. Significant delay alert when estimated wait increases by >= 10 minutes over baseline
        if (etaMins !== null) {
          const baseline = baselineEtaMapRef.current.get(view.token.id);
          if (baseline === undefined) {
            baselineEtaMapRef.current.set(view.token.id, etaMins);
          } else {
            const lastNotifiedEta = delayNotifiedMapRef.current.get(view.token.id) ?? baseline;
            if (etaMins - lastNotifiedEta >= 10) {
              delayNotifiedMapRef.current.set(view.token.id, etaMins);
              void notificationService.reportCustomerEtaAlert({
                tokenId: view.token.id,
                alertKind: 'significant_delay',
                customersAhead: ahead,
                etaMinutes: etaMins,
              });
            }
          }
        }
      }
    }

    const nextMap = new Map<string, QueueTokenStatus>();
    for (const view of tokenViews) {
      nextMap.set(view.token.id, view.token.status);
    }
    prevStatusMapRef.current = nextMap;
    hasLoadedOnceRef.current = true;
  }, [snapshot, tokenViews, preferences?.queue_updates, preferences?.eta_alerts]);

  const fetchSnapshot = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) {
        setSnapshot(null);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      const result = await queueService.getCustomerLiveSnapshot(user.id);
      if (!result.connected) {
        setSnapshot(null);
        setErrorMessage(null);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (result.error) {
        setErrorMessage(result.error);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      setSnapshot(result.data);
      setNowMs(Date.now());
      setErrorMessage(null);
      setIsLoading(false);
      setIsRefreshing(false);
    },
    [user?.id]
  );

  const scheduleDebouncedRefresh = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void fetchSnapshot({ silent: true });
    }, 400);
  }, [fetchSnapshot]);

  useEffect(() => {
    void fetchSnapshot();
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [fetchSnapshot]);

  // Subscribe to Supabase Realtime on queue_tokens, counters, and businesses.
  // Patches relevant state directly in memory to recalculate ETA without redundant DB queries.
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) {
      setRealtimeState('idle');
      return;
    }

    setRealtimeState('connecting');

    const tokenSub = realtimeService.subscribeToTableChanges({
      channelName: `customer-tokens-${user.id}`,
      table: 'queue_tokens',
      event: '*',
      onChange: (payload) => {
        const newRow = payload.new as Record<string, unknown> | null;
        const oldRow = payload.old as Record<string, unknown> | null;
        const rowBusinessId =
          typeof newRow?.business_id === 'string'
            ? newRow.business_id
            : typeof oldRow?.business_id === 'string'
              ? oldRow.business_id
              : null;
        const rowCustomerId =
          typeof newRow?.customer_id === 'string'
            ? newRow.customer_id
            : typeof oldRow?.customer_id === 'string'
              ? oldRow.customer_id
              : null;

        const isOwnToken = rowCustomerId === user.id;
        const isWatchedBusiness =
          rowBusinessId !== null && activeBusinessIdsRef.current.has(rowBusinessId);

        if (!isOwnToken && !isWatchedBusiness) {
          return;
        }

        if (payload.eventType === 'DELETE') {
          const deletedId = typeof oldRow?.id === 'string' ? oldRow.id : null;
          if (!deletedId) {
            scheduleDebouncedRefresh();
            return;
          }
          setSnapshot((prev) => {
            if (!prev) return prev;
            const nextTodayByBiz = { ...prev.todayTokensByBusiness };
            if (rowBusinessId && nextTodayByBiz[rowBusinessId]) {
              nextTodayByBiz[rowBusinessId] = nextTodayByBiz[rowBusinessId].filter(
                (t) => t.id !== deletedId
              );
            }
            return {
              ...prev,
              userTokens: prev.userTokens.filter((t) => t.id !== deletedId),
              todayTokensByBusiness: nextTodayByBiz,
            };
          });
          setNowMs(Date.now());
          return;
        }

        if (!newRow || typeof newRow.id !== 'string' || typeof newRow.business_id !== 'string') {
          scheduleDebouncedRefresh();
          return;
        }

        const mapped = mapTokenRow(newRow);
        let needsFullReload = false;

        setSnapshot((prev) => {
          if (!prev) {
            needsFullReload = true;
            return prev;
          }

          // If this is a brand-new booking for a business/service not in our snapshot, fetch metadata once
          if (
            !prev.businesses[mapped.business_id] ||
            (mapped.service_id && !prev.services[mapped.service_id])
          ) {
            needsFullReload = true;
            return prev;
          }

          let nextUserTokens = prev.userTokens;
          const existingUserIdx = prev.userTokens.findIndex((t) => t.id === mapped.id);
          if (existingUserIdx >= 0) {
            nextUserTokens = prev.userTokens.map((t) => (t.id === mapped.id ? mapped : t));
          } else if (isOwnToken) {
            nextUserTokens = [mapped, ...prev.userTokens];
          }

          const nextTodayByBiz = { ...prev.todayTokensByBusiness };
          const currentBizList = nextTodayByBiz[mapped.business_id] ?? [];
          if (isTodayToken(mapped)) {
            const keepInEtaPool =
              isActiveTokenStatus(mapped.status) || mapped.status === 'completed';
            const existsInBiz = currentBizList.some((t) => t.id === mapped.id);
            if (keepInEtaPool) {
              nextTodayByBiz[mapped.business_id] = existsInBiz
                ? currentBizList.map((t) => (t.id === mapped.id ? mapped : t))
                : [mapped, ...currentBizList];
            } else if (existsInBiz) {
              // Cancelled / no-show tokens are removed from active workload immediately
              nextTodayByBiz[mapped.business_id] = currentBizList.filter((t) => t.id !== mapped.id);
            }
          }

          return {
            ...prev,
            userTokens: nextUserTokens,
            todayTokensByBusiness: nextTodayByBiz,
            queueDataUnavailable: false,
          };
        });

        setNowMs(Date.now());
        if (needsFullReload) {
          scheduleDebouncedRefresh();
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

    const counterSub = realtimeService.subscribeToTableChanges({
      channelName: `customer-counters-${user.id}`,
      table: 'counters',
      event: '*',
      onChange: (payload) => {
        const newRow = payload.new as Record<string, unknown> | null;
        const oldRow = payload.old as Record<string, unknown> | null;
        const bizId =
          typeof newRow?.business_id === 'string'
            ? newRow.business_id
            : typeof oldRow?.business_id === 'string'
              ? oldRow.business_id
              : null;

        if (!bizId || !activeBusinessIdsRef.current.has(bizId)) {
          return;
        }

        if (payload.eventType === 'DELETE') {
          const deletedId = typeof oldRow?.id === 'string' ? oldRow.id : null;
          if (!deletedId) {
            scheduleDebouncedRefresh();
            return;
          }
          setSnapshot((prev) => {
            if (!prev) return prev;
            const current = prev.countersByBusiness[bizId] ?? [];
            return {
              ...prev,
              countersByBusiness: {
                ...prev.countersByBusiness,
                [bizId]: current.filter((c) => c.id !== deletedId),
              },
            };
          });
          setNowMs(Date.now());
          return;
        }

        if (!newRow || typeof newRow.id !== 'string') return;
        const updatedCounter = mapCounterRow(newRow);
        setSnapshot((prev) => {
          if (!prev) return prev;
          const current = prev.countersByBusiness[bizId] ?? [];
          const exists = current.some((c) => c.id === updatedCounter.id);
          return {
            ...prev,
            countersByBusiness: {
              ...prev.countersByBusiness,
              [bizId]: exists
                ? current.map((c) => (c.id === updatedCounter.id ? updatedCounter : c))
                : [...current, updatedCounter],
            },
          };
        });
        setNowMs(Date.now());
      },
    });

    const businessSub = realtimeService.subscribeToTableChanges({
      channelName: `customer-businesses-${user.id}`,
      table: 'businesses',
      event: 'UPDATE',
      onChange: (payload) => {
        const newRow = payload.new as Record<string, unknown> | null;
        const bizId = typeof newRow?.id === 'string' ? newRow.id : null;
        if (!bizId || !activeBusinessIdsRef.current.has(bizId)) {
          return;
        }

        setSnapshot((prev) => {
          if (!prev || !prev.businesses[bizId]) return prev;
          const existing = prev.businesses[bizId];
          const nextPriorityRatio =
            typeof newRow?.priority_ratio === 'number'
              ? clampPriorityRatio(newRow.priority_ratio)
              : existing.priorityRatio ?? DEFAULT_PRIORITY_RATIO;
          const nextConsecutive =
            typeof newRow?.consecutive_priority_served === 'number'
              ? Math.max(0, Math.floor(newRow.consecutive_priority_served))
              : existing.consecutivePriorityServed;
          return {
            ...prev,
            businesses: {
              ...prev.businesses,
              [bizId]: {
                ...existing,
                queuePaused: Boolean(newRow?.queue_paused),
                priorityEnabled:
                  typeof newRow?.priority_enabled === 'boolean'
                    ? newRow.priority_enabled
                    : existing.priorityEnabled,
                priorityRatio: nextPriorityRatio,
                consecutivePriorityServed: nextConsecutive,
              },
            },
          };
        });
        setNowMs(Date.now());
      },
    });

    return () => {
      void realtimeService.unsubscribeChannel(tokenSub.channel);
      void realtimeService.unsubscribeChannel(counterSub.channel);
      void realtimeService.unsubscribeChannel(businessSub.channel);
    };
  }, [user?.id, scheduleDebouncedRefresh]);

  // Gentle fallback sync only while Realtime is disconnected and user has active tokens
  const hasActiveTokens = useMemo(
    () => tokenViews.some((v) => isActiveTokenStatus(v.token.status)),
    [tokenViews]
  );

  useEffect(() => {
    if (realtimeState !== 'error' || !hasActiveTokens) return;
    const fallbackTimer = window.setInterval(() => {
      void fetchSnapshot({ silent: true });
    }, 30_000);
    return () => window.clearInterval(fallbackTimer);
  }, [realtimeState, hasActiveTokens, fetchSnapshot]);

  // Local clock tick: 1s when a called/recalled no-show countdown is active, otherwise 30s
  // to refresh remaining serving time & estimated turn time purely in memory (zero DB queries).
  const hasDeadlineActive = useMemo(
    () =>
      tokenViews.some(
        (v) =>
          (v.token.status === 'called' || v.token.status === 'recalled') &&
          Boolean(v.token.no_show_deadline)
      ),
    [tokenViews]
  );

  useEffect(() => {
    if (!hasActiveTokens) return;
    const intervalMs = hasDeadlineActive ? 1000 : 30_000;
    const interval = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(interval);
  }, [hasActiveTokens, hasDeadlineActive]);

  const handleEnableNotifications = async () => {
    const result = await requestBrowserNotificationPermission();
    setNotificationPermission(result);
  };

  const handleCancelToken = async (tokenId: string) => {
    setActionError(null);
    setCancellingId(tokenId);
    const result = await queueService.updateTokenStatus({
      tokenId,
      newStatus: 'cancelled',
      reason: 'Cancelled by customer',
    });
    setCancellingId(null);
    setConfirmCancelId(null);

    if (result.error) {
      setActionError(result.error);
      return;
    }

    await fetchSnapshot({ silent: true });
  };

  const handleSwitchCounter = async (tokenId: string, nextCounterId: string) => {
    setActionError(null);
    setSwitchingTokenId(tokenId);
    const result = await queueService.switchTokenCounter(tokenId, nextCounterId || null);
    setSwitchingTokenId(null);

    if (result.error) {
      setActionError(result.error);
      return;
    }

    await fetchSnapshot({ silent: true });
  };

  const activeTokens = useMemo(
    () => tokenViews.filter((v) => isActiveTokenStatus(v.token.status)),
    [tokenViews]
  );
  const pastTokens = useMemo(
    () => tokenViews.filter((v) => !isActiveTokenStatus(v.token.status)),
    [tokenViews]
  );
  const hasCompletedPastTokens = useMemo(
    () => pastTokens.some((v) => v.token.status === 'completed'),
    [pastTokens]
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('tokens.title')}
        description={t('tokens.description')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {notificationPermission !== 'unsupported' ? (
              <button
                type="button"
                onClick={() => void handleEnableNotifications()}
                disabled={notificationPermission === 'granted' || notificationPermission === 'denied'}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {notificationPermission === 'granted' ? (
                  <>
                    <Bell className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                    <span>{t('tokens.alertsOn')}</span>
                  </>
                ) : notificationPermission === 'denied' ? (
                  <>
                    <BellOff className="h-4 w-4 text-[var(--sq-text-subtle)]" aria-hidden="true" />
                    <span>{t('tokens.alertsBlocked')}</span>
                  </>
                ) : (
                  <>
                    <Bell className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
                    <span>{t('tokens.enableAlerts')}</span>
                  </>
                )}
              </button>
            ) : null}

            <Link
              to="/orders"
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
              <span>{t('nav.myOrders')}</span>
            </Link>

            <Link
              to="/history"
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <History className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
              <span>{t('nav.myHistory')}</span>
            </Link>

            <button
              type="button"
              onClick={() => void fetchSnapshot({ silent: Boolean(snapshot) })}
              disabled={isLoading || isRefreshing}
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoading || isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{t('tokens.refresh')}</span>
            </button>
          </div>
        }
      />

      {!isSupabaseConfigured ? (
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Live token tracking and Supabase Realtime updates require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
          action={
            <Link
              to="/health"
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              System Health
            </Link>
          }
        />
      ) : null}

      {realtimeState === 'error' && hasActiveTokens ? (
        <div
          role="status"
          className="rounded-2xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--sq-warn-text)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 text-[var(--sq-warn-text)] shrink-0" aria-hidden="true" />
            <span>{t('tokens.realtimeDisconnected')}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchSnapshot({ silent: true })}
            className="sq-btn-secondary min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {t('tokens.refresh')}
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load your tokens"
          description={errorMessage}
        />
      ) : null}

      {actionError ? (
        <StatusSurface tone="error" title="Action failed" description={actionError} />
      ) : null}

      {/* Active Digital Boarding Pass Tokens */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-[var(--sq-text-strong)]">
            {t('tokens.activeHeading')}
          </h2>
          {isSupabaseConfigured && hasActiveTokens ? (
            <span
              className={`text-xs font-semibold ${
                realtimeState === 'connected'
                  ? 'text-[var(--sq-accent)]'
                  : realtimeState === 'error'
                    ? 'text-[var(--sq-warn-text)]'
                    : 'text-[var(--sq-text-subtle)]'
              }`}
            >
              {realtimeState === 'connected'
                ? t('tokens.realtimeSynced')
                : realtimeState === 'connecting'
                  ? t('tokens.realtimeConnecting')
                  : t('tokens.etaUnavailable')}
            </span>
          ) : null}
        </div>

        {isLoading ? (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="sq-glass-card h-56 animate-pulse" />
            <p className="text-xs text-[var(--sq-text-subtle)]">{t('tokens.loadingTokens')}</p>
          </div>
        ) : activeTokens.length === 0 ? (
          <div className="sq-wellness-surface rounded-3xl border p-6 sm:p-8 space-y-4">
            <div className="space-y-1.5">
              <p className="text-base font-bold text-[var(--sq-text-strong)]">
                {t('tokens.emptyTitle')}
              </p>
              <p className="text-sm text-[var(--sq-text-muted)]">{t('tokens.emptyDesc')}</p>
            </div>
            <Link
              to="/explore"
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-2xl px-5 py-2.5 text-sm font-semibold"
            >
              {t('tokens.exploreServices')}
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {activeTokens.map((view) => {
              const { token, eta } = view;
              const statusMeta = TOKEN_STATUS_META[token.status];
              const localizedStatus = getLocalizedTokenStatusLabel(language, token.status);
              const safeQrPayload = buildSafeTokenQrString(token);
              const deadlineText = formatRemainingDeadline(token.no_show_deadline, nowMs);
              const isCancellable = canCustomerCancelToken(token.status);
              const isCalledOrRecalled =
                token.status === 'called' || token.status === 'recalled';
              const isServing = token.status === 'serving';
              const profileLink = token.business_slug
                ? `/shop/${encodeURIComponent(token.business_slug)}`
                : `/business-profile/${encodeURIComponent(token.business_id)}`;

              const availability = eta?.availability ?? (view.queuePaused ? 'paused' : 'estimated');
              const formattedWait =
                availability === 'called' || availability === 'serving'
                  ? t('tokens.now')
                  : availability === 'estimated' && view.estimatedWaitMinutes !== null
                    ? formatCompactEtaDuration(view.estimatedWaitMinutes, language) ??
                      t('tokens.etaEstimateMinutes', { minutes: view.estimatedWaitMinutes })
                    : availability === 'paused'
                      ? t('tokens.etaPaused')
                      : availability === 'no_active_counters'
                        ? t('tokens.etaNoCounters')
                        : t('tokens.etaUnavailable');

              const formattedTurnTime =
                availability === 'estimated'
                  ? formatEstimatedTurnTime(view.estimatedTurnAt, language)
                  : null;

              const etaExplanation = (() => {
                if (availability === 'paused') return t('tokens.etaPausedDetail');
                if (availability === 'no_active_counters') return t('tokens.etaNoCountersDetail');
                if (availability === 'unavailable') return t('tokens.etaUnavailableDetail');
                if (availability === 'serving') {
                  return t('tokens.etaServingNow', {
                    counter: token.counter_name || 'the counter',
                  });
                }
                if (availability === 'called') return t('tokens.etaDisclaimer');
                if (!eta) return t('tokens.etaDisclaimer');

                const vars = {
                  minutes: eta.effectiveServiceMinutes,
                  counters: Math.max(1, eta.activeCountersCount),
                };
                if (
                  eta.durationSource === 'historical_service' ||
                  eta.durationSource === 'historical_business'
                ) {
                  return t('tokens.etaBasisHistorical', vars);
                }
                if (eta.durationSource === 'service_configured') {
                  return t('tokens.etaBasisService', vars);
                }
                return t('tokens.etaBasisDefault', vars);
              })();

              return (
                <article
                  key={token.id}
                  className={`sq-theme-card rounded-3xl border relative overflow-hidden transition-all ${
                    isCalledOrRecalled
                      ? 'border-[var(--sq-gold)] ring-2 ring-[var(--sq-gold-border)] sq-called-pulse'
                      : isServing
                        ? 'border-[var(--sq-success)]'
                        : ''
                  }`}
                >
                  {/* Prominent Emerald Luxe Token Header */}
                  <div
                    className={`px-6 py-5 sm:px-7 flex flex-wrap items-center justify-between gap-4 border-b ${
                      isCalledOrRecalled
                        ? 'bg-gradient-to-r from-[#7a5219] to-[#a6762c] text-white border-[var(--sq-gold-border)]'
                        : isServing
                          ? 'bg-gradient-to-r from-[#164b37] to-[#287a55] text-white border-[var(--sq-success-border)]'
                          : 'sq-hero-emerald text-white border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 shrink-0">
                        <Ticket className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={profileLink}
                          className="block text-base sm:text-lg font-bold text-white hover:underline truncate"
                        >
                          {token.business_name ?? 'SmartQ Business'}
                        </Link>
                        <p className="text-xs text-white/80 truncate flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>
                            {[token.service_name, token.counter_name].filter(Boolean).join(' · ') ||
                              'Digital Queue Pass'}
                          </span>
                          {isPriorityToken(token) ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2 py-0.5 text-[11px] font-bold text-white">
                              <HeartHandshake className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{t('priority.badge')}</span>
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-medium text-white/75">
                        {t('tokens.labelToken')}
                      </p>
                      <p className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight leading-none mt-0.5">
                        {token.display_token}
                      </p>
                    </div>
                  </div>

                  {/* Turn Alert Strip when Called or Recalled */}
                  {isCalledOrRecalled ? (
                    <div
                      role="alert"
                      className="border-b border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-6 py-3.5 text-sm text-[var(--sq-warn-text)] flex flex-wrap items-center gap-x-2 gap-y-1"
                    >
                      <span className="font-bold">
                        {token.status === 'recalled'
                          ? t('tokens.finalCall')
                          : t('tokens.yourTurn')}
                      </span>
                      <span>
                        {t('tokens.headToCounter', {
                          counter: token.counter_name || 'the counter',
                        })}
                      </span>
                      {deadlineText ? (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>({deadlineText})</span>
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {view.queuePaused ? (
                    <div className="border-b border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-6 py-2.5 text-xs font-medium text-[var(--sq-warn-text)]">
                      {t('tokens.pausedNotice')}
                    </div>
                  ) : null}

                  {/* Wellness Card Body + Perforated QR Section */}
                  <div className="p-6 sm:p-7 flex flex-col gap-6 lg:flex-row lg:items-stretch lg:justify-between">
                    <div className="space-y-5 flex-1 min-w-0 flex flex-col justify-between">
                      {/* 4-Metric Soft Pastel Live ETA Grid */}
                      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="sq-pastel-teal rounded-2xl border p-4">
                          <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                            {t('tokens.labelEta')}
                          </dt>
                          <dd
                            className={`mt-1.5 text-base sm:text-lg font-mono tabular-nums font-extrabold ${
                              availability === 'called' || availability === 'serving'
                                ? 'text-[var(--sq-accent)]'
                                : availability === 'estimated'
                                  ? 'text-[var(--sq-accent)]'
                                  : 'text-[var(--sq-warn-text)]'
                            }`}
                          >
                            {formattedWait}
                          </dd>
                          {formattedTurnTime ? (
                            <p className="mt-0.5 text-[11px] font-medium text-[var(--sq-text-muted)] tabular-nums">
                              {t('tokens.labelTurnTime')}:{' '}
                              <span className="font-mono font-bold text-[var(--sq-text-strong)]">
                                {t('tokens.etaAroundTime', { time: formattedTurnTime })}
                              </span>
                            </p>
                          ) : null}
                        </div>

                        <div className="sq-pastel-lavender rounded-2xl border p-4">
                          <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                            {t('tokens.labelAhead')}
                          </dt>
                          <dd className="mt-1.5 text-base sm:text-lg font-mono tabular-nums font-extrabold text-[var(--sq-text-strong)]">
                            {token.status === 'waiting'
                              ? availability === 'unavailable'
                                ? '—'
                                : view.positionAhead === 0
                                  ? t('tokens.nextUp')
                                  : `${view.positionAhead}`
                              : '0'}
                          </dd>
                        </div>

                        <div className="sq-pastel-peach rounded-2xl border p-4">
                          <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                            {t('tokens.labelNowServing')}
                          </dt>
                          <dd
                            className={`mt-1.5 font-extrabold tabular-nums ${
                              view.nowServingToken
                                ? 'text-base sm:text-lg font-mono text-[var(--sq-text-strong)]'
                                : 'text-xs sm:text-sm font-semibold text-[var(--sq-text-muted)]'
                            }`}
                          >
                            {view.nowServingToken ?? 'No token serving'}
                          </dd>
                        </div>

                        <div className="sq-pastel-blush rounded-2xl border p-4">
                          <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                            {t('tokens.labelStatus')}
                          </dt>
                          <dd
                            className={`mt-1.5 text-sm sm:text-base font-bold ${statusMeta.textClass}`}
                          >
                            {localizedStatus}
                          </dd>
                        </div>
                      </dl>

                      <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
                        {etaExplanation}
                      </p>

                      {/* Customer Self-Cancellation & Waiting Counter Switcher */}
                      {isCancellable ? (
                        <div className="pt-1 space-y-2.5">
                          {token.status === 'waiting' &&
                          (snapshot?.countersByBusiness[token.business_id] ?? []).filter(
                            (c) => c.is_active
                          ).length > 0 ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <label
                                htmlFor={`switch-counter-${token.id}`}
                                className="text-xs font-semibold text-[var(--sq-text-muted)]"
                              >
                                {t('tokens.switchCounter')}:
                              </label>
                              <select
                                id={`switch-counter-${token.id}`}
                                value={token.counter_id ?? ''}
                                disabled={switchingTokenId === token.id}
                                onChange={(e) => void handleSwitchCounter(token.id, e.target.value)}
                                className="sq-input min-h-[38px] px-3 py-1.5 text-xs font-semibold"
                              >
                                <option value="">{t('tokens.anyCounter')}</option>
                                {(snapshot?.countersByBusiness[token.business_id] ?? [])
                                  .filter((c) => c.is_active)
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                      {c.counter_number ? ` (#${c.counter_number})` : ''}
                                    </option>
                                  ))}
                              </select>
                              {switchingTokenId === token.id ? (
                                <span className="text-xs text-[var(--sq-text-muted)]">
                                  {t('tokens.switchingCounter')}
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          {confirmCancelId === token.id ? (
                            <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] p-3.5">
                              <span className="text-xs font-semibold text-[var(--sq-danger-text)]">
                                {t('tokens.confirmCancelPrompt')}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCancelToken(token.id)}
                                disabled={cancellingId === token.id}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                              >
                                {cancellingId === token.id
                                  ? '...'
                                  : t('tokens.confirmCancelYes')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                              >
                                {t('tokens.keepToken')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(token.id)}
                              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                            >
                              <XCircle
                                className="h-4 w-4 text-[var(--sq-text-subtle)]"
                                aria-hidden="true"
                              />
                              <span>{t('tokens.cancelToken')}</span>
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>

                    {/* Perforated Divider + Safe Counter Verification QR */}
                    {safeQrPayload ? (
                      <div className="border-t-2 border-dashed border-[var(--sq-border)] pt-5 lg:border-t-0 lg:border-l-2 lg:pt-0 lg:pl-6 flex flex-col items-center justify-center shrink-0">
                        <div className="flex flex-col items-center gap-2.5 rounded-3xl border border-[var(--sq-border-subtle)] bg-white p-4 shadow-xs">
                          <QrCodeImage
                            value={safeQrPayload}
                            size={156}
                            alt={`Token verification QR for ${token.display_token}`}
                          />
                          <div className="text-center space-y-0.5">
                            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2a2033]">
                              <QrCode className="h-3.5 w-3.5 text-[#226f6b]" aria-hidden="true" />
                              <span>{t('tokens.counterQrLabel')}</span>
                            </p>
                            <p className="text-xs font-mono font-semibold text-[#6b4e8a]">
                              Code: {token.qr_secret}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Past Tokens */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--sq-border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
              {t('tokens.pastHeading')}
            </h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Completed, cancelled, and no-show token history.
            </p>
          </div>
          {hasCompletedPastTokens ? (
            <Link
              to="/history"
              className="text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap"
            >
              {t('tokens.pendingFeedbackBanner')} {t('tokens.rateCompletedVisits')} →
            </Link>
          ) : null}
        </div>

        {pastTokens.length === 0 ? (
          <p className="px-6 py-6 text-sm text-[var(--sq-text-muted)]">
            {t('tokens.noPastTokens')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--sq-border-subtle)] bg-[var(--sq-surface-muted)] text-xs font-semibold text-[var(--sq-text-muted)]">
                  <th className="py-3 px-6">{t('tokens.labelToken')}</th>
                  <th className="py-3 px-6">Business</th>
                  <th className="py-3 px-6">{t('tokens.labelStatus')}</th>
                  <th className="py-3 px-6">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sq-border-subtle)] text-sm">
                {pastTokens.map(({ token }) => {
                  const meta = TOKEN_STATUS_META[token.status];
                  const shopProfileUrl = token.business_slug
                    ? `/shop/${encodeURIComponent(token.business_slug)}`
                    : `/business-profile/${encodeURIComponent(token.business_id)}`;
                  const reviewUrl = `${shopProfileUrl}#reviews`;
                  return (
                    <tr
                      key={token.id}
                      className="hover:bg-[var(--sq-surface-hover)] transition-colors"
                    >
                      <td className="py-3.5 px-6 font-mono tabular-nums font-bold text-[var(--sq-text-strong)] whitespace-nowrap">
                        <div>{token.display_token}</div>
                        {isPriorityToken(token) ? (
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-[var(--sq-accent-2)]">
                            <HeartHandshake className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{t('priority.badge')}</span>
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-6 text-[var(--sq-text)]">
                        <div className="font-semibold text-[var(--sq-text-strong)]">
                          {token.business_name ?? 'SmartQ Business'}
                        </div>
                        {token.status_reason ? (
                          <p className="text-xs text-[var(--sq-text-subtle)] mt-0.5">
                            {token.status_reason}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-6 whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className={`text-xs font-semibold ${meta.textClass}`}>
                            {getLocalizedTokenStatusLabel(language, token.status)}
                          </span>
                          {token.status === 'completed' ? (
                            <Link
                              to={reviewUrl}
                              className="text-xs font-semibold text-[var(--sq-accent)] hover:underline"
                            >
                              Rate Visit →
                            </Link>
                          ) : null}
                          <Link
                            to={shopProfileUrl}
                            className="text-xs font-semibold text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)] hover:underline"
                          >
                            {t('tokens.bookAgain')}
                          </Link>
                        </div>
                      </td>
                      <td className="py-3.5 px-6 font-mono text-xs tabular-nums text-[var(--sq-text-muted)] whitespace-nowrap">
                        {new Date(token.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
