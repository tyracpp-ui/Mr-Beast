import { ChevronRight, FlaskConical, Heart, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { formatCategoryLabel } from '../lib/categories';
import { isDemoBusiness } from '../lib/demo';
import { useSavedItems } from '../lib/favorites';
import { formatDistanceKm, hasValidCoordinates } from '../lib/location';
import type { RankedBusinessItem } from '../lib/ranking';
import { isOsmUnverifiedBusiness } from '../services/businessService';

interface BusinessListCardProps {
  business: RankedBusinessItem;
}

export function BusinessListCard({ business }: BusinessListCardProps) {
  const { user } = useAuth();
  const { isFavorite, toggleFavorite } = useSavedItems(user?.id);
  const favorited = isFavorite(business.id);

  const profileUrl = business.slug
    ? `/shop/${encodeURIComponent(business.slug)}`
    : `/business-profile/${encodeURIComponent(business.id)}`;

  const formattedDistance = formatDistanceKm(business.distanceKm);
  const categoryLabel = formatCategoryLabel(business.category);
  const locationText = [business.locality, business.city].filter(Boolean).join(', ');
  const isRecommended = Boolean(business.ranking?.isRecommended);
  const isDemo = isDemoBusiness(business);
  const isOsmUnverified = isOsmUnverifiedBusiness(business);
  const hasCoords = hasValidCoordinates(business.lat, business.lng);
  const coordsLabel = hasCoords
    ? `${(business.lat as number).toFixed(4)}, ${(business.lng as number).toFixed(4)}`
    : null;

  return (
    <Link
      to={profileUrl}
      className="sq-theme-card sq-theme-card-interactive group block rounded-3xl border p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h3 className="text-base sm:text-[17px] font-bold text-[var(--sq-text-strong)] group-hover:text-[var(--sq-accent)] transition-colors truncate max-w-full">
              {business.name}
            </h3>
            {isDemo ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--sq-warn-text)] whitespace-nowrap">
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                Demo Sandbox
              </span>
            ) : null}
            {isRecommended && !isDemo && !isOsmUnverified ? (
              <span className="text-xs font-semibold text-[var(--sq-accent-2)] whitespace-nowrap">
                SmartQ Recommended
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--sq-text-muted)]">
            <span className="font-semibold text-[var(--sq-text)]">{categoryLabel}</span>
            <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
            <span
              className={
                isDemo
                  ? 'text-[var(--sq-warn-text)] font-semibold'
                  : isOsmUnverified
                    ? 'text-[var(--sq-text-subtle)] font-semibold'
                    : business.is_verified
                      ? 'text-[var(--sq-accent)] font-semibold'
                      : 'text-[var(--sq-text-subtle)]'
              }
            >
              {isDemo
                ? 'Demo Sandbox Listing'
                : isOsmUnverified
                  ? 'Map Listing'
                  : business.is_verified
                    ? 'Verified'
                    : 'Map Listing'}
            </span>
            {business.is_verified && business.supports_smartq_booking ? (
              <>
                <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                <span className="text-[var(--sq-accent-2)] font-semibold">SmartQ Booking</span>
              </>
            ) : isOsmUnverified ? (
              <>
                <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                <span className="text-[var(--sq-text-subtle)]">Booking disabled</span>
              </>
            ) : null}
          </div>

          {locationText || formattedDistance || coordsLabel ? (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--sq-text-muted)] pt-0.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--sq-accent)]" aria-hidden="true" />
              {locationText ? <span className="truncate max-w-full">{locationText}</span> : null}
              {locationText && formattedDistance ? (
                <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
              ) : null}
              {formattedDistance ? (
                <span className="font-mono font-semibold tabular-nums text-[var(--sq-text-strong)]">
                  {formattedDistance}
                </span>
              ) : null}
              {coordsLabel ? (
                <>
                  {locationText || formattedDistance ? (
                    <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                  ) : null}
                  <span className="font-mono text-[11px] tabular-nums text-[var(--sq-text-subtle)]">
                    {coordsLabel}
                  </span>
                </>
              ) : null}
            </div>
          ) : null}

          {business.average_rating !== null || business.review_count > 0 || business.ranking ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--sq-text-muted)] pt-0.5 font-mono tabular-nums">
              {business.average_rating !== null ? (
                <span>
                  Rating {business.average_rating.toFixed(1)} ({business.review_count}{' '}
                  {business.review_count === 1 ? 'review' : 'reviews'})
                </span>
              ) : null}
              {business.ranking ? (
                <>
                  {business.average_rating !== null ? (
                    <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                  ) : null}
                  <span className="text-[var(--sq-text-subtle)]">
                    Adj. {business.ranking.bayesianRating.toFixed(2)} · Score{' '}
                    {business.ranking.totalScore.toFixed(1)}
                  </span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0 mt-0.5">
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleFavorite(business.id);
            }}
            aria-pressed={favorited}
            aria-label={favorited ? `Remove ${business.name} from favourites` : `Save ${business.name} to favourites`}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl border transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] ${
              favorited
                ? 'border-rose-400/50 bg-rose-500/15 text-rose-400'
                : 'border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)] hover:text-rose-400 hover:border-rose-400/40'
            }`}
          >
            <Heart className={`h-4 w-4 ${favorited ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>

          <span
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--sq-accent-soft)] text-[var(--sq-accent)] border border-[var(--sq-accent-border)] group-hover:bg-[image:var(--sq-btn-gradient)] group-hover:text-[var(--sq-btn-text)] group-hover:border-transparent transition-all"
            aria-hidden="true"
          >
            <ChevronRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}
