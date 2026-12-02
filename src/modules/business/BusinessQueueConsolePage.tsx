import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  HeartHandshake,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusSurface } from '../../components';
import { isOsmListing } from '../../lib/businessIntelligence';
import {
  calculateBusinessQueueEtaSummary,
  calculateSmartTokenEta,
  formatCompactEtaDuration,
  formatEstimatedTurnTime,
  getQueueCrowdLevel,
} from '../../lib/eta';
import {
  describeFairSchedulingPolicy,
  isPriorityToken,
  normalizePriorityPolicy,
  pickNextFairWaitingToken,
} from '../../lib/priority';
import {
  TOKEN_STATUS_META,
  formatRemainingDeadline,
  isActiveTokenStatus,
  isDeadlineExpired,
} from '../../lib/queue';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  ownerService,
  queueService,
  realtimeService,
  type BusinessCounterItem,
  type BusinessDiscoveryItem,
  type QueueTokenRecord,
  type QueueTokenStatus,
  type TokenVerificationResult,
} from '../../services';

interface BusinessQueueConsolePageProps {
  business: BusinessDiscoveryItem | null;
  onBusinessUpdated: (updated: BusinessDiscoveryItem) => void;
}

interface PendingReasonAction {
  tokenId: string;
  displayToken: string;
  targetStatus: 'no_show' | 'cancelled';
}

export function BusinessQueueConsolePage({
  business,
  onBusinessUpdated,
}: BusinessQueueConsolePageProps) {
  const [tokens, setTokens] = useState<QueueTokenRecord[]>([]);
  const [counters, setCounters] = useState<BusinessCounterItem[]>([]);
  const [serviceDurationsById, setServiceDurationsById] = useState<Record<string, number | null>>(
    {}
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyTokenId, setBusyTokenId] = useState<string | null>(null);
  const [isTogglingPause, setIsTogglingPause] = useState(false);
  const [realtimeDisconnected, setRealtimeDisconnected] = useState(false);

  const [pendingReason, setPendingReason] = useState<PendingReasonAction | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [autoRecoverExpired, setAutoRecoverExpired] = useState(false);
  const recoveringIdsRef = useRef<Set<string>>(new Set());
  const refreshDebounceRef = useRef<number | null>(null);

  // QR / Secret verification state
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<TokenVerificationResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const businessId = business?.id ?? null;

  const fetchTodayQueue = useCallback(async () => {
    if (!businessId) {
      setTokens([]);
      setCounters([]);
      setServiceDurationsById({});
      setIsLoading(false);
      return;
    }

    const res = await queueService.getBusinessQueueSnapshot(businessId);
    if (!res.connected) {
      setTokens([]);
      setCounters([]);
      setServiceDurationsById({});
      setIsLoading(false);
      return;
    }

    if (res.error || !res.data) {
      setErrorMessage(res.error ?? 'Could not load queue data.');
      setIsLoading(false);
      return;
    }

    setTokens(res.data.tokens);
    setCounters(res.data.counters);
    setServiceDurationsById(res.data.serviceDurationsById);
    setErrorMessage(null);
    setIsLoading(false);
  }, [businessId]);

  const scheduleDebouncedQueueFetch = useCallback(() => {
    if (refreshDebounceRef.current !== null) {
      window.clearTimeout(refreshDebounceRef.current);
    }
    refreshDebounceRef.current = window.setTimeout(() => {
      refreshDebounceRef.current = null;
      void fetchTodayQueue();
    }, 350);
  }, [fetchTodayQueue]);

  useEffect(() => {
    setIsLoading(true);
    void fetchTodayQueue();
    return () => {
      if (refreshDebounceRef.current !== null) {
        window.clearTimeout(refreshDebounceRef.current);
      }
    };
  }, [fetchTodayQueue]);

  // Real-time subscription for today's queue tokens and counter availability
  useEffect(() => {
    if (!isSupabaseConfigured || !businessId) return;

    const queueSub = realtimeService.subscribeToTableChanges({
      channelName: `operator-queue-${businessId}`,
      table: 'queue_tokens',
      event: '*',
      filter: `business_id=eq.${businessId}`,
      onChange: () => {
        scheduleDebouncedQueueFetch();
      },
      onStatusChange: (status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeDisconnected(false);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeDisconnected(true);
        }
      },
    });

    const counterSub = realtimeService.subscribeToTableChanges({
      channelName: `operator-counters-${businessId}`,
      table: 'counters',
      event: '*',
      filter: `business_id=eq.${businessId}`,
      onChange: () => {
        scheduleDebouncedQueueFetch();
      },
    });

    return () => {
      void realtimeService.unsubscribeChannel(queueSub.channel);
      void realtimeService.unsubscribeChannel(counterSub.channel);
    };
  }, [businessId, scheduleDebouncedQueueFetch]);

  // 1-second timer to track no_show_deadline expirations
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const expiredTokens = useMemo(
    () =>
      tokens.filter(
        (t) =>
          (t.status === 'called' || t.status === 'recalled') &&
          isDeadlineExpired(t.no_show_deadline, nowMs)
      ),
    [tokens, nowMs]
  );

  const priorityPolicy = useMemo(
    () =>
      normalizePriorityPolicy(
        business
          ? {
              priorityEnabled: business.priority_enabled,
              priorityRatio: business.priority_ratio,
              consecutivePriorityServed: business.consecutive_priority_served,
            }
          : null
      ),
    [business]
  );

  const nextWaitingToken = useMemo(
    () =>
      pickNextFairWaitingToken(
        tokens.filter((t) => t.status === 'waiting'),
        priorityPolicy
      ).token,
    [tokens, priorityPolicy]
  );

  const serviceDurationMap = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const [id, dur] of Object.entries(serviceDurationsById)) {
      map.set(id, dur);
    }
    return map;
  }, [serviceDurationsById]);

  const ownerEtaSummary = useMemo(
    () =>
      calculateBusinessQueueEtaSummary({
        tokens,
        counters,
        serviceDurationsById: serviceDurationMap,
        queuePaused: Boolean(business?.queue_paused),
        priorityPolicy,
        nowMs,
      }),
    [tokens, counters, serviceDurationMap, business?.queue_paused, priorityPolicy, nowMs]
  );

  const handleStatusUpdate = useCallback(
    async (tokenId: string, newStatus: QueueTokenStatus, reason?: string | null) => {
      setErrorMessage(null);
      setBusyTokenId(tokenId);
      const res = await queueService.updateTokenStatus({
        tokenId,
        newStatus,
        reason: reason ?? null,
      });
      setBusyTokenId(null);

      if (res.error) {
        setErrorMessage(res.error);
        return false;
      }

      await fetchTodayQueue();
      return true;
    },
    [fetchTodayQueue]
  );

  const handleCallNextFair = useCallback(async () => {
    if (!businessId || !nextWaitingToken) return false;
    setErrorMessage(null);
    setBusyTokenId(nextWaitingToken.id);
    const res = await queueService.callNextFairToken({
      businessId,
      fallbackTokenId: nextWaitingToken.id,
    });
    setBusyTokenId(null);

    if (res.error) {
      setErrorMessage(res.error);
      return false;
    }

    await fetchTodayQueue();
    return true;
  }, [businessId, nextWaitingToken, fetchTodayQueue]);

  const handleRecoverExpiredAndAdvance = useCallback(async () => {
    if (expiredTokens.length === 0) return;

    for (const token of expiredTokens) {
      if (recoveringIdsRef.current.has(token.id)) continue;
      recoveringIdsRef.current.add(token.id);
      await handleStatusUpdate(token.id, 'no_show', 'Grace period expired (auto no-show recovery)');
      recoveringIdsRef.current.delete(token.id);
    }

    if (nextWaitingToken) {
      await handleCallNextFair();
    }
  }, [expiredTokens, nextWaitingToken, handleStatusUpdate, handleCallNextFair]);

  // Optional automatic no-show recovery when operator enables toggle
  useEffect(() => {
    if (!autoRecoverExpired || expiredTokens.length === 0) return;
    void handleRecoverExpiredAndAdvance();
  }, [autoRecoverExpired, expiredTokens.length, handleRecoverExpiredAndAdvance]);

  const handleToggleQueuePause = async () => {
    if (!business) return;
    setIsTogglingPause(true);
    const res = await ownerService.toggleQueuePaused(business.id, !business.queue_paused);
    setIsTogglingPause(false);

    if (res.error) {
      setErrorMessage(res.error);
      return;
    }

    if (res.data) {
      onBusinessUpdated(res.data);
    }
  };

  const handleToggleTemporaryClosure = async () => {
    if (!business) return;
    const isCurrentlyClosed = !business.supports_smartq_booking && business.queue_paused;
    setIsTogglingPause(true);
    const res = await ownerService.setOperatingStatus(business.id, {
      queue_paused: !isCurrentlyClosed,
      booking_enabled: isCurrentlyClosed,
    });
    setIsTogglingPause(false);

    if (res.error) {
      setErrorMessage(res.error);
      return;
    }

    if (res.data) {
      onBusinessUpdated(res.data);
    }
  };

  const handleSubmitReasonAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pendingReason) return;
    const defaultReason =
      pendingReason.targetStatus === 'no_show'
        ? 'Customer did not arrive within grace period'
        : 'Cancelled by operator';
    const ok = await handleStatusUpdate(
      pendingReason.tokenId,
      pendingReason.targetStatus,
      reasonInput.trim() || defaultReason
    );
    if (ok) {
      setPendingReason(null);
      setReasonInput('');
    }
  };

  const handleVerifySubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!businessId) return;
    const result = queueService.verifyTokenForBusiness(businessId, verifyInput, tokens);
    setVerifyResult(result);
  };

  const stopCameraScanner = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCameraScanner();
  }, [stopCameraScanner]);

  const handleStartCameraScan = async () => {
    setCameraError(null);
    const DetectorCtor = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => {
        detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
      };
    }).BarcodeDetector;

    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'In-browser camera QR scanning is not supported on this device. Paste the QR payload or enter the verification code manually.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      const detector = new DetectorCtor({ formats: ['qr_code'] });

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);

      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current || !businessId) return;
        try {
          const results = await detector.detect(videoRef.current);
          const raw = results[0]?.rawValue;
          if (raw) {
            setVerifyInput(raw);
            setVerifyResult(queueService.verifyTokenForBusiness(businessId, raw, tokens));
            stopCameraScanner();
            return;
          }
        } catch {
          // Ignore single frame decode error and continue scanning
        }
        window.setTimeout(() => void scanLoop(), 400);
      };

      window.setTimeout(() => void scanLoop(), 350);
    } catch {
      setCameraError('Unable to access camera. Check camera permissions or verify manually.');
      stopCameraScanner();
    }
  };

  if (!business) {
    return (
      <StatusSurface
        tone="warning"
        title="Set up your business profile first"
        description="Create your business profile, services, and counters before operating the live queue console."
        action={
          <Link
            to="/business/setup"
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            Go to Setup
          </Link>
        }
      />
    );
  }

  const activeTokens = tokens.filter((t) => isActiveTokenStatus(t.status));
  const completedTokens = tokens.filter((t) => !isActiveTokenStatus(t.status));
  const servingCount = tokens.filter((t) => t.status === 'serving').length;
  const waitingTokens = tokens.filter((t) => t.status === 'waiting');
  const waitingCount = waitingTokens.length;
  const priorityWaitingCount = waitingTokens.filter(isPriorityToken).length;
  const normalWaitingCount = waitingCount - priorityWaitingCount;

  const nextTurnClock = formatEstimatedTurnTime(ownerEtaSummary.nextWaitingTurnAt, 'en');
  const crowdLevel = getQueueCrowdLevel(waitingCount, ownerEtaSummary.availableCountersCount);
  const isTemporarilyClosed = !business.supports_smartq_booking && business.queue_paused;
  const isUnverifiedOsm = isOsmListing(business);

  return (
    <div className="space-y-6">
      {isUnverifiedOsm ? (
        <StatusSurface
          tone="warning"
          title="OpenStreetMap Directory Listing — Live Queue Disabled"
          description="Unverified OpenStreetMap listings are map-only directory entries and cannot accept or process live SmartQ customer tokens."
        />
      ) : null}
      {/* One-Handed Mobile Operator Controls Strip */}
      <section className="sq-glass-card p-4 sm:p-5 space-y-4">
        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 sm:gap-3.5 text-sm">
          <div className="sq-pastel-peach rounded-2xl p-3 sm:p-3.5 text-center sm:text-left">
            <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Now Serving</dt>
            <dd className="mt-1 text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)] truncate">
              {ownerEtaSummary.nowServingToken ?? 'None'}
            </dd>
            <p className="mt-0.5 text-[11px] text-[var(--sq-text-muted)]">
              {servingCount} active
            </p>
          </div>
          <div className="sq-pastel-teal rounded-2xl p-3 sm:p-3.5 text-center sm:text-left">
            <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Waiting</dt>
            <dd className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
              {waitingCount}
            </dd>
          </div>
          <div className="sq-pastel-ivory rounded-2xl p-3 sm:p-3.5 text-center sm:text-left">
            <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Crowd Level</dt>
            <dd
              className={`mt-1 text-xl sm:text-2xl font-extrabold ${
                crowdLevel.level === 'quiet'
                  ? 'text-[var(--sq-success-text)]'
                  : crowdLevel.level === 'moderate'
                    ? 'text-[var(--sq-warn-text)]'
                    : 'text-[var(--sq-danger-text)]'
              }`}
            >
              {crowdLevel.label}
            </dd>
          </div>
          <div className="sq-pastel-lavender rounded-2xl p-3 sm:p-3.5 text-center sm:text-left">
            <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Est. Next Wait</dt>
            <dd className="mt-1 text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
              {ownerEtaSummary.availability === 'paused'
                ? 'Paused'
                : ownerEtaSummary.availability === 'no_active_counters'
                  ? 'No Counter'
                  : ownerEtaSummary.nextWaitingWaitMinutes !== null
                    ? formatCompactEtaDuration(ownerEtaSummary.nextWaitingWaitMinutes, 'en')
                    : '—'}
            </dd>
            {nextTurnClock ? (
              <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[var(--sq-text-muted)]">
                ~{nextTurnClock}
              </p>
            ) : null}
          </div>
          <div className="sq-pastel-blush rounded-2xl p-3 sm:p-3.5 text-center sm:text-left col-span-2 sm:col-span-1">
            <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Grace Timer</dt>
            <dd className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
              {business.no_show_grace_minutes}m
            </dd>
          </div>
        </dl>

        <div className="sq-glass-subtle px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text)]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <HeartHandshake className="h-3.5 w-3.5 text-[var(--sq-accent-2)] shrink-0" aria-hidden="true" />
            <span className="font-semibold text-[var(--sq-text-strong)]">
              Senior Priority: {priorityWaitingCount} · Normal: {normalWaitingCount}
            </span>
            <span className="text-[var(--sq-text-muted)]">
              · {describeFairSchedulingPolicy(priorityPolicy, 'en')}
            </span>
          </div>
          <Link
            to="/business/setup"
            className="font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap"
          >
            Edit Policy
          </Link>
        </div>

        <p className="text-xs text-[var(--sq-text-muted)]">
          {ownerEtaSummary.availableCountersCount} active counter
          {ownerEtaSummary.availableCountersCount === 1 ? '' : 's'}
          {' · '}
          {ownerEtaSummary.durationSource === 'historical_service' ||
          ownerEtaSummary.durationSource === 'historical_business'
            ? `Observed pace ~${ownerEtaSummary.averageServiceMinutes} min/turn (${ownerEtaSummary.historicalSampleCount} completed)`
            : `Service pace ~${ownerEtaSummary.averageServiceMinutes} min/turn`}
          {ownerEtaSummary.lastWaitingWaitMinutes !== null && waitingCount > 1
            ? ` · Queue tail ~${ownerEtaSummary.lastWaitingWaitMinutes} min`
            : ''}
          {' · '}Estimates only
        </p>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={!nextWaitingToken || busyTokenId !== null || isUnverifiedOsm}
            onClick={() => void handleCallNextFair()}
            className="sq-btn-primary inline-flex min-h-[48px] w-full sm:w-auto flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50 whitespace-nowrap"
          >
            <Volume2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {nextWaitingToken
                ? `Call Next (${nextWaitingToken.display_token}${
                    isPriorityToken(nextWaitingToken) ? ' · Priority' : ''
                  })`
                : 'No Waiting Tokens'}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleToggleQueuePause()}
              disabled={isTogglingPause}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                business.queue_paused
                  ? 'border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] text-[var(--sq-success-text)] hover:opacity-90'
                  : 'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)] hover:opacity-90'
              }`}
            >
              {business.queue_paused ? (
                <>
                  <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Resume Queue</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Pause Queue</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleTemporaryClosure()}
              disabled={isTogglingPause}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                isTemporarilyClosed
                  ? 'border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] text-[var(--sq-success-text)]'
                  : 'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]'
              }`}
            >
              <span>{isTemporarilyClosed ? 'Reopen Shop' : 'Temp. Close Shop'}</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchTodayQueue()}
              disabled={isLoading}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </section>

      {realtimeDisconnected ? (
        <div
          role="status"
          className="rounded-2xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--sq-warn-text)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Live queue updates were temporarily interrupted. Tap Refresh to sync queue and ETA.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void fetchTodayQueue()}
            className="sq-btn-secondary min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Refresh
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <StatusSurface tone="error" title="Queue operation error" description={errorMessage} />
      ) : null}

      {/* Expired no_show_deadline Detection & Recovery Bar */}
      {expiredTokens.length > 0 ? (
        <section className="rounded-3xl border border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-[var(--sq-danger-text)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[var(--sq-danger-text)]">
                {expiredTokens.length} called token{expiredTokens.length === 1 ? '' : 's'} passed
                no-show deadline
              </h3>
              <p className="text-xs text-[var(--sq-danger-text)] opacity-90">
                Expired:{' '}
                <span className="font-mono font-bold">
                  {expiredTokens.map((t) => t.display_token).join(', ')}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRecoverExpiredAndAdvance()}
            className="sq-btn-danger inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Mark No-Show &amp; Advance Queue
          </button>
        </section>
      ) : null}

      <div className="sq-glass-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text)]">
        <label className="inline-flex min-h-[36px] items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={autoRecoverExpired}
            onChange={(e) => setAutoRecoverExpired(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent)]"
          />
          <span className="font-medium">
            Automatically mark expired no-show deadlines and call next waiting token
          </span>
        </label>
        <span className="font-mono font-semibold tabular-nums text-[var(--sq-accent)]">
          Today&apos;s tokens: {tokens.length}
        </span>
      </div>

      {/* Token QR Scanner / Manual Secret Verifier */}
      <section className="sq-glass-card p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
              Verify Customer Token QR / Secret
            </h2>
          </div>

          <button
            type="button"
            onClick={() => (cameraActive ? stopCameraScanner() : void handleStartCameraScan())}
            className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Camera className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
            <span>{cameraActive ? 'Stop Camera' : 'Scan with Camera'}</span>
          </button>
        </div>

        {cameraActive ? (
          <div className="rounded-2xl border border-[var(--sq-border)] overflow-hidden bg-[var(--sq-cta-bg)] max-w-sm">
            <video ref={videoRef} className="w-full h-48 object-cover" muted playsInline />
          </div>
        ) : null}

        {cameraError ? (
          <p className="text-xs font-medium text-[var(--sq-warn-text)]">{cameraError}</p>
        ) : null}

        <form onSubmit={handleVerifySubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="operator-qr-verify" className="sr-only">
            Paste Token QR payload or enter verification secret
          </label>
          <input
            id="operator-qr-verify"
            type="text"
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            placeholder="Scan QR payload JSON or enter manual verification secret..."
            className="sq-input flex-1 min-h-[44px] px-3.5 py-2 font-mono text-xs"
          />
          <button
            type="submit"
            className="sq-btn-primary min-h-[44px] rounded-xl px-5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            Verify Token
          </button>
        </form>

        {verifyResult ? (
          <div
            className={`rounded-2xl border p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs ${
              verifyResult.matched
                ? 'border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] text-[var(--sq-success-text)]'
                : 'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              {verifyResult.matched ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{verifyResult.message}</span>
            </div>

            {verifyResult.matched &&
            verifyResult.token &&
            (verifyResult.token.status === 'called' ||
              verifyResult.token.status === 'recalled' ||
              verifyResult.token.status === 'waiting') ? (
              <button
                type="button"
                onClick={() =>
                  verifyResult.token &&
                  void handleStatusUpdate(verifyResult.token.id, 'serving')
                }
                className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Start Serving {verifyResult.token.display_token}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Inline Reason Prompt for No-Show / Cancel */}
      {pendingReason ? (
        <section className="sq-glass-card border-2 border-[var(--sq-accent)] p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
            {pendingReason.targetStatus === 'no_show'
              ? `Mark ${pendingReason.displayToken} as No-Show`
              : `Cancel Token ${pendingReason.displayToken}`}
          </h3>
          <form onSubmit={handleSubmitReasonAction} className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder={
                pendingReason.targetStatus === 'no_show'
                  ? 'Reason (e.g. Did not respond after recall)'
                  : 'Reason (e.g. Customer requested cancellation)'
              }
              className="sq-input flex-1 min-h-[44px] px-3.5 py-2 text-sm"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={busyTokenId === pendingReason.tokenId}
                className="sq-btn-danger min-h-[44px] flex-1 sm:flex-none rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingReason(null);
                  setReasonInput('');
                }}
                className="sq-btn-secondary min-h-[44px] flex-1 sm:flex-none rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Dismiss
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* Active Queue List — Fast One-Handed Mobile Cards */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border)]">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            Live Queue (Active Tokens Today)
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Sorted by priority and token number with live Supabase Realtime sync.
          </p>
        </div>

        {isLoading ? (
          <div className="p-5 space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 rounded-2xl bg-[var(--sq-surface-muted)] animate-pulse" />
            ))}
          </div>
        ) : activeTokens.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[var(--sq-text-muted)]">
            No active tokens in today&apos;s queue right now.
          </p>
        ) : (
          <div className="divide-y divide-[var(--sq-border)]">
            {activeTokens.map((token) => {
              const meta = TOKEN_STATUS_META[token.status];
              const expired =
                (token.status === 'called' || token.status === 'recalled') &&
                isDeadlineExpired(token.no_show_deadline, nowMs);
              const deadlineLabel = formatRemainingDeadline(token.no_show_deadline, nowMs);
              const isBusy = busyTokenId === token.id;
              const waitingEta =
                token.status === 'waiting'
                  ? calculateSmartTokenEta({
                      targetToken: token,
                      businessTokens: tokens,
                      counters,
                      serviceDurationsById: serviceDurationMap,
                      queuePaused: Boolean(business.queue_paused),
                      priorityPolicy,
                      nowMs,
                    })
                  : null;
              const waitingTurnClock = waitingEta
                ? formatEstimatedTurnTime(waitingEta.estimatedTurnAt, 'en')
                : null;

              return (
                <div
                  key={token.id}
                  className={`p-4 sm:px-5 flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between transition-colors ${
                    expired
                      ? 'bg-[var(--sq-danger-bg)]'
                      : token.status === 'serving'
                        ? 'bg-[var(--sq-success-bg)]'
                        : isPriorityToken(token) && token.status === 'waiting'
                          ? 'bg-[var(--sq-pastel-lavender)]/45'
                          : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="text-xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                        {token.display_token}
                      </span>
                      <span className={`text-xs font-bold ${meta.textClass}`}>
                        {meta.label}
                      </span>
                      {isPriorityToken(token) ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--sq-accent-2)]">
                          <HeartHandshake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Senior Priority</span>
                        </span>
                      ) : null}
                      {waitingEta &&
                      waitingEta.availability === 'estimated' &&
                      waitingEta.estimatedWaitMinutes !== null ? (
                        <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                          · Est. {formatCompactEtaDuration(waitingEta.estimatedWaitMinutes, 'en')}
                          {waitingTurnClock ? ` (~${waitingTurnClock})` : ''}
                        </span>
                      ) : null}
                      {deadlineLabel &&
                      (token.status === 'called' || token.status === 'recalled') ? (
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            expired
                              ? 'text-[var(--sq-danger-text)] font-bold'
                              : 'text-[var(--sq-warn-text)] font-semibold'
                          }`}
                        >
                          · {deadlineLabel}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-[var(--sq-text-muted)]">
                      {[
                        token.service_name,
                        token.counter_name,
                        token.source === 'shop_qr' ? 'Shop QR' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Standard Queue'}
                    </p>
                  </div>

                  {/* Thumb-Friendly 44px+ Action Grid on Mobile */}
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center shrink-0">
                    {token.status === 'waiting' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusUpdate(token.id, 'called')}
                        className="sq-btn-primary min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                      >
                        Call
                      </button>
                    ) : null}

                    {token.status === 'called' || token.status === 'recalled' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusUpdate(token.id, 'recalled')}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--sq-warn-text)] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Recall</span>
                      </button>
                    ) : null}

                    {token.status === 'waiting' ||
                    token.status === 'called' ||
                    token.status === 'recalled' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusUpdate(token.id, 'serving')}
                        className="sq-btn-success min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold active:scale-[0.98] transition-all disabled:opacity-50 whitespace-nowrap"
                      >
                        Start Serving
                      </button>
                    ) : null}

                    {token.status === 'serving' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusUpdate(token.id, 'completed')}
                        className="sq-btn-success min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold active:scale-[0.98] transition-all disabled:opacity-50 whitespace-nowrap"
                      >
                        Complete
                      </button>
                    ) : null}

                    {token.status === 'called' || token.status === 'recalled' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setPendingReason({
                            tokenId: token.id,
                            displayToken: token.display_token,
                            targetStatus: 'no_show',
                          });
                          setReasonInput('');
                        }}
                        className="min-h-[44px] rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--sq-danger-text)] hover:bg-[var(--sq-danger-bg)] disabled:opacity-50 whitespace-nowrap"
                      >
                        No-Show
                      </button>
                    ) : null}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setPendingReason({
                          tokenId: token.id,
                          displayToken: token.display_token,
                          targetStatus: 'cancelled',
                        });
                        setReasonInput('');
                      }}
                      className="sq-btn-secondary min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed / Closed Tokens Today */}
      {completedTokens.length > 0 ? (
        <section className="sq-glass-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sq-border)]">
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Closed Tokens Today</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                  <th className="py-3 px-5">Token</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sq-border)]">
                {completedTokens.map((token) => (
                  <tr key={token.id}>
                    <td className="py-3.5 px-5 font-mono tabular-nums font-bold text-[var(--sq-text-strong)] whitespace-nowrap">
                      {token.display_token}
                    </td>
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${TOKEN_STATUS_META[token.status].textClass}`}
                      >
                        {TOKEN_STATUS_META[token.status].label}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-xs text-[var(--sq-text-muted)]">
                      {token.status_reason ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
