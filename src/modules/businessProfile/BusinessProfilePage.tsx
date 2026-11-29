import {
  ArrowLeft,
  Clock,
  FlaskConical,
  HeartHandshake,
  MapPin,
  Monitor,
  Phone,
  QrCode,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BhopalServiceMap, PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { formatCategoryLabel } from '../../lib/categories';
import { isDemoBusiness } from '../../lib/demo';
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
  queueService,
  type BusinessProfileBundle,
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
  const { isAuthenticated, user } = useAuth();
  const { language, t } = useLanguage();

  const sourceParam = searchParams.get('source');
  const isQrEntry = sourceParam === 'shop_qr';

  const [bundle, setBundle] = useState<BusinessProfileBundle | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedCounterId, setSelectedCounterId] = useState<string>('');
  const [isSeniorPriority, setIsSeniorPriority] = useState(false);
  const [existingActiveToken, setExistingActiveToken] = useState<QueueTokenRecord | null>(null);
  const [isCheckingToken, setIsCheckingToken] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    const result = await businessService.getBusinessProfile({ slug, id });
    setBundle(result);

    if (result.status === 'ok' && result.services.length > 0) {
      setSelectedServiceId((prev) =>
        prev && result.services.some((s) => s.id === prev) ? prev : result.services[0].id
      );
    }

    setIsLoading(false);
  }, [slug, id]);

  useEffect(() => {
    setIsSeniorPriority(false);
    void loadProfile();
  }, [loadProfile]);

  const loadedBusinessId = bundle?.status === 'ok' ? bundle.business?.id ?? null : null;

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

    if (bundle.business.queue_paused) {
      setBookingError('This business has paused its queue right now. Please check back shortly.');
      return;
    }

    if (!bundle.business.is_verified || !bundle.business.supports_smartq_booking) {
      setBookingError('Digital token booking is disabled for unverified or non-bookable listings.');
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

  if (bundle.status === 'not_found' || bundle.status === 'disabled' || bundle.status === 'error') {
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
                className="sq-btn-secondary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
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

  const { business, services, counters, reviews, products } = bundle;
  if (!business) return null;

  const hasCoords = hasValidCoordinates(business.lat, business.lng);
  const fullLocationLine = [business.address, business.locality, business.city]
    .filter(Boolean)
    .join(', ');

  const isOsmUnverified = isOsmUnverifiedBusiness(business);
  const bookingAllowed = business.is_verified && business.supports_smartq_booking && !isOsmUnverified;

  const canBookNow =
    isAuthenticated &&
    bookingAllowed &&
    !business.queue_paused &&
    !existingActiveToken &&
    !isCheckingToken;

  const liveDisplayPath = business.slug
    ? `/live/${encodeURIComponent(business.slug)}`
    : `/live/id/${encodeURIComponent(business.id)}`;
  const priorityEnabled = business.priority_enabled !== false;
  const priorityRatio = clampPriorityRatio(business.priority_ratio ?? DEFAULT_PRIORITY_RATIO);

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
              ? 'OpenStreetMap — Unverified'
              : business.is_verified
                ? 'Verified Business'
                : 'Verification Pending'
          }`}
          action={
            !isOsmUnverified && business.is_verified && business.public_display_enabled !== false ? (
              <Link
                to={liveDisplayPath}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Monitor className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                <span>{t('liveDisplay.openButton')}</span>
              </Link>
            ) : undefined
          }
        />
      </div>

      {/* Demo Sandbox Notice — never confuse demo records with genuine Bhopal shops */}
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

      {/* Unverified shop notice */}
      {!business.is_verified && !isDemoBusiness(business) ? (
        <StatusSurface
          tone="warning"
          title={isOsmUnverified ? 'OpenStreetMap — Unverified' : 'Verification pending'}
          description={
            isOsmUnverified
              ? 'This directory listing was imported from OpenStreetMap for Bhopal discovery and has not yet been verified by SmartQ. Queue token booking and reservations are disabled.'
              : 'This listing has not yet completed SmartQ business verification. Confirm hours and details directly before visiting.'
          }
        />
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
              !bookingAllowed
                ? 'text-[var(--sq-text-subtle)]'
                : business.queue_paused
                  ? 'text-[var(--sq-warn-text)]'
                  : 'text-[var(--sq-success-text)]'
            }`}
          >
            {!bookingAllowed
              ? t('shop.statusDisabled')
              : business.queue_paused
                ? t('shop.statusPaused')
                : t('shop.statusOpen')}
          </span>
        </div>

        {!bookingAllowed ? (
          <StatusSurface
            tone="warning"
            title={isOsmUnverified ? 'Booking Disabled (OpenStreetMap — Unverified)' : t('shop.disabledTitle')}
            description={
              isOsmUnverified
                ? 'Digital token booking, queue reservations, and orders are disabled for unverified OpenStreetMap directory listings until verified and enabled by the business.'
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

            {/* Optional Senior Citizen Priority Assistance (No extra personal data collected) */}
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
              className="sq-btn-primary inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold disabled:opacity-50 whitespace-nowrap"
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>{isBooking ? t('shop.bookingTokenCta') : t('shop.bookTokenCta')}</span>
            </button>
          </div>
        )}
      </section>

      {/* Product & Menu Catalogue (only rendered for verified listings with in_stock products) */}
      {business.is_verified && !isOsmUnverified && products.length > 0 ? (
        <ShopProductCatalogueSection business={business} products={products} />
      ) : null}

      {/* Overview & Verified Details */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Business Details</h2>
          <div className="flex items-center gap-1.5 text-xs">
            <ShieldCheck
              className={`h-4 w-4 ${business.is_verified ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-warn-text)]'}`}
              aria-hidden="true"
            />
            <span
              className={
                business.is_verified
                  ? 'text-[var(--sq-success-text)] font-semibold'
                  : 'text-[var(--sq-warn-text)] font-semibold'
              }
            >
              {isOsmUnverified
                ? 'OpenStreetMap — Unverified'
                : business.is_verified
                  ? 'Verified by SmartQ'
                  : 'Unverified listing'}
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
                <MapPin className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">
                    Coordinates
                  </dt>
                  <dd className="font-mono text-xs text-[var(--sq-text-strong)] mt-0.5 tabular-nums">
                    {(business.lat as number).toFixed(5)}, {(business.lng as number).toFixed(5)}
                  </dd>
                </div>
              </div>
            ) : null}

            {!isOsmUnverified && business.phone ? (
              <div className="flex items-start gap-2.5">
                <Phone className="h-4 w-4 text-[var(--sq-accent)] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Contact</dt>
                  <dd className="font-mono text-[var(--sq-text-strong)] mt-0.5">{business.phone}</dd>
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

          {business.data_source ? (
            <p className="text-xs text-[var(--sq-text-muted)] pt-2.5 border-t border-[var(--sq-border)]">
              Source attribution:{' '}
              <span className="font-mono text-[var(--sq-text-strong)]">{business.data_source}</span>
              {business.verification_status ? (
                <>
                  {' '}
                  · Verification:{' '}
                  <span className="font-mono text-[var(--sq-text-strong)]">
                    {business.verification_status}
                  </span>
                </>
              ) : null}
            </p>
          ) : null}

          {!business.description && !fullLocationLine && !business.phone && !business.opening_hours ? (
            <p className="text-[var(--sq-text-muted)]">
              Additional contact and schedule details have not been added by this business yet.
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
              Exact coordinates provided by this business listing.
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
            Active services listed by this business in Supabase.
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

      {/* Visible Reviews */}
      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">Customer Reviews</h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Visible reviews published for this listing.
            </p>
          </div>
          {business.average_rating !== null ? (
            <span className="text-xs font-mono tabular-nums font-bold text-[var(--sq-accent)]">
              {business.average_rating.toFixed(1)} / 5 ({business.review_count})
            </span>
          ) : null}
        </div>

        {reviews.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[var(--sq-text-muted)]">
            No customer reviews have been published yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--sq-border)]">
            {reviews.map((review) => (
              <article key={review.id} className="px-5 py-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--sq-text-strong)]">
                    {review.author_name || 'Verified Customer'}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                    Rating {review.rating}/5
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
