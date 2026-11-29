import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Headphones,
  HeartHandshake,
  Play,
  RefreshCw,
  RotateCcw,
  UserX,
  Users,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import {
  calculateBusinessQueueEtaSummary,
  calculateSmartTokenEta,
  formatCompactEtaDuration,
  formatEstimatedTurnTime,
} from '../../lib/eta';
import {
  DEFAULT_PRIORITY_RATIO,
  buildFairWaitingOrder,
  clampPriorityRatio,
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
  queueService,
  realtimeService,
  staffService,
  type BusinessCounterItem,
  type QueueTokenRecord,
  type StaffCounterAssignment,
  type StaffTokenActionParams,
} from '../../services';

type RealtimeHealthState = 'idle' | 'connecting' | 'connected' | 'error';

interface PendingNoShowAction {
  token: QueueTokenRecord;
}

export function StaffWorkspacePage() {
  const { user, profile } = useAuth();

  const [assignments, setAssignments] = useState<StaffCounterAssignment[]>([]);
  const [selectedCounterId, setSelectedCounterId] = useState<string | null>(null);
  const [tokens, setTokens] = useState<QueueTokenRecord[]>([]);
  const [businessCounters, setBusinessCounters] = useState<BusinessCounterItem[]>([]);
  const [serviceDurationsById, setServiceDurationsById] = useState<Record<string, number | null>>(
    {}
  );

  const [isLoadingAssignment, setIsLoadingAssignment] = useState(true);
  const [isLoadingQueue, setIsLoadingQueue] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [busyTokenId, setBusyTokenId] = useState<string | null>(null);

  const [pendingNoShow, setPendingNoShow] = useState<PendingNoShowAction | null>(null);
  const [noShowReason, setNoShowReason] = useState('');

  const [realtimeState, setRealtimeState] = useState<RealtimeHealthState>('idle');
  const [realtimeErrorNote, setRealtimeErrorNote] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const queueDebounceRef = useRef<number | null>(null);

  const loadAssignments = useCallback(async () => {
    if (!isSupabaseConfigured || !user?.id) {
      setAssignments([]);
      setIsLoadingAssignment(false);
      return;
    }

    setIsLoadingAssignment(true);
    const res = await staffService.getAssignedCounters();
    if (!res.connected) {
      setAssignments([]);
      setAssignmentError(null);
      setIsLoadingAssignment(false);
      return;
    }

    if (res.error) {
      setAssignmentError(res.error);
      setAssignments([]);
      setIsLoadingAssignment(false);
      return;
    }

    const list = res.data ?? [];
    setAssignments(list);
    setSelectedCounterId((prev) =>
      prev && list.some((a) => a.counter.id === prev) ? prev : list[0]?.counter.id ?? null
    );
    setAssignmentError(null);
    setIsLoadingAssignment(false);
  }, [user?.id]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const activeAssignment = useMemo(
    () => assignments.find((a) => a.counter.id === selectedCounterId) ?? assignments[0] ?? null,
    [assignments, selectedCounterId]
  );

  const assignedBusinessId = activeAssignment?.counter.business_id ?? null;
  const assignedCounterId = activeAssignment?.counter.id ?? null;

  const loadQueue = useCallback(async () => {
    if (!assignedBusinessId) {
      setTokens([]);
      setBusinessCounters([]);
      setServiceDurationsById({});
      setIsLoadingQueue(false);
      return;
    }

    setIsLoadingQueue(true);
    const res = await queueService.getBusinessQueueSnapshot(assignedBusinessId);
    if (!res.connected) {
      setTokens([]);
      setBusinessCounters([]);
      setServiceDurationsById({});
      setIsLoadingQueue(false);
      return;
    }

    if (res.error || !res.data) {
      setQueueError(res.error ?? 'Could not load queue snapshot.');
      setIsLoadingQueue(false);
      return;
    }

    setTokens(res.data.tokens);
    setBusinessCounters(res.data.counters);
    setServiceDurationsById(res.data.serviceDurationsById);
    setQueueError(null);
    setIsLoadingQueue(false);
  }, [assignedBusinessId]);

  const scheduleQueueReload = useCallback(() => {
    if (queueDebounceRef.current !== null) {
      window.clearTimeout(queueDebounceRef.current);
    }
    queueDebounceRef.current = window.setTimeout(() => {
      queueDebounceRef.current = null;
      void loadQueue();
    }, 350);
  }, [loadQueue]);

  useEffect(() => {
    void loadQueue();
    return () => {
      if (queueDebounceRef.current !== null) {
        window.clearTimeout(queueDebounceRef.current);
      }
    };
  }, [loadQueue]);

  // Realtime subscription to assigned business queue_tokens, counters, and business queue_paused
  useEffect(() => {
    if (!isSupabaseConfigured || !assignedBusinessId || !assignedCounterId) {
      setRealtimeState('idle');
      return;
    }

    setRealtimeState('connecting');
    setRealtimeErrorNote(null);

    const queueSub = realtimeService.subscribeToTableChanges({
      channelName: `staff-queue-${assignedBusinessId}-${assignedCounterId}`,
      table: 'queue_tokens',
      event: '*',
      filter: `business_id=eq.${assignedBusinessId}`,
      onChange: () => {
        scheduleQueueReload();
      },
      onStatusChange: (status, err) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeState('connected');
          setRealtimeErrorNote(null);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeState('error');
          setRealtimeErrorNote(
            err?.message ||
              'Live queue updates were interrupted. Use Refresh to stay in sync.'
          );
        } else if (status === 'CLOSED') {
          setRealtimeState('idle');
        }
      },
    });

    const counterSub = realtimeService.subscribeToTableChanges({
      channelName: `staff-counters-${assignedBusinessId}`,
      table: 'counters',
      event: '*',
      filter: `business_id=eq.${assignedBusinessId}`,
      onChange: (payload) => {
        const changedId =
          typeof (payload.new as Record<string, unknown> | null)?.id === 'string'
            ? ((payload.new as Record<string, unknown>).id as string)
            : typeof (payload.old as Record<string, unknown> | null)?.id === 'string'
              ? ((payload.old as Record<string, unknown>).id as string)
              : null;
        if (changedId === assignedCounterId) {
          void loadAssignments();
        }
        scheduleQueueReload();
      },
    });

    const businessSub = realtimeService.subscribeToTableChanges({
      channelName: `staff-business-${assignedBusinessId}`,
      table: 'businesses',
      event: 'UPDATE',
      filter: `id=eq.${assignedBusinessId}`,
      onChange: (payload) => {
        const updated = payload.new as Record<string, unknown> | null;
        if (!updated) return;
        const paused = Boolean(updated.queue_paused);
        setAssignments((prev) =>
          prev.map((item) =>
            item.business && item.business.id === assignedBusinessId
              ? {
                  ...item,
                  business: {
                    ...item.business,
                    queue_paused: paused,
                    priority_enabled:
                      typeof updated.priority_enabled === 'boolean'
                        ? updated.priority_enabled
                        : item.business.priority_enabled,
                    priority_ratio:
                      typeof updated.priority_ratio === 'number'
                        ? clampPriorityRatio(updated.priority_ratio)
                        : item.business.priority_ratio ?? DEFAULT_PRIORITY_RATIO,
                    consecutive_priority_served:
                      typeof updated.consecutive_priority_served === 'number'
                        ? Math.max(0, Math.floor(updated.consecutive_priority_served))
                        : item.business.consecutive_priority_served,
                  },
                }
              : item
          )
        );
      },
    });

    return () => {
      void realtimeService.unsubscribeChannel(queueSub.channel);
      void realtimeService.unsubscribeChannel(counterSub.channel);
      void realtimeService.unsubscribeChannel(businessSub.channel);
    };
  }, [assignedBusinessId, assignedCounterId, scheduleQueueReload, loadAssignments]);

  // 1-second timer to keep no-show grace countdowns accurate
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Scope tokens strictly to the assigned business and counter (unassigned or this counter only)
  const scopedTokens = useMemo(() => {
    if (!activeAssignment) return [];
    return tokens.filter((token) =>
      staffService.isTokenEligibleForCounter(token, activeAssignment.counter)
    );
  }, [tokens, activeAssignment]);

  const otherCounterActiveCount = useMemo(() => {
    if (!activeAssignment) return 0;
    return tokens.filter(
      (t) =>
        isActiveTokenStatus(t.status) &&
        !staffService.isTokenEligibleForCounter(t, activeAssignment.counter)
    ).length;
  }, [tokens, activeAssignment]);

  // Currently serving token(s) at this counter
  const servingTokens = useMemo(
    () => scopedTokens.filter((t) => t.status === 'serving'),
    [scopedTokens]
  );

  // Called / recalled tokens awaiting arrival at this counter
  const calledTokens = useMemo(
    () => scopedTokens.filter((t) => t.status === 'called' || t.status === 'recalled'),
    [scopedTokens]
  );

  const priorityPolicy = useMemo(
    () =>
      normalizePriorityPolicy(
        activeAssignment?.business
          ? {
              priorityEnabled: activeAssignment.business.priority_enabled,
              priorityRatio: activeAssignment.business.priority_ratio,
              consecutivePriorityServed: activeAssignment.business.consecutive_priority_served,
            }
          : null
      ),
    [activeAssignment?.business]
  );

  // Eligible waiting queue ordered by fair priority scheduling
  const waitingQueue = useMemo(
    () =>
      buildFairWaitingOrder(
        scopedTokens.filter((t) => t.status === 'waiting'),
        priorityPolicy
      ),
    [scopedTokens, priorityPolicy]
  );

  const priorityWaitingTokens = useMemo(
    () => waitingQueue.filter(isPriorityToken),
    [waitingQueue]
  );

  const normalWaitingTokens = useMemo(
    () => waitingQueue.filter((t) => !isPriorityToken(t)),
    [waitingQueue]
  );

  // Closed tokens handled at this counter today
  const closedTokens = useMemo(
    () => scopedTokens.filter((t) => !isActiveTokenStatus(t.status)),
    [scopedTokens]
  );

  const primarySpotlightToken = servingTokens[0] ?? calledTokens[0] ?? null;
  const secondaryActiveTokens = useMemo(() => {
    if (!primarySpotlightToken) return [];
    return [...servingTokens, ...calledTokens].filter((t) => t.id !== primarySpotlightToken.id);
  }, [servingTokens, calledTokens, primarySpotlightToken]);

  const nextWaitingToken = useMemo(
    () => pickNextFairWaitingToken(waitingQueue, priorityPolicy).token,
    [waitingQueue, priorityPolicy]
  );

  const serviceDurationMap = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const [id, dur] of Object.entries(serviceDurationsById)) {
      map.set(id, dur);
    }
    return map;
  }, [serviceDurationsById]);

  const effectiveCounters = useMemo(() => {
    if (businessCounters.length > 0) return businessCounters;
    return activeAssignment ? [activeAssignment.counter] : [];
  }, [businessCounters, activeAssignment]);

  const queuePaused = Boolean(activeAssignment?.business?.queue_paused);

  const etaSummary = useMemo(
    () =>
      calculateBusinessQueueEtaSummary({
        tokens: scopedTokens,
        counters: effectiveCounters,
        serviceDurationsById: serviceDurationMap,
        queuePaused,
        priorityPolicy,
        nowMs,
      }),
    [scopedTokens, effectiveCounters, serviceDurationMap, queuePaused, priorityPolicy, nowMs]
  );

  const estimatedNextWaitMinutes = etaSummary.nextWaitingWaitMinutes;
  const estimatedNextTurnTime = formatEstimatedTurnTime(etaSummary.nextWaitingTurnAt, 'en');

  const runTokenAction = useCallback(
    async (
      token: QueueTokenRecord,
      newStatus: StaffTokenActionParams['newStatus'],
      reason?: string | null
    ) => {
      if (!activeAssignment) return false;
      setActionError(null);
      setActionFeedback(null);
      setBusyTokenId(token.id);

      const res = await staffService.performTokenAction({
        assignment: activeAssignment,
        token,
        newStatus,
        reason: reason ?? null,
      });

      setBusyTokenId(null);

      if (res.error) {
        setActionError(res.error);
        return false;
      }

      const statusLabel = TOKEN_STATUS_META[newStatus].label;
      setActionFeedback(`Token ${token.display_token} updated to ${statusLabel}.`);
      await loadQueue();
      return true;
    },
    [activeAssignment, loadQueue]
  );

  const runCallNextFair = useCallback(async () => {
    if (!activeAssignment || !nextWaitingToken) return;
    setActionError(null);
    setActionFeedback(null);
    setBusyTokenId(nextWaitingToken.id);

    const res = await staffService.callNextEligibleToken({
      assignment: activeAssignment,
      fallbackToken: nextWaitingToken,
    });

    setBusyTokenId(null);

    if (res.error) {
      setActionError(res.error);
      return;
    }

    const calledDisplay = res.data?.display_token ?? nextWaitingToken.display_token;
    const isPrio = res.data ? isPriorityToken(res.data) : isPriorityToken(nextWaitingToken);
    setActionFeedback(
      `Called ${calledDisplay}${isPrio ? ' (Senior Priority)' : ''} to ${activeAssignment.counter.name}.`
    );
    await Promise.all([loadAssignments(), loadQueue()]);
  }, [activeAssignment, nextWaitingToken, loadAssignments, loadQueue]);

  const handleConfirmNoShow = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pendingNoShow) return;
    const ok = await runTokenAction(
      pendingNoShow.token,
      'no_show',
      noShowReason.trim() || 'Customer did not arrive at counter'
    );
    if (ok) {
      setPendingNoShow(null);
      setNoShowReason('');
    }
  };

  const handleManualRefresh = async () => {
    setActionError(null);
    await Promise.all([loadAssignments(), loadQueue()]);
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Staff / Operator Workspace"
          description="Live counter queue operations for assigned SmartQ staff."
        />
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Staff counter assignment and real-time queue operations require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff / Operator Workspace"
        description={
          activeAssignment?.business
            ? `${activeAssignment.business.name}${
                activeAssignment.business.locality ? ` · ${activeAssignment.business.locality}` : ''
              }`
            : `Signed in as ${profile?.full_name || user?.email || 'Staff Operator'}`
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {assignments.length > 1 ? (
              <div>
                <label htmlFor="staff-counter-select" className="sr-only">
                  Select assigned counter
                </label>
                <select
                  id="staff-counter-select"
                  value={activeAssignment?.counter.id ?? ''}
                  onChange={(e) => setSelectedCounterId(e.target.value)}
                  className="sq-input min-h-[44px] px-3.5 py-2 text-sm font-medium max-w-full"
                >
                  {assignments.map((item) => (
                    <option key={item.counter.id} value={item.counter.id}>
                      {item.counter.name}
                      {item.counter.counter_number ? ` (#${item.counter.counter_number})` : ''}
                      {!item.counter.is_active ? ' (Inactive)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={isLoadingAssignment || isLoadingQueue}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-4 w-4 text-[var(--sq-accent)] ${
                  isLoadingAssignment || isLoadingQueue ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {assignmentError ? (
        <StatusSurface
          tone="error"
          title="Unable to load counter assignment"
          description={assignmentError}
        />
      ) : null}

      {isLoadingAssignment ? (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="sq-glass-card h-28 animate-pulse" />
          <div className="sq-glass-card h-52 animate-pulse" />
          <p className="text-sm text-[var(--sq-text-muted)]">
            Loading your assigned counter and live queue...
          </p>
        </div>
      ) : !activeAssignment ? (
        <StatusSurface
          tone="warning"
          title="No counter assigned yet"
          description="Your staff account is active, but no counter in public.counters currently has your user ID assigned as operator_id. Ask your business owner or admin to assign you to a counter."
          meta={`Operator ID: ${user?.id ?? 'unavailable'}`}
        />
      ) : (
        <>
          {/* Assigned Business & Counter Summary Card */}
          <section className="sq-glass-card p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <div className="sq-pastel-lavender inline-flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--sq-accent-2)] shrink-0">
                <Headphones className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
                    {activeAssignment.counter.name}
                    {activeAssignment.counter.counter_number
                      ? ` (#${activeAssignment.counter.counter_number})`
                      : ''}
                  </h2>
                  <span
                    className={`text-xs font-bold ${
                      activeAssignment.counter.is_active
                        ? 'text-[var(--sq-success-text)]'
                        : 'text-[var(--sq-warn-text)]'
                    }`}
                  >
                    · {activeAssignment.counter.is_active ? 'Counter Active' : 'Counter Inactive'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] flex items-center gap-1.5 min-w-0">
                  <Building2 className="h-3.5 w-3.5 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {activeAssignment.business?.name ?? 'Assigned Business'}
                    {activeAssignment.business?.locality
                      ? ` · ${activeAssignment.business.locality}`
                      : ''}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold shrink-0">
              {activeAssignment.business ? (
                <span
                  className={
                    activeAssignment.business.queue_paused
                      ? 'text-[var(--sq-warn-text)]'
                      : 'text-[var(--sq-success-text)]'
                  }
                >
                  {activeAssignment.business.queue_paused ? 'Queue Paused' : 'Queue Open'}
                </span>
              ) : null}
              <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                ·
              </span>
              <span
                className={
                  realtimeState === 'connected'
                    ? 'text-[var(--sq-success-text)]'
                    : realtimeState === 'error'
                      ? 'text-[var(--sq-danger-text)]'
                      : 'text-[var(--sq-text-muted)]'
                }
              >
                {realtimeState === 'connected'
                  ? 'Live Sync On'
                  : realtimeState === 'error'
                    ? 'Live Sync Interrupted'
                    : 'Connecting Live Sync...'}
              </span>
            </div>
          </section>

          {!activeAssignment.counter.is_active ? (
            <StatusSurface
              tone="warning"
              title="Assigned counter is currently inactive"
              description="Token actions are disabled while this counter's is_active flag is false. Ask the business owner to activate this counter to resume serving."
            />
          ) : null}

          {realtimeState === 'error' && realtimeErrorNote ? (
            <div
              role="status"
              className="rounded-2xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--sq-warn-text)]"
            >
              <div className="flex items-center gap-2 font-medium">
                <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{realtimeErrorNote}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleManualRefresh()}
                className="sq-btn-secondary min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Sync Now
              </button>
            </div>
          ) : null}

          {queueError ? (
            <StatusSurface tone="error" title="Could not load today's queue" description={queueError} />
          ) : null}

          {actionError ? (
            <StatusSurface tone="error" title="Token action failed" description={actionError} />
          ) : null}

          {actionFeedback ? (
            <div
              role="status"
              className="rounded-2xl border border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] px-4 py-3 flex items-center gap-2 text-sm font-medium text-[var(--sq-success-text)]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{actionFeedback}</span>
            </div>
          ) : null}

          {/* Primary Spotlight: Currently Serving / Called Token */}
          <section className="sq-wellness-surface rounded-3xl border p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--sq-text-muted)]">
                {primarySpotlightToken?.status === 'serving'
                  ? 'Currently Serving'
                  : primarySpotlightToken
                    ? 'Called to Counter'
                    : 'Counter Ready'}
              </h2>
              {primarySpotlightToken ? (
                <span
                  className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    TOKEN_STATUS_META[primarySpotlightToken.status].bgClass
                  } ${TOKEN_STATUS_META[primarySpotlightToken.status].textClass}`}
                >
                  {TOKEN_STATUS_META[primarySpotlightToken.status].label}
                </span>
              ) : null}
            </div>

            {primarySpotlightToken ? (
              <div className="space-y-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-4xl sm:text-5xl font-extrabold font-mono tabular-nums tracking-tight text-[var(--sq-text-strong)]">
                      {primarySpotlightToken.display_token}
                    </p>
                    <p className="mt-1.5 text-sm text-[var(--sq-text-muted)]">
                      {[
                        primarySpotlightToken.service_name || 'Standard Queue',
                        isPriorityToken(primarySpotlightToken) ? 'Senior Priority' : null,
                        primarySpotlightToken.source === 'shop_qr' ? 'Shop QR' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  {(primarySpotlightToken.status === 'called' ||
                    primarySpotlightToken.status === 'recalled') &&
                  primarySpotlightToken.no_show_deadline ? (
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-mono font-bold tabular-nums ${
                        isDeadlineExpired(primarySpotlightToken.no_show_deadline, nowMs)
                          ? 'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]'
                          : 'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)]'
                      }`}
                    >
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {formatRemainingDeadline(primarySpotlightToken.no_show_deadline, nowMs)}
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Large Mobile-First Operator Controls */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap">
                  {primarySpotlightToken.status === 'serving' ? (
                    <button
                      type="button"
                      disabled={
                        !activeAssignment.counter.is_active ||
                        busyTokenId === primarySpotlightToken.id
                      }
                      onClick={() => void runTokenAction(primarySpotlightToken, 'completed')}
                      className="sq-btn-success inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold active:scale-[0.99] transition-all disabled:opacity-50 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>
                        {busyTokenId === primarySpotlightToken.id
                          ? 'Updating...'
                          : `Complete ${primarySpotlightToken.display_token}`}
                      </span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={
                          !activeAssignment.counter.is_active ||
                          busyTokenId === primarySpotlightToken.id
                        }
                        onClick={() => void runTokenAction(primarySpotlightToken, 'serving')}
                        className="sq-btn-success inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold active:scale-[0.99] transition-all disabled:opacity-50 whitespace-nowrap"
                      >
                        <Play className="h-5 w-5 shrink-0" aria-hidden="true" />
                        <span>Mark Serving</span>
                      </button>

                      <button
                        type="button"
                        disabled={
                          !activeAssignment.counter.is_active ||
                          busyTokenId === primarySpotlightToken.id
                        }
                        onClick={() => void runTokenAction(primarySpotlightToken, 'recalled')}
                        className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-5 py-3 text-sm font-bold text-[var(--sq-warn-text)] hover:opacity-90 transition-all disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Recall Token</span>
                      </button>

                      <button
                        type="button"
                        disabled={
                          !activeAssignment.counter.is_active ||
                          busyTokenId === primarySpotlightToken.id
                        }
                        onClick={() => {
                          setPendingNoShow({ token: primarySpotlightToken });
                          setNoShowReason('');
                        }}
                        className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-surface)] px-5 py-3 text-sm font-bold text-[var(--sq-danger-text)] hover:bg-[var(--sq-danger-bg)] transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserX className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Mark No-Show</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[var(--sq-text-muted)]">
                  No token is currently serving or called at{' '}
                  <span className="font-semibold text-[var(--sq-text-strong)]">
                    {activeAssignment.counter.name}
                  </span>
                  .
                </p>

                <button
                  type="button"
                  disabled={
                    !activeAssignment.counter.is_active ||
                    !nextWaitingToken ||
                    busyTokenId !== null
                  }
                  onClick={() => void runCallNextFair()}
                  className="sq-btn-primary inline-flex min-h-[52px] w-full sm:w-auto items-center justify-center gap-2.5 rounded-xl px-6 py-3 text-base font-bold disabled:opacity-50 whitespace-nowrap"
                >
                  <Volume2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>
                    {nextWaitingToken
                      ? `Call Next Token (${nextWaitingToken.display_token}${
                          isPriorityToken(nextWaitingToken) ? ' · Priority' : ''
                        })`
                      : 'No Waiting Tokens'}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* Key Queue Metrics Strip */}
          <dl className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <div className="sq-pastel-teal rounded-3xl p-3.5 sm:p-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Waiting Queue</dt>
              <dd className="mt-1 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
                {waitingQueue.length}
              </dd>
            </div>

            <div className="sq-pastel-lavender rounded-3xl p-3.5 sm:p-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Next Token</dt>
              <dd className="mt-1 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {nextWaitingToken ? nextWaitingToken.display_token : '—'}
              </dd>
            </div>

            <div className="sq-pastel-peach rounded-3xl p-3.5 sm:p-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Est. Next Wait</dt>
              <dd className="mt-1 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)]">
                {etaSummary.availability === 'paused'
                  ? 'Paused'
                  : etaSummary.availability === 'no_active_counters'
                    ? 'Inactive'
                    : estimatedNextWaitMinutes !== null
                      ? formatCompactEtaDuration(estimatedNextWaitMinutes, 'en') ??
                        `~${estimatedNextWaitMinutes}m`
                      : '—'}
              </dd>
              {estimatedNextTurnTime ? (
                <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[var(--sq-text-muted)]">
                  Est. ~{estimatedNextTurnTime}
                </p>
              ) : null}
            </div>
          </dl>

          <div className="sq-glass-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text)]">
            <div className="flex items-center gap-2 min-w-0">
              <HeartHandshake className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0" aria-hidden="true" />
              <span className="font-semibold text-[var(--sq-text-strong)]">
                Priority Policy (Read-only):
              </span>
              <span className="text-[var(--sq-text-muted)]">
                {describeFairSchedulingPolicy(priorityPolicy, 'en')}
              </span>
            </div>
            <span className="font-mono font-semibold tabular-nums text-[var(--sq-accent-2)] shrink-0">
              Priority: {priorityWaitingTokens.length} · Normal: {normalWaitingTokens.length}
            </span>
          </div>

          <p className="text-xs text-[var(--sq-text-muted)] px-1">
            {etaSummary.durationSource === 'historical_service' ||
            etaSummary.durationSource === 'historical_business'
              ? `Live pace: ~${etaSummary.averageServiceMinutes} min/turn (${etaSummary.historicalSampleCount} completed today)`
              : `Base pace: ~${etaSummary.averageServiceMinutes} min/turn`}
            {' · '}
            {etaSummary.availableCountersCount} active counter
            {etaSummary.availableCountersCount === 1 ? '' : 's'}
            {etaSummary.lastWaitingWaitMinutes !== null && waitingQueue.length > 1
              ? ` · Last in line ~${etaSummary.lastWaitingWaitMinutes} min`
              : ''}
            {' · '}Estimates only
          </p>

          {/* Secondary Call Next CTA when a token is already spotlighted & waiting queue has tokens */}
          {primarySpotlightToken && nextWaitingToken ? (
            <div className="sq-glass-subtle px-4 py-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs sm:text-sm text-[var(--sq-text)]">
                Up next (fair order):{' '}
                <span className="font-mono font-bold text-[var(--sq-text-strong)]">
                  {nextWaitingToken.display_token}
                </span>
                {isPriorityToken(nextWaitingToken) ? (
                  <span className="ml-1.5 font-semibold text-[var(--sq-accent-2)]">
                    · Senior Priority
                  </span>
                ) : null}
                {nextWaitingToken.service_name ? ` · ${nextWaitingToken.service_name}` : ''}
                {estimatedNextWaitMinutes !== null
                  ? ` · Est. ~${estimatedNextWaitMinutes} min${
                      estimatedNextTurnTime ? ` (~${estimatedNextTurnTime})` : ''
                    }`
                  : ''}
              </div>
              <button
                type="button"
                disabled={!activeAssignment.counter.is_active || busyTokenId !== null}
                onClick={() => void runCallNextFair()}
                className="sq-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Call Next ({nextWaitingToken.display_token})</span>
              </button>
            </div>
          ) : null}

          {/* Inline No-Show Confirmation Form */}
          {pendingNoShow ? (
            <section className="sq-glass-card border-2 border-[var(--sq-danger-border)] p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[var(--sq-danger-text)] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Mark {pendingNoShow.token.display_token} as No-Show
                </h3>
              </div>
              <form
                onSubmit={(e) => void handleConfirmNoShow(e)}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <label htmlFor="staff-noshow-reason" className="sr-only">
                  No-show reason
                </label>
                <input
                  id="staff-noshow-reason"
                  type="text"
                  value={noShowReason}
                  onChange={(e) => setNoShowReason(e.target.value)}
                  placeholder="Optional reason (e.g. Did not arrive after recall)"
                  className="sq-input flex-1 min-h-[46px] px-3.5 py-2 text-sm"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={busyTokenId === pendingNoShow.token.id}
                    className="sq-btn-danger min-h-[46px] flex-1 sm:flex-none rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    Confirm No-Show
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingNoShow(null);
                      setNoShowReason('');
                    }}
                    className="sq-btn-secondary min-h-[46px] flex-1 sm:flex-none rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {/* Additional Called / Serving Tokens at This Counter (if more than one) */}
          {secondaryActiveTokens.length > 0 ? (
            <section className="sq-glass-card overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--sq-border)]">
                <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Other Active Tokens at This Counter ({secondaryActiveTokens.length})
                </h2>
              </div>
              <div className="divide-y divide-[var(--sq-border)]">
                {secondaryActiveTokens.map((token) => {
                  const meta = TOKEN_STATUS_META[token.status];
                  const isBusy = busyTokenId === token.id;
                  return (
                    <div
                      key={token.id}
                      className="p-4 sm:px-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2.5">
                          <span className="text-lg font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                            {token.display_token}
                          </span>
                          <span
                            className={`rounded-lg border px-2 py-0.5 text-xs font-bold ${meta.bgClass} ${meta.textClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--sq-text-muted)]">
                          {token.service_name || 'Standard Queue'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center shrink-0">
                        {token.status === 'serving' ? (
                          <button
                            type="button"
                            disabled={!activeAssignment.counter.is_active || isBusy}
                            onClick={() => void runTokenAction(token, 'completed')}
                            className="sq-btn-success min-h-[46px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                          >
                            Complete
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={!activeAssignment.counter.is_active || isBusy}
                              onClick={() => void runTokenAction(token, 'serving')}
                              className="sq-btn-success min-h-[46px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                            >
                              Mark Serving
                            </button>
                            <button
                              type="button"
                              disabled={!activeAssignment.counter.is_active || isBusy}
                              onClick={() => void runTokenAction(token, 'recalled')}
                              className="min-h-[46px] rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-2 text-xs font-bold text-[var(--sq-warn-text)] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                            >
                              Recall
                            </button>
                            <button
                              type="button"
                              disabled={!activeAssignment.counter.is_active || isBusy}
                              onClick={() => {
                                setPendingNoShow({ token });
                                setNoShowReason('');
                              }}
                              className="min-h-[46px] rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-surface)] px-4 py-2 text-xs font-bold text-[var(--sq-danger-text)] hover:bg-[var(--sq-danger-bg)] disabled:opacity-50 whitespace-nowrap"
                            >
                              No-Show
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Waiting Queue List */}
          <section className="sq-glass-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
                  Waiting Queue ({waitingQueue.length})
                </h2>
              </div>
              {otherCounterActiveCount > 0 ? (
                <span className="text-xs text-[var(--sq-text-muted)]">
                  {otherCounterActiveCount} token{otherCounterActiveCount === 1 ? '' : 's'} at
                  other counters hidden
                </span>
              ) : null}
            </div>

            {isLoadingQueue && tokens.length === 0 ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-2xl bg-[var(--sq-surface-muted)] animate-pulse" />
                ))}
              </div>
            ) : waitingQueue.length === 0 ? (
              <p className="px-5 py-8 text-sm text-[var(--sq-text-muted)]">
                No waiting tokens for {activeAssignment.counter.name} right now. New bookings will
                appear here automatically.
              </p>
            ) : (
              <div className="divide-y divide-[var(--sq-border)]">
                {/* Senior Priority Waiting Subsection */}
                {priorityWaitingTokens.length > 0 ? (
                  <div>
                    <div className="px-5 py-2.5 bg-[var(--sq-pastel-lavender)] border-b border-[var(--sq-border)] flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sq-accent-2)]">
                        <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Senior Priority Waiting ({priorityWaitingTokens.length})</span>
                      </span>
                      <span className="text-[11px] font-medium text-[var(--sq-text-muted)]">
                        Scheduled fairly with normal queue
                      </span>
                    </div>
                    <div className="divide-y divide-[var(--sq-border)]">
                      {priorityWaitingTokens.map((token) => {
                        const fairPos = waitingQueue.findIndex((t) => t.id === token.id) + 1;
                        const isBusy = busyTokenId === token.id;
                        const tokenEta = calculateSmartTokenEta({
                          targetToken: token,
                          businessTokens: scopedTokens,
                          counters: effectiveCounters,
                          serviceDurationsById: serviceDurationMap,
                          queuePaused,
                          priorityPolicy,
                          nowMs,
                        });
                        const turnClock = formatEstimatedTurnTime(tokenEta.estimatedTurnAt, 'en');

                        return (
                          <div
                            key={token.id}
                            className="p-4 sm:px-5 bg-[var(--sq-pastel-lavender)]/35 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                <span className="text-lg font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                                  {token.display_token}
                                </span>
                                <span className="text-xs font-bold text-[var(--sq-accent-2)]">
                                  Senior Priority
                                </span>
                                <span className="text-xs font-semibold text-[var(--sq-text-muted)]">
                                  · #{fairPos} fair order
                                </span>
                                {tokenEta.availability === 'estimated' &&
                                tokenEta.estimatedWaitMinutes !== null ? (
                                  <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                                    · Est.{' '}
                                    {formatCompactEtaDuration(tokenEta.estimatedWaitMinutes, 'en')}
                                    {turnClock ? ` (~${turnClock})` : ''}
                                  </span>
                                ) : tokenEta.availability === 'paused' ? (
                                  <span className="text-xs font-medium text-[var(--sq-warn-text)]">
                                    · Queue paused
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-xs text-[var(--sq-text-muted)]">
                                {[
                                  token.service_name || 'Standard Queue',
                                  token.counter_id === activeAssignment.counter.id
                                    ? 'Assigned to this counter'
                                    : 'Any counter',
                                  token.source === 'shop_qr' ? 'Shop QR' : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>

                            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center shrink-0">
                              <button
                                type="button"
                                disabled={!activeAssignment.counter.is_active || isBusy}
                                onClick={() => void runTokenAction(token, 'called')}
                                className="sq-btn-primary min-h-[46px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                              >
                                Call
                              </button>
                              <button
                                type="button"
                                disabled={!activeAssignment.counter.is_active || isBusy}
                                onClick={() => void runTokenAction(token, 'serving')}
                                className="sq-btn-success min-h-[46px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                              >
                                Mark Serving
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Normal Waiting Subsection */}
                {normalWaitingTokens.length > 0 ? (
                  <div>
                    {priorityWaitingTokens.length > 0 ? (
                      <div className="px-5 py-2.5 bg-[var(--sq-surface-soft)] border-b border-[var(--sq-border)]">
                        <span className="text-xs font-bold text-[var(--sq-text-muted)]">
                          Normal Waiting ({normalWaitingTokens.length})
                        </span>
                      </div>
                    ) : null}
                    <div className="divide-y divide-[var(--sq-border)]">
                      {normalWaitingTokens.map((token) => {
                        const fairPos = waitingQueue.findIndex((t) => t.id === token.id) + 1;
                        const isBusy = busyTokenId === token.id;
                        const tokenEta = calculateSmartTokenEta({
                          targetToken: token,
                          businessTokens: scopedTokens,
                          counters: effectiveCounters,
                          serviceDurationsById: serviceDurationMap,
                          queuePaused,
                          priorityPolicy,
                          nowMs,
                        });
                        const turnClock = formatEstimatedTurnTime(tokenEta.estimatedTurnAt, 'en');

                        return (
                          <div
                            key={token.id}
                            className="p-4 sm:px-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                <span className="text-lg font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                                  {token.display_token}
                                </span>
                                <span className="text-xs font-semibold text-[var(--sq-text-muted)]">
                                  #{fairPos} in line
                                </span>
                                {tokenEta.availability === 'estimated' &&
                                tokenEta.estimatedWaitMinutes !== null ? (
                                  <span className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                                    · Est.{' '}
                                    {formatCompactEtaDuration(tokenEta.estimatedWaitMinutes, 'en')}
                                    {turnClock ? ` (~${turnClock})` : ''}
                                  </span>
                                ) : tokenEta.availability === 'paused' ? (
                                  <span className="text-xs font-medium text-[var(--sq-warn-text)]">
                                    · Queue paused
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-xs text-[var(--sq-text-muted)]">
                                {[
                                  token.service_name || 'Standard Queue',
                                  token.counter_id === activeAssignment.counter.id
                                    ? 'Assigned to this counter'
                                    : 'Any counter',
                                  token.source === 'shop_qr' ? 'Shop QR' : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>

                            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center shrink-0">
                              <button
                                type="button"
                                disabled={!activeAssignment.counter.is_active || isBusy}
                                onClick={() => void runTokenAction(token, 'called')}
                                className="sq-btn-primary min-h-[46px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                              >
                                Call
                              </button>
                              <button
                                type="button"
                                disabled={!activeAssignment.counter.is_active || isBusy}
                                onClick={() => void runTokenAction(token, 'serving')}
                                className="sq-btn-success min-h-[46px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                              >
                                Mark Serving
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Closed Tokens Today */}
          {closedTokens.length > 0 ? (
            <section className="sq-glass-card overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--sq-border)]">
                <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Completed &amp; Closed Today ({closedTokens.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                      <th className="py-2.5 px-5">Token</th>
                      <th className="py-2.5 px-5">Status</th>
                      <th className="py-2.5 px-5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sq-border)]">
                    {closedTokens.slice(0, 20).map((token) => (
                      <tr key={token.id}>
                        <td className="py-3 px-5 font-mono tabular-nums font-bold text-[var(--sq-text-strong)] whitespace-nowrap">
                          {token.display_token}
                        </td>
                        <td className="py-3 px-5 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${TOKEN_STATUS_META[token.status].textClass}`}
                          >
                            {TOKEN_STATUS_META[token.status].label}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-xs text-[var(--sq-text-muted)]">
                          {token.status_reason ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
