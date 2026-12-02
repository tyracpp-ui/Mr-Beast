import {
  ArrowLeft,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe,
  Heart,
  HeartHandshake,
  Mail,
  MapPin,
  Monitor,
  Navigation,
  Phone,
  QrCode,
  ShieldCheck,
  Star,
  Ticket,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BhopalServiceMap, PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { formatCategoryLabel } from '../../lib/categories';
import { isDemoBusiness } from '../../lib/demo';
import { getQueueCrowdLevel } from '../../lib/eta';
import { useSavedItems } from '../../lib/favorites';
import { getLocalizedTokenStatusLabel } from '../../lib/i18n';
import { hasValidCoordinates } from '../../lib/location';
import {
  DEFAULT_PRIORITY_RATIO,
  NORMAL_PRIORITY_LEVEL,
  SENIOR_PRIORITY_LEVEL,
  clampPriorityRatio,
} from '../../lib/priority';
import {
  businessService,
  isOsmUnverifiedBusiness,
  publicDisplayService,
  queueService,
  realtimeService,
  type BusinessProfileBundle,
  type BusinessReviewItem,
  type PublicLiveQueueSnapshot,
  type QueueTokenRecord,
} from '../../services';
import { ShopProductCatalogueSection } from './ShopProductCatalogueSection';

function formatFee(amount: number | null, currency: string | null): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  const code = currency || 'INR';
  if (code === 'INR') {
    return `₹${amount.toLocaleString('en-IN')}`;
  }
  return `${code} ${amount}`;
}

export function BusinessProfilePage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, role, profile } = useAuth();
  const { language, t } = useLanguage();
  const { isFavorite, toggleFavorite } = useSavedItems(user?.id);

  const sourceParam = searchParams.get('source');
  const isQrEntry = sourceParam === 'shop_qr';

  const [bundle, setBundle] = useState<BusinessProfileBundle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [liveQueue, setLiveQueue] = useState<PublicLiveQueueSnapshot | null>(null);

  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedCounterId, setSelectedCounterId] = useState<string>('');
  const [isSeniorPriority, setIsSeniorPriority] = useState(false);
  const [existingActiveToken, setExistingActiveToken] = useState<QueueTokenRecord | null>(null);
  const [isCheckingToken, setIsCheckingToken] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // Review submission state
  const [reviewsList, setReviewsList] = useState<BusinessReviewItem[]>([]);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [brokenPhotoUrls, setBrokenPhotoUrls] = useState<Record<string, boolean>>({});

  const liveRefreshTimerRef = useRef<number | null>(null);

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    const result = await businessService.getBusinessProfile({ slug, id });
    setBundle(result);
    setReviewsList(result.reviews ?? []);
    setBrokenPhotoUrls({});

    if (result.status === 'ok' && result.services.length > 0) {
      setSelectedServiceId((prev) =>
        prev && result.services.some((s) => s.id === prev) ? prev : result.services[0].id
      );
    }

    setIsLoading(false);
  }, [slug, id]);

  useEffect(() => {
    setIsSeniorPriority(false);
    setReviewError(null);
    setReviewSuccess(null);
    void loadProfile();
  }, [loadProfile]);

  const loadedBusinessId = bundle?.status === 'ok' ? bundle.business?.id ?? null : null;
  const loadedBusinessSlug = bundle?.status === 'ok' ? bundle.business?.slug ?? null : null;
  const loadedBusinessIsVerified =
    bundle?.status === 'ok' ? Boolean(bundle.business?.is_verified) : false;

  const fetchLiveQueue = useCallback(async () => {
    if (!loadedBusinessId || !loadedBusinessIsVerified) {
      setLiveQueue(null);
      return;
    }
    const snap = await publicDisplayService.getPublicLiveQueue({
      businessId: loadedBusinessId,
      slug: loadedBusinessSlug ?? undefined,
    });
    setLiveQueue(snap);
  }, [loadedBusinessId, loadedBusinessSlug, loadedBusinessIsVerified]);

  useEffect(() => {
    void fetchLiveQueue();
    if (!loadedBusinessId || !loadedBusinessIsVerified) return;

    const scheduleLiveRefresh = () => {
      if (liveRefreshTimerRef.current !== null) {
        window.clearTimeout(liveRefreshTimerRef.current);
      }
      liveRefreshTimerRef.current = window.setTimeout(() => {
        liveRefreshTimerRef.current = null;
        void fetchLiveQueue();
      }, 450);
    };

    const sub = realtimeService.subscribeToTableChanges({
      channelName: `shop-profile-live-${loadedBusinessId}`,
      table: 'queue_tokens',
      event: '*',
      filter: `business_id=eq.${loadedBusinessId}`,
      onChange: scheduleLiveRefresh,
    });

    return () => {
      if (liveRefreshTimerRef.current !== null) {
        window.clearTimeout(liveRefreshTimerRef.current);
      }
      void realtimeService.unsubscribeChannel(sub.channel);
    };
  }, [loadedBusinessId, loadedBusinessIsVerified, fetchLiveQueue]);

  useEffect(() => {
    if (!isAuthenticated || !user?.id || !loadedBusinessId) {
      setExistingActiveToken(null);
      setIsCheckingToken(false);
      return;
    }

    let active = true;
    setIsCheckingToken(true);

    queueService.getTodayActiveTokenForBusiness(user.id, loadedBusinessId).then((res) => {
      if (!active) return;
      setExistingActiveToken(res.data ?? null);
      setIsCheckingToken(false);
    });

    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id, loadedBusinessId]);

  const handleBookToken = async () => {
    if (!loadedBusinessId || !bundle?.business) return;
    setBookingError(null);

    if (role !== 'customer') {
      setBookingError('Only customer accounts can book queue tokens.');
      return;
    }

    if (bundle.business.queue_paused) {
      setBookingError('This business has paused its queue right now. Please check back shortly.');
      return;
    }

    if (!bundle.business.is_verified || !bundle.business.supports_smartq_booking) {
      setBookingError('Digital token booking is disabled for this listing.');
      return;
    }

    const requestedPriority =
      bundle.business.priority_enabled !== false && isSeniorPriority
        ? SENIOR_PRIORITY_LEVEL
        : NORMAL_PRIORITY_LEVEL;

    setIsBooking(true);
    const result = await queueService.bookQueueToken({
      businessId: loadedBusinessId,
      serviceId: selectedServiceId || null,
      counterId: selectedCounterId || null,
      source: isQrEntry ? 'shop_qr' : 'web',
      priority: requestedPriority,
    });
    setIsBooking(false);

    if (result.error) {
      setBookingError(result.error);
      return;
    }

    if (result.data) {
      setExistingActiveToken(result.data);
      navigate('/tokens', { state: { bookedTokenId: result.data.id } });
    }
  };

  const handleSubmitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!loadedBusinessId || !user?.id) return;
    setReviewError(null);
    setReviewSuccess(null);
    setIsSubmittingReview(true);

    const res = await businessService.submitBusinessReview({
      businessId: loadedBusinessId,
      userId: user.id,
      rating: reviewRating,
      comment: reviewComment,
      authorName: profile?.full_name ?? null,
    });

    setIsSubmittingReview(false);

    if (res.error || !res.data) {
      setReviewError(res.error ?? 'Could not submit your review right now.');
      return;
    }

    setReviewsList((prev) => [res.data!, ...prev]);
    setReviewComment('');
    setReviewRating(5);
    setReviewSuccess('Thank you! Your review has been published.');
  };

  if (isLoading) {
    return (
      <div className="space-y-4 py-4" role="status" aria-live="polite">
        <div className="h-7 w-64 rounded-xl bg-[var(--sq-surface-muted)] animate-pulse" />
        <div className="h-28 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
        <div className="h-44 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
        <p className="text-sm text-[var(--sq-text-muted)]">Loading business profile...</p>
      </div>
    );
  }

  if (!bundle || bundle.status === 'unconfigured') {
    return (
      <div className="space-y-6">
        <PageHeader title="Business Profile" description="Public QR-ready business profile page." />
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Business profiles load live data from public.businesses, services, counters, and reviews in Supabase. Connect Supabase credentials to view this profile."
          action={
            <Link
              to="/health"
              className="sq-btn-secondary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              System Health
            </Link>
          }
        />
        <Link
          to="/explore"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--sq-accent)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Explore</span>
        </Link>
      </div>
    );
  }

  if (
    bundle.status === 'not_found' ||
    bundle.status === 'disabled' ||
    bundle.status === 'error' ||
    !bundle.business
  ) {
    const title =
      bundle.status === 'disabled'
        ? 'Business Currently Unavailable'
        : bundle.status === 'not_found'
          ? 'Business Not Found'
          : 'Unable to Load Profile';

    return (
      <div className="space-y-6">
        <PageHeader
          title={bundle.business?.name ?? title}
          description="SmartQ 2.0 public business profile."
        />
        <StatusSurface
          tone={bundle.status === 'error' ? 'error' : 'warning'}
          title={title}
          description={bundle.errorMessage ?? 'This shop link is unavailable right now.'}
          action={
            bundle.status === 'error' ? (
              <button
                type="button"
                onClick={() => void loadProfile()}
                className="sq-btn-secondary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            ) : undefined
          }
        />
        <Link
          to="/explore"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--sq-accent)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Browse Available Services</span>
        </Link>
      </div>
    );
  }

  const { business, services, counters, products } = bundle;
  const favorited = isFavorite(business.id);

  const hasCoords = hasValidCoordinates(business.lat, business.lng);
  const fullLocationLine = [business.address, business.locality, business.city]
    .filter(Boolean)
    .join(', ');

  const isOsmUnverified = isOsmUnverifiedBusiness(business);
  const bookingAllowed = business.is_verified && business.supports_smartq_booking && !isOsmUnverified;
  const isTemporarilyClosed =
    business.is_verified && !isOsmUnverified && !business.supports_smartq_booking && business.queue_paused;
  const isCustomerAccount = isAuthenticated && role === 'customer';

  const canBookNow =
    isCustomerAccount &&
    bookingAllowed &&
    !business.queue_paused &&
    !existingActiveToken &&
    !isCheckingToken;

  const liveDisplayPath = business.slug
    ? `/live/${encodeURIComponent(business.slug)}`
    : `/live/id/${encodeURIComponent(business.id)}`;
  const priorityEnabled = business.priority_enabled !== false;
  const priorityRatio = clampPriorityRatio(business.priority_ratio ?? DEFAULT_PRIORITY_RATIO);

  const visiblePhotos = (business.photos ?? []).filter((url) => !brokenPhotoUrls[url]);

  const directionsUrl = hasCoords
    ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(
        (business.lat as number).toFixed(6)
      )}&mlon=${encodeURIComponent(
        (business.lng as number).toFixed(6)
      )}#map=16/${encodeURIComponent((business.lat as number).toFixed(6))}/${encodeURIComponent(
        (business.lng as number).toFixed(6)
      )}`
    : null;

  const liveCrowd =
    liveQueue?.status === 'ok'
      ? getQueueCrowdLevel(
          liveQueue.waitingCount,
          liveQueue.counters.filter((c) => c.is_available).length
        )
      : null;

  const computedReviewAvg =
    reviewsList.length > 0
      ? reviewsList.reduce((sum, r) => sum + r.rating, 0) / reviewsList.length
      : business.average_rating;
  const computedReviewCount = Math.max(reviewsList.length, business.review_count);

  return (
    <div className="space-y-7">
      <div>
        <Link
          to="/explore"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:underline mb-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('shop.backToExplore')}</span>
        </Link>

        <PageHeader
          title={business.name}
          description={`${formatCategoryLabel(business.category)} · ${
            isOsmUnverified
              ? 'Map Listing'
              : business.is_verified
                ? 'Verified Business'
                : 'Map Listing'
          }`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFavorite(business.id)}
                aria-pressed={favorited}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  favorited
                    ? 'border-rose-400/50 bg-rose-500/15 text-rose-400'
                    : 'sq-btn-secondary'
                }`}
              >
                <Heart className={`h-4 w-4 ${favorited ? 'fill-current' : ''}`} aria-hidden="true" />
                <span>{favorited ? 'Saved' : 'Favourite'}</span>
              </button>

              {!isOsmUnverified && business.is_verified && business.public_display_enabled !== false ? (
                <Link
                  to={liveDisplayPath}
                  className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  <Monitor className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                  <span>{t('liveDisplay.openButton')}</span>
                </Link>
              ) : null}
            </div>
          }
        />
      </div>

      {/* Demo Sandbox Notice */}
      {isDemoBusiness(business) ? (
        <div
          role="note"
          className="rounded-3xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-5 py-4 flex items-start gap-3 text-xs font-medium text-[var(--sq-warn-text)]"
        >
          <FlaskConical className="h-4 w-4 text-[var(--sq-warn-text)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold">SmartQ Demo Sandbox Listing</p>
            <p className="opacity-90 mt-0.5 leading-relaxed">
              This is an isolated demonstration business created for testing SmartQ queue tokens,
              live ETA, and product orders. It does not represent a real operating Bhopal business.
            </p>
          </div>
        </div>
      ) : null}

      {/* Direct QR Scan Entry Indicator */}
      {isQrEntry ? (
        <div className="sq-pastel-teal rounded-3xl px-5 py-3.5 flex items-center gap-2.5 text-xs font-semibold text-[var(--sq-accent)]">
          <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('shop.qrCheckinBanner')}</span>
        </div>
      ) : null}

      {/* Map Listing Notice */}
      {!business.is_verified && !isDemoBusiness(business) ? (
        <StatusSurface
          tone="neutral"
          title="Map Listing — Discovery Only"
          description="This Bhopal business is shown for local map discovery. Digital queue booking and online reservations are disabled until the business activates SmartQ."
        />
      ) : null}

      {/* Live Queue Status Strip for Verified Businesses */}
      {business.is_verified && !isOsmUnverified && liveQueue?.status === 'ok' ? (
        <section className="sq-glass-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">Live Queue Snapshot</h2>
            {liveCrowd ? (
              <span
                className={`text-xs font-bold ${
                  liveCrowd.level === 'quiet'
                    ? 'text-[var(--sq-success-text)]'
                    : liveCrowd.level === 'moderate'
                      ? 'text-[var(--sq-warn-text)]'
                      : 'text-[var(--sq-danger-text)]'
                }`}
              >
                Crowd: {liveCrowd.label} · {liveCrowd.description}
              </span>
            ) : null}
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="sq-pastel-peach rounded-2xl border p-3.5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Now Serving</dt>
              <dd
                className={`mt-1 font-extrabold tabular-nums ${
                  liveQueue.nowServingToken
                    ? 'text-xl font-mono text-[var(--sq-text-strong)]'
                    : 'text-xs font-semibold text-[var(--sq-text-muted)]'
                }`}
              >
                {liveQueue.nowServingToken ?? 'No token serving'}
              </dd>
            </div>
            <div className="sq-pastel-teal rounded-2xl border p-3.5">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)] flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Waiting</span>
              </dt>
              <dd className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
                {liveQueue.waitingCount}
              </dd>
            </div>
            <div className="sq-pastel-lavender rounded-2xl border p-3.5 col-span-2 sm:col-span-1">
              <dt className="text-xs font-medium text-[var(--sq-text-muted)]">Est. Wait</dt>
              <dd className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {business.queue_paused
                  ? 'Paused'
                  : liveQueue.approxWaitMinutes !== null
                    ? `~${liveQueue.approxWaitMinutes} min`
                    : '—'}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      {/* Digital Queue Token Booking Panel */}
      <section className="sq-wellness-surface rounded-3xl border p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[var(--sq-text-strong)]">
              {t('shop.joinQueueTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] mt-0.5">
              {t('shop.joinQueueSubtitle')}
            </p>
          </div>
          <span
            className={`text-xs font-bold ${
              isTemporarilyClosed
                ? 'text-[var(--sq-danger-text)]'
                : !bookingAllowed
                  ? 'text-[var(--sq-text-subtle)]'
                  : business.queue_paused
                    ? 'text-[var(--sq-warn-text)]'
                    : 'text-[var(--sq-success-text)]'
            }`}
          >
            {isTemporarilyClosed
              ? 'Temporarily Closed'
              : !bookingAllowed
                ? t('shop.statusDisabled')
                : business.queue_paused
                  ? t('shop.statusPaused')
                  : t('shop.statusOpen')}
          </span>
        </div>

        {isTemporarilyClosed ? (
          <StatusSurface
            tone="warning"
            title="Temporarily Closed"
            description="This business has temporarily paused operations and token bookings. Check back later for reopening updates."
          />
        ) : !bookingAllowed ? (
          <StatusSurface
            tone="warning"
            title={isOsmUnverified ? 'Booking Disabled (Map Listing)' : t('shop.disabledTitle')}
            description={
              isOsmUnverified
                ? 'Digital token booking and queue reservations are disabled for Map Listings until enabled by the business.'
                : t('shop.disabledDesc')
            }
          />
        ) : business.queue_paused ? (
          <StatusSurface
            tone="warning"
            title={t('shop.pausedTitle')}
            description={t('shop.pausedDesc')}
          />
        ) : !isAuthenticated ? (
          <StatusSurface
            tone="neutral"
            title={t('shop.signInToBookTitle')}
            description={t('shop.signInToBookDesc')}
            action={
              <Link
                to="/auth"
                state={{ from: location }}
                className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                {t('shop.signInToBookCta')}
              </Link>
            }
          />
        ) : !isCustomerAccount ? (
          <StatusSurface
            tone="neutral"
            title="Customer account required to book"
            description="You are signed in with a non-customer workspace role. Switch to a Customer account to book digital queue tokens."
          />
        ) : existingActiveToken ? (
          <StatusSurface
            tone="success"
            title={t('shop.alreadyHasTokenTitle', { token: existingActiveToken.display_token })}
            description={`${t('tokens.labelStatus')}: ${getLocalizedTokenStatusLabel(language, existingActiveToken.status)}.`}
            action={
              <Link
                to="/tokens"
                className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>{t('shop.viewMyToken')}</span>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {bookingError ? (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] px-4 py-3 text-sm text-[var(--sq-danger-text)]"
              >
                {bookingError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {services.length > 0 ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="booking-service"
                    className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                  >
                    {t('shop.selectService')}
                  </label>
                  <select
                    id="booking-service"
                    value={selectedServiceId}
                    onChange={(e) => setSelectedServiceId(e.target.value)}
                    disabled={isBooking}
                    className="sq-input w-full min-h-[46px] px-3.5 py-2 text-sm"
                  >
                    {services.map((service) => {
                      const fee = formatFee(service.fee_amount, service.currency);
                      const duration =
                        service.estimated_duration_minutes !== null
                          ? `${service.estimated_duration_minutes} min`
                          : null;
                      const suffix = [duration, fee].filter(Boolean).join(' · ');
                      return (
                        <option key={service.id} value={service.id}>
                          {service.name}
                          {suffix ? ` (${suffix})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : null}

              {counters.length > 0 ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="booking-counter"
                    className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                  >
                    {t('shop.selectCounter')}
                  </label>
                  <select
                    id="booking-counter"
                    value={selectedCounterId}
                    onChange={(e) => setSelectedCounterId(e.target.value)}
                    disabled={isBooking}
                    className="sq-input w-full min-h-[46px] px-3.5 py-2 text-sm"
                  >
                    <option value="">{t('shop.anyCounter')}</option>
                    {counters.map((counter) => (
                      <option key={counter.id} value={counter.id}>
                        {counter.name}
                        {counter.counter_number ? ` (#${counter.counter_number})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            {priorityEnabled ? (
              <div
                className={`rounded-2xl border p-4 transition-colors ${
                  isSeniorPriority
                    ? 'sq-pastel-lavender ring-1 ring-[var(--sq-accent-2)]/30'
                    : 'bg-[var(--sq-surface)] border-[var(--sq-border)]'
                }`}
              >
                <label className="flex items-start gap-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={isSeniorPriority}
                    onChange={(e) => setIsSeniorPriority(e.target.checked)}
                    disabled={isBooking}
                    className="mt-1 h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent-2)] shrink-0"
                  />
                  <div className="space-y-1 min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--sq-text-strong)]">
                      <HeartHandshake
                        className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t('priority.optionLabel')}</span>
                    </span>
                    <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
                      {t('priority.optionDesc')}
                    </p>
                    <p className="text-xs font-semibold text-[var(--sq-accent-2)] leading-relaxed pt-0.5">
                      {t('priority.policyNote', { ratio: priorityRatio })}
                    </p>
                  </div>
                </label>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void handleBookToken()}
              disabled={!canBookNow || isBooking}
              className="sq-btn-primary inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>{isBooking ? t('shop.bookingTokenCta') : t('shop.bookTokenCta')}</span>
            </button>
          </div>
        )}
      </section>

      {/* Business Photos Gallery (only if valid photos exist in DB) */}
      {visiblePhotos.length > 0 ? (
        <section className="sq-glass-card p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Photos</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visiblePhotos.map((photoUrl, idx) => (
              <div
                key={photoUrl}
                className="overflow-hidden rounded-2xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] aspect-[16/10]"
              >
                <img
                  src={photoUrl}
                  alt={`${business.name} photo ${idx + 1}`}
                  loading="lazy"
                  onError={() =>
                    setBrokenPhotoUrls((prev) => ({ ...prev, [photoUrl]: true }))
                  }
                  className="h-full w-full object-cover"
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Product & Menu Catalogue (only rendered for verified listings with in_stock products) */}
      {business.is_verified && !isOsmUnverified && products.length > 0 ? (
        <ShopProductCatalogueSection business={business} products={products} />
      ) : null}

      {/* Overview & Business Details */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Business Details</h2>
          <div className="flex items-center gap-1.5 text-xs">
            <ShieldCheck
              className={`h-4 w-4 ${business.is_verified ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-text-subtle)]'}`}
              aria-hidden="true"
            />
            <span
              className={
                business.is_verified
                  ? 'text-[var(--sq-success-text)] font-semibold'
                  : 'text-[var(--sq-text-subtle)] font-semibold'
              }
            >
              {isOsmUnverified
                ? 'Map Listing'
                : business.is_verified
                  ? 'Verified by SmartQ'
                  : 'Map Listing'}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {business.description ? (
            <p className="text-[var(--sq-text)] leading-relaxed">{business.description}</p>
          ) : null}

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-1">
            {fullLocationLine ? (
              <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">
                    Address &amp; Locality
                  </dt>
                  <dd className="text-[var(--sq-text-strong)] mt-0.5">{fullLocationLine}</dd>
                </div>
              </div>
            ) : null}

            {hasCoords ? (
              <div className="flex items-start gap-2.5">
                <Navigation className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">
                    Coordinates &amp; Directions
                  </dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-xs text-[var(--sq-text-strong)] tabular-nums">
                      {(business.lat as number).toFixed(5)}, {(business.lng as number).toFixed(5)}
                    </span>
                    {directionsUrl ? (
                      <a
                        href={directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sq-accent-2)] hover:underline"
                      >
                        <span>Open in Map</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : null}
                  </dd>
                </div>
              </div>
            ) : null}

            {!isOsmUnverified && business.phone ? (
              <div className="flex items-start gap-2.5">
                <Phone className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Phone</dt>
                  <dd className="font-mono text-[var(--sq-text-strong)] mt-0.5">{business.phone}</dd>
                </div>
              </div>
            ) : null}

            {!isOsmUnverified && business.email ? (
              <div className="flex items-start gap-2.5">
                <Mail className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Email</dt>
                  <dd className="text-[var(--sq-text-strong)] mt-0.5 break-all">{business.email}</dd>
                </div>
              </div>
            ) : null}

            {business.website ? (
              <div className="flex items-start gap-2.5">
                <Globe className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Website</dt>
                  <dd className="mt-0.5">
                    <a
                      href={business.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sq-accent)] hover:underline break-all"
                    >
                      <span>{business.website}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  </dd>
                </div>
              </div>
            ) : null}

            {business.opening_hours ? (
              <div className="flex items-start gap-2.5 sm:col-span-2">
                <Clock className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div className="w-full">
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Opening Hours</dt>
                  {typeof business.opening_hours === 'string' ? (
                    <dd className="text-[var(--sq-text-strong)] mt-0.5">{business.opening_hours}</dd>
                  ) : (
                    <dd className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2 text-xs">
                      {Object.entries(business.opening_hours).map(([day, hours]) => (
                        <div key={day} className="flex items-center justify-between gap-4 py-0.5">
                          <span className="font-medium text-[var(--sq-text)] capitalize">{day}</span>
                          <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                            {hours}
                          </span>
                        </div>
                      ))}
                    </dd>
                  )}
                </div>
              </div>
            ) : null}
          </dl>

          {!business.description &&
          !fullLocationLine &&
          !business.phone &&
          !business.email &&
          !business.website &&
          !business.opening_hours ? (
            <p className="text-[var(--sq-text-muted)]">
              Additional contact and schedule details have not been added for this listing yet.
            </p>
          ) : null}
        </div>
      </section>

      {/* Location Pin Map (ONLY if real coordinates exist) */}
      {hasCoords ? (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Location Map</h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Exact coordinates provided for this business listing.
            </p>
          </div>
          <div className="sq-glass-card overflow-hidden p-1.5">
            <BhopalServiceMap
              businesses={[{ ...business, distanceKm: null, ranking: null }]}
              center={{ lat: business.lat as number, lng: business.lng as number }}
              heightClassName="h-[280px]"
              singlePinMode
            />
          </div>
        </section>
      ) : null}

      {/* Active Services */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border)]">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Available Services</h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Active services listed by this business.
          </p>
        </div>

        {services.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
            No active services have been published for this business yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--sq-border)]">
            {services.map((service) => {
              const feeText = formatFee(service.fee_amount, service.currency);
              return (
                <div
                  key={service.id}
                  className="px-5 py-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5 min-w-0">
                    <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                      {service.name}
                    </h3>
                    {service.description ? (
                      <p className="text-xs text-[var(--sq-text-muted)]">{service.description}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0">
                    {service.estimated_duration_minutes !== null ? (
                      <span>{service.estimated_duration_minutes} min</span>
                    ) : null}
                    {service.estimated_duration_minutes !== null && feeText ? (
                      <span aria-hidden="true">·</span>
                    ) : null}
                    {feeText ? (
                      <span className="font-bold text-[var(--sq-accent)]">{feeText}</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Counters */}
      {counters.length > 0 ? (
        <section className="sq-glass-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sq-border)]">
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Service Counters</h2>
          </div>
          <div className="divide-y divide-[var(--sq-border)]">
            {counters.map((counter) => (
              <div
                key={counter.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
              >
                <span className="font-semibold text-[var(--sq-text-strong)]">
                  {counter.name}
                  {counter.counter_number ? ` (#${counter.counter_number})` : ''}
                </span>
                {counter.status ? (
                  <span className="text-xs font-medium text-[var(--sq-text-muted)] capitalize">
                    {counter.status}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Customer Reviews & Rating Submission */}
      <section id="reviews" className="sq-glass-card overflow-hidden scroll-mt-24">
        <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Customer Reviews</h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Verified feedback submitted for this listing.
            </p>
          </div>
          {computedReviewAvg !== null && computedReviewCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-[var(--sq-accent)]">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              {computedReviewAvg.toFixed(1)} / 5 ({computedReviewCount})
            </span>
          ) : null}
        </div>

        {/* Interactive Write a Review Form for Verified Listings */}
        {business.is_verified && !isOsmUnverified ? (
          <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)]">
            {isCustomerAccount ? (
              <form onSubmit={handleSubmitReview} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[var(--sq-text-strong)]">
                    Share your visit experience
                  </p>
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= reviewRating;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} out of 5 stars`}
                          aria-pressed={reviewRating === star}
                          className="p-1 rounded-lg hover:bg-[var(--sq-surface)] transition-colors cursor-pointer"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              active
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[var(--sq-text-subtle)]'
                            }`}
                          />
                        </button>
                      );
                    })}
                    <span className="ml-1.5 text-xs font-mono font-bold text-[var(--sq-text)]">
                      {reviewRating}/5
                    </span>
                  </div>
                </div>

                <label htmlFor="review-comment-input" className="sr-only">
                  Review comment
                </label>
                <textarea
                  id="review-comment-input"
                  rows={2}
                  maxLength={600}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="How was the wait time, counter service, or staff? (optional)"
                  className="sq-input w-full px-3.5 py-2.5 text-sm resize-y"
                />

                {reviewError ? (
                  <p role="alert" className="text-xs font-semibold text-[var(--sq-danger-text)]">
                    {reviewError}
                  </p>
                ) : null}

                {reviewSuccess ? (
                  <p role="status" className="text-xs font-semibold text-[var(--sq-success-text)]">
                    {reviewSuccess}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className="sq-btn-primary inline-flex min-h-[42px] items-center justify-center rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>
            ) : !isAuthenticated ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text-muted)]">
                <span>Sign in with a customer account to rate this business.</span>
                <Link
                  to="/auth"
                  state={{ from: location }}
                  className="font-semibold text-[var(--sq-accent)] hover:underline"
                >
                  Sign In →
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        {reviewsList.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
            No customer reviews have been published yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--sq-border)]">
            {reviewsList.map((review) => (
              <article key={review.id} className="px-5 py-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--sq-text-strong)]">
                    {review.author_name || 'Verified Customer'}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                    ★ {review.rating}/5
                    {review.created_at
                      ? ` · ${new Date(review.created_at).toLocaleDateString()}`
                      : ''}
                  </span>
                </div>
                {review.comment ? (
                  <p className="text-sm text-[var(--sq-text)] leading-relaxed">{review.comment}</p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
