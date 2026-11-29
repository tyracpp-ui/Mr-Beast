import type { BusinessDiscoveryItem } from '../services/types';

/**
 * Transparent, deterministic SmartQ Hospital Recommendation Ranking helper.
 *
 * Uses Bayesian review-confidence adjustment so low-review-count listings
 * cannot unfairly outrank well-reviewed hospitals, combined with:
 * - Distance proximity (Haversine km when coordinates exist)
 * - Active service availability
 * - SmartQ booking support / verification
 *
 * NOTE: Labels top-ranked listings as "SmartQ Recommended" for discovery convenience only;
 * this is NOT an official medical quality or clinical accreditation rating.
 */

const PRIOR_MEAN_RATING = 3.8; // C: neutral prior rating on a 5-point scale
const REVIEW_CONFIDENCE_WEIGHT = 25; // m: minimum reviews required to converge toward raw rating

export interface HospitalRankingBreakdown {
  totalScore: number;
  bayesianRating: number;
  reviewScore: number;
  distanceScore: number;
  serviceScore: number;
  bookingScore: number;
  isRecommended: boolean;
}

export interface RankedBusinessItem extends BusinessDiscoveryItem {
  distanceKm: number | null;
  ranking: HospitalRankingBreakdown | null;
}

export function calculateBayesianRating(
  averageRating: number | null | undefined,
  reviewCount: number | null | undefined
): number {
  const v = typeof reviewCount === 'number' && reviewCount > 0 ? reviewCount : 0;
  const r =
    typeof averageRating === 'number' && Number.isFinite(averageRating) && averageRating > 0
      ? Math.min(Math.max(averageRating, 0), 5)
      : PRIOR_MEAN_RATING;

  const adjusted =
    (v / (v + REVIEW_CONFIDENCE_WEIGHT)) * r +
    (REVIEW_CONFIDENCE_WEIGHT / (v + REVIEW_CONFIDENCE_WEIGHT)) * PRIOR_MEAN_RATING;

  return Math.round(adjusted * 100) / 100;
}

export function computeHospitalRanking(
  business: BusinessDiscoveryItem,
  distanceKm: number | null
): HospitalRankingBreakdown {
  // 1. Review-confidence score (0 - 45 points)
  const bayesianRating = calculateBayesianRating(business.average_rating, business.review_count);
  const reviewScore = Math.round((bayesianRating / 5) * 45 * 10) / 10;

  // 2. Distance proximity score (0 - 25 points)
  const distanceScore =
    typeof distanceKm === 'number' && Number.isFinite(distanceKm)
      ? Math.round(25 * Math.exp(-Math.max(distanceKm, 0) / 6) * 10) / 10
      : 10;

  // 3. Service availability score (0 - 15 points)
  const activeServicesCount =
    typeof business.active_services_count === 'number' && business.active_services_count > 0
      ? business.active_services_count
      : 0;
  const serviceScore = Math.min(activeServicesCount, 5) * 2 + (business.is_active ? 5 : 0);

  // 4. SmartQ booking support & verification score (0 - 15 points)
  const bookingScore = business.supports_smartq_booking
    ? 15
    : business.is_verified
      ? 6
      : 0;

  const totalScore = Math.round((reviewScore + distanceScore + serviceScore + bookingScore) * 10) / 10;

  return {
    totalScore,
    bayesianRating,
    reviewScore,
    distanceScore,
    serviceScore,
    bookingScore,
    isRecommended: false,
  };
}

/**
 * Applies deterministic SmartQ Hospital Recommendation Ranking and marks up to the top 3
 * qualified entries as "SmartQ Recommended".
 */
export function rankHealthcareBusinesses(
  items: Array<BusinessDiscoveryItem & { distanceKm: number | null }>
): RankedBusinessItem[] {
  const scored: RankedBusinessItem[] = items.map((item) => ({
    ...item,
    ranking: computeHospitalRanking(item, item.distanceKm),
  }));

  scored.sort((a, b) => {
    const scoreDiff = (b.ranking?.totalScore ?? 0) - (a.ranking?.totalScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;

    const reviewDiff = (b.review_count ?? 0) - (a.review_count ?? 0);
    if (reviewDiff !== 0) return reviewDiff;

    const distA = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const distB = b.distanceKm ?? Number.POSITIVE_INFINITY;
    if (distA !== distB) return distA - distB;

    return a.name.localeCompare(b.name);
  });

  let recommendedCount = 0;
  return scored.map((item) => {
    const qualifies =
      recommendedCount < 3 &&
      item.is_active &&
      (item.ranking?.totalScore ?? 0) >= 55 &&
      (item.is_verified || item.supports_smartq_booking || (item.review_count ?? 0) >= 5);

    if (qualifies && item.ranking) {
      recommendedCount += 1;
      return {
        ...item,
        ranking: {
          ...item.ranking,
          isRecommended: true,
        },
      };
    }

    return item;
  });
}
