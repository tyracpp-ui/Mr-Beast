import { ChevronRight, Clock, FlaskConical, Globe, Heart, MapPin, Phone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  evaluateOpenNowIst,
  isVerifiedBhopalCoordinate,
} from '../lib/businessQualityEngine';
import { formatCategoryLabel } from '../lib/categories';
import { isDemoBusiness } from '../lib/demo';
import { useSavedItems } from '../lib/favorites';
import { formatDistanceKm } from '../lib/location';
import { isPublicDirectorySourceLike } from '../lib/osmSafety';
import type { RankedBusinessItem } from '../lib/ranking';
import { isOsmUnverifiedBusiness } from '../services/businessService';

interface BusinessListCardProps {
  business: RankedBusinessItem;
}

export function BusinessListCard({ business }: BusinessListCardProps) {
  const { user } = useAuth();
  const { isFavorite, toggleFavorite } = useSavedItems(user?.id);
  const favorited = isFavorite(business.id);
  const [mediaFailed, setMediaFailed] = useState(false);

  const profileUrl = business.slug
    ? `/shop/${encodeURIComponent(business.slug)}`
    : `/business-profile/${encodeURIComponent(business.id)}`;

  const formattedDistance = formatDistanceKm(business.distanceKm);
  const categoryLabel = formatCategoryLabel(business.category);
  const subcategoryLabel =
    business.subcategory && business.subcategory.toLowerCase() !== categoryLabel.toLowerCase()
      ? business.subcategory
      : null;

  const localityPart = business.locality
    ? business.pin_code
      ? `${business.locality} (${business.pin_code})`
      : business.locality
    : null;
  const locationText = [localityPart, business.city].filter(Boolean).join(', ');

  const isRecommended = Boolean(business.ranking?.isRecommended);
  const isDemo = isDemoBusiness(business);
  const isOsmUnverified = isOsmUnverifiedBusiness(business);
  const isPublicDirectory =
    !business.is_verified && isPublicDirectorySourceLike(business);
  const hasVerifiedCoords = isVerifiedBhopalCoordinate(business.lat, business.lng);
  const coordsLabel = hasVerifiedCoords
    ? `${(business.lat as number).toFixed(4)}, ${(business.lng as number).toFixed(4)}`
    : null;

  const openNow =
    business.opening_hours_verified &&
    Array.isArray(business.operating_hours) &&
    business.operating_hours.length > 0
      ? evaluateOpenNowIst(business.operating_hours)
      : null;

  const showPublicContact = !isOsmUnverified && (business.is_verified || isPublicDirectory);
  const thumbnailUrl = !mediaFailed
    ? business.logo_url || business.cover_image_url || business.photos?.[0] || null
    : null;

  return (
    <Link
      to={profileUrl}
      className="sq-theme-card sq-theme-card-interactive group block rounded-3xl border p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {thumbnailUrl ? (
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] flex items-center justify-center p-1">
              <img
                src={thumbnailUrl}
                alt={`${business.name} logo`}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setMediaFailed(true)}
                className={
                  business.logo_url
                    ? 'max-h-full max-w-full object-contain'
                    : 'h-full w-full object-cover rounded-xl'
                }
              />
            </div>
          ) : null}

          <div className="space-y-1.5 min-w-0 flex-1">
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
              {isRecommended && !isDemo && !isOsmUnverified && !isPublicDirectory ? (
                <span className="text-xs font-semibold text-[var(--sq-accent-2)] whitespace-nowrap">
                  SmartQ Recommended
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--sq-text-muted)]">
              <span className="font-semibold text-[var(--sq-text)]">{categoryLabel}</span>
              {subcategoryLabel ? (
                <>
                  <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                  <span className="text-[var(--sq-text-muted)]">{subcategoryLabel}</span>
                </>
              ) : null}
              <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
              <span
                className={
                  isDemo
                    ? 'text-[var(--sq-warn-text)] font-semibold'
                    : business.is_verified && !isOsmUnverified
                      ? 'text-[var(--sq-accent)] font-semibold'
                      : 'text-[var(--sq-text-subtle)] font-semibold'
                }
              >
                {isDemo
                  ? 'Demo Sandbox Listing'
                  : business.is_verified && !isOsmUnverified
                    ? 'Verified SmartQ Partner'
                    : isPublicDirectory
                      ? 'Unverified Directory Listing'
                      : 'Map Listing'}
              </span>
              {business.is_verified && business.supports_smartq_booking && !isOsmUnverified ? (
                <>
                  <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                  <span className="text-[var(--sq-accent-2)] font-semibold">SmartQ Booking</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                  <span className="text-[var(--sq-text-subtle)]">Booking disabled</span>
                </>
              )}
            </div>

            {locationText || formattedDistance || coordsLabel || isPublicDirectory ? (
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
                ) : isPublicDirectory ? (
                  <>
                    {locationText ? (
                      <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                    ) : null}
                    <span className="text-[11px] text-[var(--sq-text-subtle)]">
                      Map pin unavailable
                    </span>
                  </>
                ) : null}
              </div>
            ) : null}

            {/* Verified Hours & Public Contact Row */}
            {openNow || isPublicDirectory || (showPublicContact && (business.phone || business.website)) ? (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--sq-text-muted)] pt-0.5">
                {openNow ? (
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      openNow.status === 'open'
                        ? 'text-[var(--sq-success-text)]'
                        : openNow.status === 'break'
                          ? 'text-[var(--sq-warn-text)]'
                          : 'text-[var(--sq-text-subtle)]'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{openNow.label}</span>
                  </span>
                ) : isPublicDirectory ? (
                  <span className="inline-flex items-center gap-1 text-[var(--sq-text-subtle)]">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Hours unverified</span>
                  </span>
                ) : null}

                {showPublicContact && business.phone ? (
                  <>
                    {openNow || isPublicDirectory ? (
                      <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums text-[var(--sq-text)]">
                      <Phone className="h-3 w-3 shrink-0 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>{business.phone}</span>
                    </span>
                  </>
                ) : null}

                {showPublicContact && business.website ? (
                  <>
                    {openNow || isPublicDirectory || business.phone ? (
                      <span aria-hidden="true" className="text-[var(--sq-border-strong)]">·</span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--sq-text-muted)]">
                      <Globe className="h-3 w-3 shrink-0 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>Website</span>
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
