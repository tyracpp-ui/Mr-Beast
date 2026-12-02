import {
  Calendar,
  HeartHandshake,
  History,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  Ticket,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { DigitalBillModal, PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getLocalizedTokenStatusLabel } from '../../lib/i18n';
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatCurrencyAmount,
  formatPaymentMethodLabel,
  getDigitalBillNumber,
} from '../../lib/orders';
import { isPriorityToken } from '../../lib/priority';
import { TOKEN_STATUS_META } from '../../lib/queue';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  businessService,
  historyService,
  type BookingHistoryStatusFilter,
  type CustomerBookingHistoryItem,
  type CustomerOrderHistoryItem,
  type HistoryDateRange,
  type OrderHistoryStatusFilter,
  type OrderRecord,
} from '../../services';

type HistoryTab = 'bookings' | 'orders';

const PAGE_SIZE = 15;

export function MyHistoryPage() {
  const { user, profile } = useAuth();
  const { language, t } = useLanguage();

  const [activeTab, setActiveTab] = useState<HistoryTab>('bookings');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<HistoryDateRange>('all');

  // Post-service feedback state for completed bookings
  const [reviewingTokenId, setReviewingTokenId] = useState<string | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackComment, setFeedbackComment] = useState<string>('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [ratedTokenIds, setRatedTokenIds] = useState<Record<string, boolean>>({});

  // Queue booking history state
  const [bookingStatus, setBookingStatus] = useState<BookingHistoryStatusFilter>('all');
  const [bookings, setBookings] = useState<CustomerBookingHistoryItem[]>([]);
  const [bookingsPage, setBookingsPage] = useState(1);
  const [bookingsTotal, setBookingsTotal] = useState(0);
  const [bookingsHasMore, setBookingsHasMore] = useState(false);
  const [isLoadingBookings, setIsLoadingBookings] = useState(true);
  const [isLoadingMoreBookings, setIsLoadingMoreBookings] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  // Order history state
  const [orderStatus, setOrderStatus] = useState<OrderHistoryStatusFilter>('all');
  const [orders, setOrders] = useState<CustomerOrderHistoryItem[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [isLoadingMoreOrders, setIsLoadingMoreOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [selectedBill, setSelectedBill] = useState<OrderRecord | null>(null);

  const handleSubmitVisitFeedback = async (
    event: FormEvent<HTMLFormElement>,
    tokenId: string,
    businessId: string
  ) => {
    event.preventDefault();
    if (!user?.id) return;
    setFeedbackError(null);
    setIsSubmittingFeedback(true);

    const res = await businessService.submitBusinessReview({
      businessId,
      userId: user.id,
      rating: feedbackRating,
      comment: feedbackComment,
      authorName: profile?.full_name ?? null,
    });

    setIsSubmittingFeedback(false);
    if (res.error) {
      setFeedbackError(res.error);
      return;
    }

    setRatedTokenIds((prev) => ({ ...prev, [tokenId]: true }));
    setReviewingTokenId(null);
    setFeedbackComment('');
    setFeedbackRating(5);
  };

  const loadBookings = useCallback(
    async (page: number, append: boolean) => {
      if (!user?.id) {
        setBookings([]);
        setBookingsTotal(0);
        setBookingsHasMore(false);
        setIsLoadingBookings(false);
        setIsLoadingMoreBookings(false);
        return;
      }

      if (append) {
        setIsLoadingMoreBookings(true);
      } else {
        setIsLoadingBookings(true);
      }

      const res = await historyService.getCustomerBookingHistory({
        page,
        pageSize: PAGE_SIZE,
        statusFilter: bookingStatus,
        dateRange,
      });

      if (!res.connected) {
        setBookings([]);
        setBookingsError(null);
        setIsLoadingBookings(false);
        setIsLoadingMoreBookings(false);
        return;
      }

      if (res.error || !res.data) {
        setBookingsError(res.error ?? 'Unable to load booking history.');
        setIsLoadingBookings(false);
        setIsLoadingMoreBookings(false);
        return;
      }

      setBookings((prev) => (append ? [...prev, ...res.data!.items] : res.data!.items));
      setBookingsPage(res.data.page);
      setBookingsTotal(res.data.totalCount);
      setBookingsHasMore(res.data.hasMore);
      setBookingsError(null);
      setIsLoadingBookings(false);
      setIsLoadingMoreBookings(false);
    },
    [user?.id, bookingStatus, dateRange]
  );

  const loadOrders = useCallback(
    async (page: number, append: boolean) => {
      if (!user?.id) {
        setOrders([]);
        setOrdersTotal(0);
        setOrdersHasMore(false);
        setIsLoadingOrders(false);
        setIsLoadingMoreOrders(false);
        return;
      }

      if (append) {
        setIsLoadingMoreOrders(true);
      } else {
        setIsLoadingOrders(true);
      }

      const res = await historyService.getCustomerOrderHistory({
        page,
        pageSize: PAGE_SIZE,
        statusFilter: orderStatus,
        dateRange,
      });

      if (!res.connected) {
        setOrders([]);
        setOrdersError(null);
        setIsLoadingOrders(false);
        setIsLoadingMoreOrders(false);
        return;
      }

      if (res.error || !res.data) {
        setOrdersError(res.error ?? 'Unable to load order history.');
        setIsLoadingOrders(false);
        setIsLoadingMoreOrders(false);
        return;
      }

      setOrders((prev) => (append ? [...prev, ...res.data!.items] : res.data!.items));
      setOrdersPage(res.data.page);
      setOrdersTotal(res.data.totalCount);
      setOrdersHasMore(res.data.hasMore);
      setOrdersError(null);
      setIsLoadingOrders(false);
      setIsLoadingMoreOrders(false);
    },
    [user?.id, orderStatus, dateRange]
  );

  useEffect(() => {
    void loadBookings(1, false);
  }, [loadBookings]);

  useEffect(() => {
    void loadOrders(1, false);
  }, [loadOrders]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredBookings = useMemo(() => {
    if (!normalizedQuery) return bookings;
    return bookings.filter(({ token }) => {
      const haystack = [
        token.display_token,
        String(token.token_number),
        token.business_name,
        token.service_name,
        token.counter_name,
        token.status_reason,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [bookings, normalizedQuery]);

  const filteredOrders = useMemo(() => {
    if (!normalizedQuery) return orders;
    return orders.filter(({ order }) => {
      const billNum = getDigitalBillNumber(order);
      const itemNames = order.items.map((item) => item.name).join(' ');
      const haystack = [billNum, order.business_name, itemNames, order.order_status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [orders, normalizedQuery]);

  const handleRefresh = () => {
    if (activeTab === 'bookings') {
      void loadBookings(1, false);
    } else {
      void loadOrders(1, false);
    }
  };

  const isRefreshingActiveTab =
    activeTab === 'bookings' ? isLoadingBookings : isLoadingOrders;

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        <PageHeader
          title={t('history.title')}
          description={t('history.description')}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/tokens"
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Ticket className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>{t('nav.myTokens')}</span>
              </Link>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshingActiveTab}
                className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isRefreshingActiveTab ? 'animate-spin' : ''}`}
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
            description="Booking and order history require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
          />
        ) : null}

        {/* Segmented Tab Bar */}
        <div
          role="tablist"
          aria-label="History categories"
          className="sq-theme-segment grid grid-cols-2 gap-1.5 rounded-2xl border p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bookings'}
            onClick={() => setActiveTab('bookings')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
              activeTab === 'bookings'
                ? 'sq-btn-primary'
                : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)] hover:bg-[var(--sq-surface-soft)]'
            }`}
          >
            <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('history.tabBookings')}</span>
            <span className="font-mono text-xs opacity-85">({bookingsTotal})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'orders'}
            onClick={() => setActiveTab('orders')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
              activeTab === 'orders'
                ? 'sq-btn-primary'
                : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)] hover:bg-[var(--sq-surface-soft)]'
            }`}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('history.tabOrders')}</span>
            <span className="font-mono text-xs opacity-85">({ordersTotal})</span>
          </button>
        </div>

        {/* Search, Date Range & Status Filter Controls */}
        <section className="sq-glass-card p-4 sm:p-5 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5 relative">
              <label htmlFor="history-search" className="sr-only">
                {t('history.searchPlaceholder')}
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--sq-text-subtle)]"
                aria-hidden="true"
              />
              <input
                id="history-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('history.searchPlaceholder')}
                className="sq-input w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="history-date-filter" className="sr-only">
                Date range
              </label>
              <div className="relative">
                <Calendar
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--sq-accent)]"
                  aria-hidden="true"
                />
                <select
                  id="history-date-filter"
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as HistoryDateRange)}
                  className="sq-input w-full min-h-[44px] pl-9 pr-3 py-2 text-sm"
                >
                  <option value="all">{t('history.dateAll')}</option>
                  <option value="today">{t('history.dateToday')}</option>
                  <option value="7d">{t('history.date7Days')}</option>
                  <option value="30d">{t('history.date30Days')}</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-4">
              {activeTab === 'bookings' ? (
                <>
                  <label htmlFor="history-booking-status" className="sr-only">
                    Booking status filter
                  </label>
                  <select
                    id="history-booking-status"
                    value={bookingStatus}
                    onChange={(e) =>
                      setBookingStatus(e.target.value as BookingHistoryStatusFilter)
                    }
                    className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
                  >
                    <option value="all">{t('history.filterAll')}</option>
                    <option value="waiting">{t('history.filterWaiting')}</option>
                    <option value="completed">{t('history.filterCompleted')}</option>
                    <option value="cancelled">{t('history.filterCancelled')}</option>
                    <option value="no_show">{t('history.filterNoShow')}</option>
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor="history-order-status" className="sr-only">
                    Order status filter
                  </label>
                  <select
                    id="history-order-status"
                    value={orderStatus}
                    onChange={(e) => setOrderStatus(e.target.value as OrderHistoryStatusFilter)}
                    className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
                  >
                    <option value="all">{t('history.filterAll')}</option>
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="preparing">Preparing</option>
                    <option value="ready">Ready for Pickup</option>
                    <option value="completed">{t('history.filterCompleted')}</option>
                    <option value="cancelled">{t('history.filterCancelled')}</option>
                  </select>
                </>
              )}
            </div>
          </div>

          <p className="text-xs text-[var(--sq-text-muted)]">
            {activeTab === 'bookings'
              ? t('history.showingCount', {
                  shown: filteredBookings.length,
                  total: bookingsTotal,
                })
              : t('history.showingCount', {
                  shown: filteredOrders.length,
                  total: ordersTotal,
                })}
          </p>
        </section>

        {/* Tab 1: Queue Booking & Token History */}
        {activeTab === 'bookings' ? (
          <section className="space-y-4">
            {bookingsError ? (
              <StatusSurface
                tone="error"
                title="Unable to load booking history"
                description={bookingsError}
              />
            ) : null}

            {isLoadingBookings ? (
              <div className="space-y-3" role="status" aria-live="polite">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="sq-glass-card h-28 animate-pulse" />
                ))}
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="sq-wellness-surface rounded-3xl border p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2.5 text-[var(--sq-text-strong)] font-bold text-base">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl sq-pastel-lavender">
                    <History className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
                  </span>
                  <span>{t('history.emptyBookingsTitle')}</span>
                </div>
                <p className="text-sm text-[var(--sq-text-muted)] max-w-xl leading-relaxed">
                  {t('history.emptyBookingsDesc')}
                </p>
                <Link
                  to="/explore"
                  className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  {t('tokens.exploreServices')}
                </Link>
              </div>
            ) : (
              <>
                <div className="space-y-3.5">
                  {filteredBookings.map(({ token, businessUnavailable }) => {
                    const meta = TOKEN_STATUS_META[token.status];
                    const localizedStatus = getLocalizedTokenStatusLabel(language, token.status);
                    const shopLink =
                      !businessUnavailable && token.business_slug
                        ? `/shop/${encodeURIComponent(token.business_slug)}`
                        : !businessUnavailable
                          ? `/business-profile/${encodeURIComponent(token.business_id)}`
                          : null;

                    return (
                      <article
                        key={token.id}
                        className="sq-glass-card p-5 space-y-3.5"
                      >
                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <span className="text-xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                                {token.display_token}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-bold ${meta.bgClass} ${meta.textClass}`}
                              >
                                {localizedStatus}
                              </span>
                              {isPriorityToken(token) ? (
                                <span className="sq-pastel-lavender inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold text-[var(--sq-accent-2)]">
                                  <HeartHandshake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{t('priority.badge')}</span>
                                </span>
                              ) : null}
                            </div>

                            {shopLink ? (
                              <Link
                                to={shopLink}
                                className="block text-sm sm:text-base font-bold text-[var(--sq-text-strong)] hover:text-[var(--sq-accent)] hover:underline truncate"
                              >
                                {token.business_name}
                              </Link>
                            ) : (
                              <p className="text-sm sm:text-base font-semibold text-[var(--sq-text-muted)]">
                                {t('history.businessUnavailable')}
                              </p>
                            )}
                          </div>

                          <div className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)] shrink-0 sm:text-right">
                            <div>
                              {new Date(token.created_at).toLocaleDateString(
                                language === 'hi' ? 'hi-IN' : 'en-IN',
                                { year: 'numeric', month: 'short', day: 'numeric' }
                              )}
                            </div>
                            <div>
                              {new Date(token.created_at).toLocaleTimeString(
                                language === 'hi' ? 'hi-IN' : 'en-IN',
                                { hour: 'numeric', minute: '2-digit' }
                              )}
                            </div>
                          </div>
                        </div>

                        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 pt-3 border-t border-[var(--sq-border)] text-xs">
                          <div>
                            <dt className="text-[var(--sq-text-subtle)] font-medium">
                              {t('history.serviceLabel')}
                            </dt>
                            <dd className="text-[var(--sq-text-strong)] font-semibold mt-0.5">
                              {token.service_name || 'Standard Queue'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--sq-text-subtle)] font-medium">
                              {t('history.counterLabel')}
                            </dt>
                            <dd className="text-[var(--sq-text-strong)] font-semibold mt-0.5">
                              {token.counter_name || 'Any Counter'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--sq-text-subtle)] font-medium">
                              {token.completed_at
                                ? t('history.completedAtLabel')
                                : t('history.bookedAtLabel')}
                            </dt>
                            <dd className="font-mono tabular-nums text-[var(--sq-text)] mt-0.5">
                              {new Date(token.completed_at ?? token.created_at).toLocaleString(
                                language === 'hi' ? 'hi-IN' : 'en-IN',
                                {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                }
                              )}
                            </dd>
                          </div>
                        </dl>

                        {token.status_reason ? (
                          <p className="text-xs text-[var(--sq-text-muted)] sq-theme-muted-box rounded-xl px-3.5 py-2.5 border">
                            <span className="font-semibold text-[var(--sq-text-strong)]">
                              {t('history.reasonLabel')}:
                            </span>{' '}
                            {token.status_reason}
                          </p>
                        ) : null}

                        {/* Post-Service Feedback & Book Again */}
                        {!businessUnavailable && (token.status === 'completed' || shopLink) ? (
                          <div className="pt-2 border-t border-[var(--sq-border-subtle)] space-y-2">
                            {token.status === 'completed' && ratedTokenIds[token.id] ? (
                              <p className="text-xs font-semibold text-[var(--sq-success-text)]">
                                ★ Thank you! Your feedback has been submitted.
                              </p>
                            ) : token.status === 'completed' && reviewingTokenId === token.id ? (
                              <form
                                onSubmit={(e) =>
                                  void handleSubmitVisitFeedback(e, token.id, token.business_id)
                                }
                                className="space-y-3 rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[var(--sq-text-strong)]">
                                    Rate your visit to {token.business_name}
                                  </span>
                                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Visit rating">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                      <button
                                        key={star}
                                        type="button"
                                        onClick={() => setFeedbackRating(star)}
                                        aria-label={`Rate ${star} stars`}
                                        className="p-0.5 cursor-pointer"
                                      >
                                        <Star
                                          className={`h-4 w-4 ${
                                            star <= feedbackRating
                                              ? 'fill-amber-400 text-amber-400'
                                              : 'text-[var(--sq-text-subtle)]'
                                          }`}
                                        />
                                      </button>
                                    ))}
                                    <span className="ml-1 text-xs font-mono font-bold text-[var(--sq-text)]">
                                      {feedbackRating}/5
                                    </span>
                                  </div>
                                </div>
                                <textarea
                                  rows={2}
                                  maxLength={500}
                                  value={feedbackComment}
                                  onChange={(e) => setFeedbackComment(e.target.value)}
                                  placeholder="Share optional feedback about your wait time or service..."
                                  className="sq-input w-full px-3 py-2 text-xs"
                                />
                                {feedbackError ? (
                                  <p role="alert" className="text-xs text-[var(--sq-danger-text)]">
                                    {feedbackError}
                                  </p>
                                ) : null}
                                <div className="flex items-center gap-2">
                                  <button
                                    type="submit"
                                    disabled={isSubmittingFeedback}
                                    className="sq-btn-primary inline-flex min-h-[36px] items-center justify-center rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                                  >
                                    {isSubmittingFeedback ? 'Submitting...' : 'Submit Feedback'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewingTokenId(null);
                                      setFeedbackError(null);
                                    }}
                                    className="sq-btn-secondary inline-flex min-h-[36px] items-center justify-center rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="flex flex-wrap items-center gap-4">
                                {token.status === 'completed' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewingTokenId(token.id);
                                      setFeedbackRating(5);
                                      setFeedbackComment('');
                                      setFeedbackError(null);
                                    }}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:underline cursor-pointer"
                                  >
                                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Leave Visit Feedback</span>
                                  </button>
                                ) : null}
                                {shopLink ? (
                                  <Link
                                    to={shopLink}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)] hover:underline"
                                  >
                                    <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{t('tokens.bookAgain')}</span>
                                  </Link>
                                ) : null}
                              </div>
                            )}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>

                {bookingsHasMore ? (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => void loadBookings(bookingsPage + 1, true)}
                      disabled={isLoadingMoreBookings}
                      className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                    >
                      {isLoadingMoreBookings ? t('history.loadingMore') : t('history.loadMore')}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </section>
        ) : (
          /* Tab 2: Orders & Digital Bills History */
          <section className="space-y-4">
            {ordersError ? (
              <StatusSurface
                tone="error"
                title="Unable to load order history"
                description={ordersError}
              />
            ) : null}

            {isLoadingOrders ? (
              <div className="space-y-3" role="status" aria-live="polite">
                {[1, 2].map((i) => (
                  <div key={i} className="sq-glass-card h-32 animate-pulse" />
                ))}
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="sq-wellness-surface rounded-3xl border p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2.5 text-[var(--sq-text-strong)] font-bold text-base">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl sq-pastel-peach">
                    <ShoppingBag className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                  </span>
                  <span>{t('history.emptyOrdersTitle')}</span>
                </div>
                <p className="text-sm text-[var(--sq-text-muted)] max-w-xl leading-relaxed">
                  {t('history.emptyOrdersDesc')}
                </p>
                <Link
                  to="/explore"
                  className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  {t('tokens.exploreServices')}
                </Link>
              </div>
            ) : (
              <>
                <div className="space-y-3.5">
                  {filteredOrders.map(({ order, businessUnavailable }) => {
                    const billNumber = getDigitalBillNumber(order);
                    const orderMeta = ORDER_STATUS_META[order.order_status];
                    const paymentMeta = PAYMENT_STATUS_META[order.payment_status];
                    const shopLink =
                      !businessUnavailable && order.business_slug
                        ? `/shop/${encodeURIComponent(order.business_slug)}`
                        : !businessUnavailable
                          ? `/business-profile/${encodeURIComponent(order.business_id)}`
                          : null;

                    return (
                      <article
                        key={order.id}
                        className="sq-glass-card p-5 space-y-3.5"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--sq-border)] pb-3.5">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {shopLink ? (
                                <Link
                                  to={shopLink}
                                  className="text-base font-bold text-[var(--sq-text-strong)] hover:text-[var(--sq-accent)] hover:underline truncate"
                                >
                                  {order.business_name}
                                </Link>
                              ) : (
                                <span className="text-base font-semibold text-[var(--sq-text-muted)]">
                                  {t('history.businessUnavailable')}
                                </span>
                              )}
                              <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono text-xs text-[var(--sq-text-muted)]">
                                Bill #{billNumber}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className={`font-bold ${orderMeta.textClass}`}>
                                {orderMeta.label}
                              </span>
                              <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                                ·
                              </span>
                              <span className={`font-semibold ${paymentMeta.textClass}`}>
                                {paymentMeta.label}
                              </span>
                              <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[var(--sq-text-muted)]">
                                {formatPaymentMethodLabel(order.payment_method)}
                              </span>
                              <span className="text-[var(--sq-text-subtle)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                                {new Date(order.created_at).toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="text-base font-mono tabular-nums font-extrabold text-[var(--sq-text-strong)]">
                              {formatCurrencyAmount(order.total_amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedBill(order)}
                              className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              <Receipt className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                              <span>{t('history.openBill')}</span>
                            </button>
                          </div>
                        </div>

                        <ul className="divide-y divide-[var(--sq-border)] text-sm">
                          {order.items.map((item, idx) => (
                            <li
                              key={`${item.product_id || item.name}-${idx}`}
                              className="py-1.5 flex items-center justify-between gap-4"
                            >
                              <span className="text-[var(--sq-text)] min-w-0 truncate">
                                <span className="font-mono tabular-nums text-[var(--sq-text-muted)] mr-2">
                                  {item.quantity}×
                                </span>
                                {item.name}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-[var(--sq-text-strong)] font-medium shrink-0">
                                {formatCurrencyAmount(item.line_total)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </article>
                    );
                  })}
                </div>

                {ordersHasMore ? (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => void loadOrders(ordersPage + 1, true)}
                      disabled={isLoadingMoreOrders}
                      className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                    >
                      {isLoadingMoreOrders ? t('history.loadingMore') : t('history.loadMore')}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </section>
        )}
      </div>

      <DigitalBillModal order={selectedBill} onClose={() => setSelectedBill(null)} />
    </div>
  );
}
