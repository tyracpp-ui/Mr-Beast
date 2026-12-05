import {
  isHospitalListing,
  normalizeBusinessCategory,
  type HealthcareSubfilter,
  type ServiceCategoryId,
} from '../lib/categories';
import { DEMO_DATA_SOURCE_MARKER } from '../lib/demo';
import {
  calculateHaversineKm,
  hasValidCoordinates,
  type Coordinates,
  type RadiusOptionValue,
} from '../lib/location';
import {
  isOpenStreetMapSourceLike,
  isPublicDirectorySourceLike,
  resolveBusinessVerificationAndBookingFlags,
} from '../lib/osmSafety';
import {
  evaluateOpenNowIst,
  isVerifiedBhopalCoordinate,
  type BusinessMediaAsset,
  type DataQualityStatus,
  type OperatingHourEntry,
  type PublicServiceCatalogItem,
} from '../lib/businessQualityEngine';
import {
  BHOPAL_46_AUDIT_BY_SLUG,
  BHOPAL_ENRICHED_BY_SLUG,
} from '../data/bhopalEnrichedDirectory';
import { clampPriorityRatio, DEFAULT_PRIORITY_RATIO } from '../lib/priority';
import { rankHealthcareBusinesses, type RankedBusinessItem } from '../lib/ranking';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import { mapProductRow } from './orderService';
import type {
  BusinessCounterItem,
  BusinessDiscoveryItem,
  BusinessProfileBundle,
  BusinessReviewItem,
  BusinessServiceItem,
  LocalityRecord,
  PaginatedResult,
  ServiceResult,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function toBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  return fallback;
}

const PUBLIC_BUSINESS_STATUSES_FULL = ['verified', 'bookable', 'active'] as const;
const PUBLIC_BUSINESS_STATUSES_STRICT = ['verified', 'bookable'] as const;

// Caches whether the database's business_status enum rejects `'active'` so we never hit 22P02 twice.
let cachedStatusFilterList: readonly string[] = PUBLIC_BUSINESS_STATUSES_FULL;

export function isEnumStatusInputError(message: string | null | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('invalid input value for enum') ||
    lower.includes('22p02') ||
    lower.includes('business_status')
  );
}

function sanitizeSafeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractSafePhotos(raw: Record<string, unknown>): string[] {
  const urls = new Set<string>();
  const add = (candidate: unknown) => {
    const safe = sanitizeSafeHttpUrl(candidate);
    if (safe) urls.add(safe);
  };
  if (Array.isArray(raw.photos)) {
    for (const item of raw.photos) {
      if (typeof item === 'string') {
        add(item);
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        add(obj.url ?? obj.src ?? obj.image_url);
      }
    }
  }
  for (const key of ['cover_image_url', 'image_url', 'photo_url', 'logo_url', 'banner_url']) {
    add(raw[key]);
  }
  return Array.from(urls).slice(0, 12);
}

export function mapBusinessRow(raw: Record<string, unknown>): BusinessDiscoveryItem {
  const flags = resolveBusinessVerificationAndBookingFlags(raw);
  const dataSource = toStringOrNull(raw.data_source);
  const name = toStringOrNull(raw.name) ?? 'Unnamed Business';
  const isDemo =
    toBoolean(raw.is_demo, false) ||
    (dataSource?.toLowerCase() ?? '') === DEMO_DATA_SOURCE_MARKER ||
    (flags.verification_status?.toLowerCase() ?? '') === 'demo_sandbox' ||
    name.toLowerCase().startsWith('[demo]');

  const lat = toNumberOrNull(raw.lat ?? raw.latitude);
  const lng = toNumberOrNull(raw.lng ?? raw.longitude);

  let openingHours: Record<string, string> | string | null = null;
  if (typeof raw.opening_hours === 'string' && raw.opening_hours.trim().length > 0) {
    openingHours = raw.opening_hours.trim();
  } else if (
    raw.opening_hours &&
    typeof raw.opening_hours === 'object' &&
    !Array.isArray(raw.opening_hours)
  ) {
    const entries: Array<[string, string]> = [];
    for (const [k, val] of Object.entries(raw.opening_hours as Record<string, unknown>)) {
      if (typeof val === 'string' && val.trim().length > 0) {
        entries.push([k, val.trim()]);
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        const obj = val as Record<string, unknown>;
        const open = typeof obj.open === 'string' ? obj.open.trim() : '';
        const close = typeof obj.close === 'string' ? obj.close.trim() : '';
        if (open && close) {
          entries.push([k, `${open} - ${close}`]);
        }
      }
    }
    if (entries.length > 0) {
      openingHours = Object.fromEntries(entries);
    }
  }

  const isPublicDirectory = isPublicDirectorySourceLike(raw);
  const slug = toStringOrNull(raw.slug);
  const audited =
    isPublicDirectory && slug ? BHOPAL_ENRICHED_BY_SLUG[slug.toLowerCase()] : undefined;
  const auditSnapshot =
    isPublicDirectory && slug ? BHOPAL_46_AUDIT_BY_SLUG[slug.toLowerCase()] : undefined;

  // Preserve strict contact stripping on OSM and generic unverified rows;
  // allow verified public branch contacts on audited `bhopal_public_directory_2026` rows.
  const stripUnverifiedContacts =
    flags.isOsm || (!flags.is_verified && flags.status === 'unverified' && !isPublicDirectory);

  const safeStringArray = (val: unknown): string[] =>
    Array.isArray(val)
      ? val.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];

  const rawOperatingHours = Array.isArray(raw.operating_hours)
    ? (raw.operating_hours as OperatingHourEntry[])
    : audited?.operating_hours;

  const rawPublicServices = Array.isArray(raw.public_services)
    ? (raw.public_services as PublicServiceCatalogItem[])
    : audited?.public_services;

  const rawMediaAssets = Array.isArray(raw.media_assets)
    ? (raw.media_assets as BusinessMediaAsset[])
    : audited?.media_assets;

  const mergedLat = lat ?? audited?.lat ?? null;
  const mergedLng = lng ?? audited?.lng ?? null;
  const coordsValid = hasValidCoordinates(mergedLat, mergedLng);

  const basePhotos = extractSafePhotos(raw);
  const combinedPhotos = Array.from(
    new Set([
      ...basePhotos,
      ...(rawMediaAssets ?? []).map((m) => m.url).filter((u) => Boolean(sanitizeSafeHttpUrl(u))),
    ])
  ).slice(0, 12);

  const logoUrl =
    sanitizeSafeHttpUrl(raw.logo_url) ??
    rawMediaAssets?.find((m) => m.media_type === 'logo')?.url ??
    null;
  const coverImageUrl =
    sanitizeSafeHttpUrl(raw.cover_image_url) ??
    rawMediaAssets?.find((m) => m.media_type !== 'logo')?.url ??
    null;

  return {
    id: String(raw.id),
    slug,
    name,
    category: toStringOrNull(raw.category) ?? 'other',
    subcategory: toStringOrNull(raw.subcategory ?? raw.sub_category),
    description: toStringOrNull(raw.description) ?? audited?.description ?? null,
    address: toStringOrNull(raw.address ?? raw.street_address),
    locality: toStringOrNull(raw.locality ?? raw.area),
    neighbourhood: toStringOrNull(raw.neighbourhood) ?? audited?.neighbourhood ?? null,
    ward: toStringOrNull(raw.ward),
    city: toStringOrNull(raw.city),
    pin_code: toStringOrNull(raw.pin_code) ?? audited?.pin_code ?? null,
    lat: coordsValid ? mergedLat : null,
    lng: coordsValid ? mergedLng : null,
    location_accuracy:
      (toStringOrNull(raw.location_accuracy) as BusinessDiscoveryItem['location_accuracy']) ??
      (audited?.location_accuracy ?? (coordsValid ? 'verified_osm_poi' : 'unverified_missing')),
    map_url: sanitizeSafeHttpUrl(raw.map_url) ?? audited?.map_url ?? null,
    phone: stripUnverifiedContacts
      ? null
      : toStringOrNull(raw.public_phone ?? raw.phone ?? raw.contact_phone) ?? audited?.phone ?? null,
    secondary_phone: stripUnverifiedContacts
      ? null
      : toStringOrNull(raw.secondary_phone) ?? audited?.secondary_phone ?? null,
    email: stripUnverifiedContacts
      ? null
      : toStringOrNull(raw.public_email ?? raw.email ?? raw.contact_email) ??
        audited?.public_email ??
        null,
    whatsapp_number: stripUnverifiedContacts
      ? null
      : toStringOrNull(raw.whatsapp_number) ?? audited?.whatsapp_number ?? null,
    website: sanitizeSafeHttpUrl(raw.website ?? raw.website_url) ?? audited?.website ?? null,
    logo_url: logoUrl,
    cover_image_url: coverImageUrl,
    photos: combinedPhotos,
    opening_hours: openingHours ?? audited?.opening_hours_summary ?? null,
    opening_hours_verified:
      typeof raw.opening_hours_verified === 'boolean'
        ? raw.opening_hours_verified
        : Boolean(audited?.opening_hours_verified),
    operating_hours: rawOperatingHours,
    public_services: rawPublicServices,
    facilities:
      safeStringArray(raw.facilities).length > 0
        ? safeStringArray(raw.facilities)
        : audited?.facilities ?? [],
    specializations:
      safeStringArray(raw.specializations).length > 0
        ? safeStringArray(raw.specializations)
        : audited?.specializations ?? [],
    accessibility_info:
      toStringOrNull(raw.accessibility_info) ?? audited?.accessibility_info ?? null,
    media_assets: rawMediaAssets,
    source_url: sanitizeSafeHttpUrl(raw.source_url) ?? audited?.source_url ?? null,
    data_collected_at: toStringOrNull(raw.data_collected_at) ?? audited?.data_collected_at ?? null,
    quality_status:
      (toStringOrNull(raw.quality_status) as DataQualityStatus | null) ??
      auditSnapshot?.qualityStatus ??
      null,
    data_confidence_score:
      toNumberOrNull(raw.data_confidence_score) ?? auditSnapshot?.confidenceScore ?? null,
    last_verified_at: toStringOrNull(raw.last_verified_at) ?? audited?.data_collected_at ?? null,
    is_verified: isPublicDirectory ? false : flags.is_verified,
    verification_status: isPublicDirectory ? 'unverified' : flags.verification_status,
    status: isPublicDirectory ? 'unverified' : flags.status,
    data_source: dataSource,
    is_demo: isPublicDirectory ? false : isDemo,
    is_active: isPublicDirectory ? false : flags.is_active,
    supports_smartq_booking: isPublicDirectory ? false : flags.supports_smartq_booking,
    queue_paused: toBoolean(raw.queue_paused, false),
    no_show_grace_minutes: Math.max(1, Math.floor(toNumberOrNull(raw.no_show_grace_minutes) ?? 5)),
    priority_enabled: toBoolean(raw.priority_enabled, true),
    priority_ratio: clampPriorityRatio(toNumberOrNull(raw.priority_ratio) ?? DEFAULT_PRIORITY_RATIO),
    consecutive_priority_served: Math.max(
      0,
      Math.floor(toNumberOrNull(raw.consecutive_priority_served) ?? 0)
    ),
    public_display_enabled: toBoolean(raw.public_display_enabled, true),
    average_rating: toNumberOrNull(raw.average_rating ?? raw.rating_avg ?? raw.rating),
    review_count: Math.max(0, Math.floor(toNumberOrNull(raw.review_count ?? raw.reviews_count) ?? 0)),
    active_services_count: Math.max(
      0,
      Math.floor(toNumberOrNull(raw.active_services_count ?? raw.services_count) ?? 0)
    ),
    created_at: toStringOrNull(raw.created_at),
  };
}

function mapServiceRow(raw: Record<string, unknown>): BusinessServiceItem {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    name: toStringOrNull(raw.name) ?? 'Service',
    description: toStringOrNull(raw.description),
    estimated_duration_minutes: toNumberOrNull(
      raw.estimated_duration_min ??
        raw.estimated_duration_minutes ??
        raw.avg_duration_minutes ??
        raw.duration_minutes
    ),
    fee_amount: toNumberOrNull(raw.fee_amount ?? raw.price ?? raw.fee),
    currency: toStringOrNull(raw.currency) ?? 'INR',
    is_active: toBoolean(raw.is_active, true),
  };
}

function mapCounterRow(raw: Record<string, unknown>): BusinessCounterItem {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    name: toStringOrNull(raw.name) ?? 'Counter',
    counter_number: toStringOrNull(raw.counter_number ?? raw.code),
    status: toStringOrNull(raw.status),
    is_active: toBoolean(raw.is_active, true),
  };
}

function mapReviewRow(raw: Record<string, unknown>): BusinessReviewItem {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    user_id: toStringOrNull(raw.user_id ?? raw.customer_id),
    author_name: toStringOrNull(raw.author_name ?? raw.reviewer_name),
    rating: Math.min(5, Math.max(1, toNumberOrNull(raw.rating) ?? 0)),
    comment: toStringOrNull(raw.comment ?? raw.review_text ?? raw.content),
    is_visible:
      typeof raw.is_hidden === 'boolean' ? !raw.is_hidden : toBoolean(raw.is_visible, true),
    created_at: toStringOrNull(raw.created_at),
  };
}

function matchesLocalityName(
  businessLocality: string | null | undefined,
  selectedLocalityName: string | null | undefined
): boolean {
  if (!businessLocality || !selectedLocalityName) return false;
  const biz = businessLocality.trim().toLowerCase();
  const sel = selectedLocalityName.trim().toLowerCase();
  if (!biz || !sel || sel.includes('all bhopal')) return false;
  return biz.includes(sel) || sel.includes(biz);
}

export type DemoListingFilter = 'all' | 'real_only' | 'demo_only';

export interface SearchBusinessesParams {
  query?: string;
  category?: ServiceCategoryId | null;
  subcategory?: string | null;
  healthcareSubfilter?: HealthcareSubfilter;
  userCoords?: Coordinates | null;
  localityName?: string | null;
  localityFilter?: string | null;
  radiusKm?: RadiusOptionValue;
  demoFilter?: DemoListingFilter;
  openNowOnly?: boolean;
  verifiedInfoOnly?: boolean;
  hasPublicContactOnly?: boolean;
  nowDate?: Date;
  page?: number;
  pageSize?: number;
}

export function isOsmUnverifiedBusiness(
  business:
    | Pick<BusinessDiscoveryItem, 'data_source' | 'status' | 'is_verified' | 'verification_status'>
    | null
    | undefined
): boolean {
  if (!business) return false;
  if (isOpenStreetMapSourceLike(business)) return true;
  return (
    !business.is_verified &&
    (business.status ?? '').toLowerCase() === 'unverified' &&
    (business.data_source ?? '').toLowerCase() === 'openstreetmap_overpass'
  );
}

function matchesSearchQuery(
  business: BusinessDiscoveryItem,
  rawQuery: string | undefined
): boolean {
  const term = (rawQuery ?? '').trim().toLowerCase();
  if (!term) return true;
  const haystack = [
    business.name,
    business.locality,
    business.address,
    business.ward,
    business.city,
    business.category,
    business.subcategory,
  ]
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .toLowerCase();
  return haystack.includes(term);
}

/**
 * Pure filtering, distance computation, and deterministic sorting/ranking pipeline.
 * Exported for unit testing and used directly by `businessService.searchBusinesses`.
 */
export function filterAndRankBusinesses(
  businesses: BusinessDiscoveryItem[],
  params: SearchBusinessesParams
): RankedBusinessItem[] {
  let mapped = businesses;

  if (params.query && params.query.trim().length > 0) {
    mapped = mapped.filter((b) => matchesSearchQuery(b, params.query));
  }

  if (params.demoFilter === 'real_only') {
    mapped = mapped.filter((b) => !b.is_demo);
  } else if (params.demoFilter === 'demo_only') {
    mapped = mapped.filter((b) => Boolean(b.is_demo));
  }

  if (params.category) {
    mapped = mapped.filter((b) => normalizeBusinessCategory(b.category) === params.category);
  }

  if (params.subcategory && params.subcategory.trim().length > 0) {
    const subLower = params.subcategory.trim().toLowerCase();
    mapped = mapped.filter(
      (b) => (b.subcategory ?? '').trim().toLowerCase() === subLower
    );
  }

  if (params.localityFilter && params.localityFilter.trim().length > 0) {
    mapped = mapped.filter((b) => matchesLocalityName(b.locality, params.localityFilter));
  }

  if (params.category === 'healthcare' && params.healthcareSubfilter === 'hospitals') {
    mapped = mapped.filter((b) => isHospitalListing(b.category, b.subcategory, b.name));
  }

  if (params.openNowOnly) {
    const evalDate = params.nowDate ?? new Date();
    mapped = mapped.filter((b) => {
      if (!b.opening_hours_verified || !b.operating_hours || b.operating_hours.length === 0) {
        return false;
      }
      return evaluateOpenNowIst(b.operating_hours, evalDate).isOpen === true;
    });
  }

  if (params.verifiedInfoOnly) {
    mapped = mapped.filter((b) => b.is_verified || b.quality_status === 'VERIFIED');
  }

  if (params.hasPublicContactOnly) {
    mapped = mapped.filter((b) =>
      Boolean(b.phone || b.secondary_phone || b.email || b.whatsapp_number)
    );
  }

  const withDistance = mapped.map((business) => {
    const distanceKm =
      params.userCoords &&
      hasValidCoordinates(business.lat, business.lng) &&
      isVerifiedBhopalCoordinate(business.lat, business.lng)
        ? calculateHaversineKm(params.userCoords, {
            lat: business.lat,
            lng: business.lng as number,
          })
        : null;

    return {
      ...business,
      distanceKm,
    };
  });

  const radiusFiltered =
    typeof params.radiusKm === 'number' && params.userCoords
      ? withDistance.filter((item) => {
          if (typeof item.distanceKm === 'number') {
            return item.distanceKm <= params.radiusKm!;
          }
          // Keep unmapped businesses only if their locality explicitly matches the selected area
          return matchesLocalityName(item.locality, params.localityName);
        })
      : withDistance;

  if (params.category === 'healthcare') {
    return rankHealthcareBusinesses(radiusFiltered);
  }

  return radiusFiltered
    .map((item) => ({ ...item, ranking: null }))
    .sort((a, b) => {
      // Prioritize exact locality text matches when coordinates are absent
      const aLocMatch = matchesLocalityName(a.locality, params.localityName) ? 1 : 0;
      const bLocMatch = matchesLocalityName(b.locality, params.localityName) ? 1 : 0;

      if (typeof a.distanceKm === 'number' && typeof b.distanceKm === 'number') {
        if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      } else if (typeof a.distanceKm === 'number') {
        return -1;
      } else if (typeof b.distanceKm === 'number') {
        return 1;
      } else if (aLocMatch !== bLocMatch) {
        return bLocMatch - aLocMatch;
      }
      return a.name.localeCompare(b.name);
    });
}

export const businessService = {
  /**
   * Queries published businesses from public.businesses with enum-safe status filtering,
   * accurate client-aware pagination, Haversine distance sorting, locality matching,
   * and deterministic SmartQ Hospital ranking. Never fabricates sample businesses.
   */
  async searchBusinesses(
    params: SearchBusinessesParams = {}
  ): Promise<ServiceResult<PaginatedResult<RankedBusinessItem>>> {
    const client = getSupabaseClient();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(250, Math.max(1, params.pageSize ?? 12));

    if (!client) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: NOT_CONNECTED_ERROR,
        connected: false,
      };
    }

    const trimmedQuery = params.query?.trim();
    const sanitizedTerm = trimmedQuery ? trimmedQuery.replace(/[%_,()]/g, ' ').trim() : '';

    // Fetch a generous window before client-side category/radius/distance sorting so page 1
    // never drops matching verified Bhopal businesses due to pre-filter `.range()` slicing.
    const fetchWindowLimit = Math.min(1000, Math.max(500, page * pageSize + pageSize));

    const executeQuery = async (statuses: readonly string[]) => {
      let dbQuery = client
        .from('businesses')
        .select('*')
        .in('status', [...statuses]);

      if (sanitizedTerm) {
        dbQuery = dbQuery.or(
          `name.ilike.%${sanitizedTerm}%,locality.ilike.%${sanitizedTerm}%,address.ilike.%${sanitizedTerm}%,category.ilike.%${sanitizedTerm}%,subcategory.ilike.%${sanitizedTerm}%`
        );
      }

      return dbQuery.order('created_at', { ascending: false }).limit(fetchWindowLimit);
    };

    const fetchSanitizedOsmListings = async (): Promise<BusinessDiscoveryItem[]> => {
      // Skip fetching non-demo OSM directory when user explicitly filtered to Demo Sandbox Only
      if (params.demoFilter === 'demo_only') return [];
      try {
        const response = await fetch('/api/public/osm-businesses', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) return [];
        const payload = (await response.json()) as {
          ok?: boolean;
          businesses?: Record<string, unknown>[];
        };
        if (!payload.ok || !Array.isArray(payload.businesses)) return [];
        return payload.businesses.map(mapBusinessRow);
      } catch {
        return [];
      }
    };

    const fetchSanitizedPublicDirectory = async (): Promise<BusinessDiscoveryItem[]> => {
      if (params.demoFilter === 'demo_only') return [];
      try {
        const response = await fetch('/api/public/directory-businesses', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) return [];
        const payload = (await response.json()) as {
          ok?: boolean;
          businesses?: Record<string, unknown>[];
        };
        if (!payload.ok || !Array.isArray(payload.businesses)) return [];
        return payload.businesses.map(mapBusinessRow);
      } catch {
        return [];
      }
    };

    const [publishedResult, publicDirectoryBusinesses, osmBusinesses] = await Promise.all([
      executeQuery(cachedStatusFilterList),
      fetchSanitizedPublicDirectory(),
      fetchSanitizedOsmListings(),
    ]);

    let { data, error } = publishedResult;

    // Enum resilience: if Postgres `business_status` enum does not contain `'active'`,
    // retry cleanly with `['verified', 'bookable']` and cache the working list.
    if (error && isEnumStatusInputError(error.message) && cachedStatusFilterList.length > 2) {
      cachedStatusFilterList = PUBLIC_BUSINESS_STATUSES_STRICT;
      const retry = await executeQuery(cachedStatusFilterList);
      data = retry.data;
      error = retry.error;
    }

    if (error && osmBusinesses.length === 0 && publicDirectoryBusinesses.length === 0) {
      return {
        data: { items: [], page, pageSize, totalCount: 0, hasMore: false },
        error: sanitizeSupabaseError(error.message),
        connected: true,
      };
    }

    const publishedMapped = ((data ?? []) as Record<string, unknown>[]).map(mapBusinessRow);

    // Deduplicate by business id, keeping published (verified/bookable) rows authoritative,
    // followed by audited Bhopal public directory rows, then OSM rows.
    const mergedById = new Map<string, BusinessDiscoveryItem>();
    for (const item of publishedMapped) {
      mergedById.set(item.id, item);
    }
    for (const dirItem of publicDirectoryBusinesses) {
      if (!mergedById.has(dirItem.id)) {
        mergedById.set(dirItem.id, dirItem);
      }
    }
    for (const osmItem of osmBusinesses) {
      if (!mergedById.has(osmItem.id)) {
        mergedById.set(osmItem.id, osmItem);
      }
    }

    const rankedAll = filterAndRankBusinesses(Array.from(mergedById.values()), params);

    const from = (page - 1) * pageSize;
    const pagedItems = rankedAll.slice(from, from + pageSize);
    const totalCount = rankedAll.length;
    const hasMore = from + pagedItems.length < totalCount;

    return {
      data: {
        items: pagedItems,
        page,
        pageSize,
        totalCount,
        hasMore,
      },
      error: null,
      connected: true,
    };
  },

  /**
   * Loads active Bhopal localities via the server `/api/localities` endpoint, which reads
   * `public.localities` under public anon RLS and returns HTTP 200 with an empty array when
   * the Phase 16A table has not been created yet (avoiding direct browser 404 errors).
   */
  async listActiveLocalities(): Promise<ServiceResult<LocalityRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    try {
      const response = await fetch('/api/localities', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return { data: [], error: null, connected: true };
      }

      const payload = (await response.json()) as {
        ok?: boolean;
        localities?: Array<Record<string, unknown>>;
      };

      const rows = (Array.isArray(payload.localities) ? payload.localities : []).map((row) => {
        const lat = toNumberOrNull(row.lat);
        const lng = toNumberOrNull(row.lng);
        return {
          id: String(row.id),
          slug: toStringOrNull(row.slug) ?? String(row.id),
          name: toStringOrNull(row.name) ?? 'Unnamed Area',
          ward: toStringOrNull(row.ward),
          city: toStringOrNull(row.city) ?? 'Bhopal',
          lat: hasValidCoordinates(lat, lng) ? lat : null,
          lng: hasValidCoordinates(lat, lng) ? lng : null,
          data_source: toStringOrNull(row.data_source),
          is_active: toBoolean(row.is_active, true),
          created_at: toStringOrNull(row.created_at),
        };
      });

      return { data: rows, error: null, connected: true };
    } catch {
      return { data: [], error: null, connected: true };
    }
  },

  /**
   * Fetches public business profile details along with active services,
   * counters, visible reviews, and in-stock products by slug (/shop/:slug) or id.
   */
  async getBusinessProfile(lookup: {
    slug?: string;
    id?: string;
  }): Promise<BusinessProfileBundle> {
    const client = getSupabaseClient();
    if (!client) {
      return {
        status: 'unconfigured',
        business: null,
        services: [],
        counters: [],
        reviews: [],
        products: [],
        errorMessage: NOT_CONNECTED_ERROR,
      };
    }

    const key = lookup.slug ? 'slug' : 'id';
    const value = (lookup.slug ?? lookup.id ?? '').trim();

    if (!value) {
      return {
        status: 'not_found',
        business: null,
        services: [],
        counters: [],
        reviews: [],
        products: [],
        errorMessage: 'No business identifier provided.',
      };
    }

    const runProfileQuery = async (statuses: readonly string[], caseInsensitive = false) => {
      const q = client.from('businesses').select('*').in('status', [...statuses]);
      if (caseInsensitive && key === 'slug') {
        return q.ilike('slug', value).maybeSingle();
      }
      return q.eq(key, value).maybeSingle();
    };

    let { data: businessRow, error: businessError } = await runProfileQuery(cachedStatusFilterList);

    if (
      businessError &&
      isEnumStatusInputError(businessError.message) &&
      cachedStatusFilterList.length > 2
    ) {
      cachedStatusFilterList = PUBLIC_BUSINESS_STATUSES_STRICT;
      const retry = await runProfileQuery(cachedStatusFilterList);
      businessRow = retry.data;
      businessError = retry.error;
    }

    if (!businessError && !businessRow && key === 'slug') {
      const ciRetry = await runProfileQuery(cachedStatusFilterList, true);
      if (!ciRetry.error && ciRetry.data) {
        businessRow = ciRetry.data;
      }
    }

    if (businessError) {
      return {
        status: 'error',
        business: null,
        services: [],
        counters: [],
        reviews: [],
        products: [],
        errorMessage: sanitizeSupabaseError(businessError.message),
      };
    }

    if (!businessRow) {
      // Fallback 1: unified sanitized public business profile API (handles both published + OSM listings)
      try {
        const publicRes = await fetch(`/api/public/business/${encodeURIComponent(value)}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (publicRes.ok) {
          const payload = (await publicRes.json()) as {
            ok?: boolean;
            business?: Record<string, unknown> | null;
            services?: Record<string, unknown>[];
            counters?: Record<string, unknown>[];
            reviews?: Record<string, unknown>[];
            products?: Record<string, unknown>[];
          };
          if (payload.ok && payload.business) {
            return {
              status: 'ok',
              business: mapBusinessRow(payload.business),
              services: Array.isArray(payload.services) ? payload.services.map(mapServiceRow) : [],
              counters: Array.isArray(payload.counters) ? payload.counters.map(mapCounterRow) : [],
              reviews: Array.isArray(payload.reviews) ? payload.reviews.map(mapReviewRow) : [],
              products: Array.isArray(payload.products) ? payload.products.map(mapProductRow) : [],
              errorMessage: null,
            };
          }
        }
      } catch {
        // Fall through to legacy OSM endpoint
      }

      // Fallback 2: sanitized unverified OpenStreetMap directory listings (non-bookable)
      try {
        const osmRes = await fetch(`/api/public/osm-businesses/${encodeURIComponent(value)}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (osmRes.ok) {
          const osmPayload = (await osmRes.json()) as {
            ok?: boolean;
            business?: Record<string, unknown> | null;
          };
          if (osmPayload.ok && osmPayload.business) {
            const osmBusiness = mapBusinessRow(osmPayload.business);
            return {
              status: 'ok',
              business: osmBusiness,
              services: [],
              counters: [],
              reviews: [],
              products: [],
              errorMessage: null,
            };
          }
        }
      } catch {
        // Fall through to standard not_found response
      }

      return {
        status: 'not_found',
        business: null,
        services: [],
        counters: [],
        reviews: [],
        products: [],
        errorMessage: 'We could not find a business matching this link.',
      };
    }

    const business = mapBusinessRow(businessRow as Record<string, unknown>);
    const isOsmListingRow = isOpenStreetMapSourceLike(business);
    const isDirectoryListingRow = isPublicDirectorySourceLike(business);

    if (
      !business.is_active &&
      !isOsmUnverifiedBusiness(business) &&
      !isOsmListingRow &&
      !isDirectoryListingRow
    ) {
      return {
        status: 'disabled',
        business,
        services: [],
        counters: [],
        reviews: [],
        products: [],
        errorMessage: 'This business profile is currently inactive or disabled.',
      };
    }

    if (isOsmListingRow || isDirectoryListingRow) {
      return {
        status: 'ok',
        business,
        services: [],
        counters: [],
        reviews: [],
        products: [],
        errorMessage: null,
      };
    }

    const [servicesRes, countersRes, reviewsRes, productsRes] = await Promise.all([
      client
        .from('services')
        .select('*')
        .eq('business_id', business.id)
        .eq('is_active', true)
        .limit(50),
      client
        .from('counters')
        .select('*')
        .eq('business_id', business.id)
        .eq('is_active', true)
        .limit(30),
      client
        .from('reviews')
        .select('*')
        .eq('business_id', business.id)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(20),
      client
        .from('products')
        .select('id, business_id, name, price, in_stock, created_at')
        .eq('business_id', business.id)
        .eq('in_stock', true)
        .order('name', { ascending: true })
        .limit(100),
    ]);

    const services = servicesRes.error
      ? []
      : ((servicesRes.data ?? []) as Record<string, unknown>[]).map(mapServiceRow);

    const counters = countersRes.error
      ? []
      : ((countersRes.data ?? []) as Record<string, unknown>[]).map(mapCounterRow);

    const reviews = reviewsRes.error
      ? []
      : ((reviewsRes.data ?? []) as Record<string, unknown>[]).map(mapReviewRow);

    const products = productsRes.error
      ? []
      : ((productsRes.data ?? []) as Record<string, unknown>[]).map(mapProductRow);

    return {
      status: 'ok',
      business,
      services,
      counters,
      reviews,
      products,
      errorMessage: null,
    };
  },

  /**
   * Submits a validated customer review (1–5 stars + optional comment) to `public.reviews`
   * under the signed-in user's RLS session.
   */
  async submitBusinessReview(params: {
    businessId: string;
    userId: string;
    authorName?: string | null;
    rating: number;
    comment?: string | null;
  }): Promise<ServiceResult<BusinessReviewItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const cleanRating = Math.round(Number(params.rating));
    if (!Number.isFinite(cleanRating) || cleanRating < 1 || cleanRating > 5) {
      return { data: null, error: 'Please select a star rating between 1 and 5.', connected: true };
    }

    const cleanComment = (params.comment ?? '').trim().slice(0, 1000) || null;

    let res = await client
      .from('reviews')
      .insert({
        business_id: params.businessId,
        customer_id: params.userId,
        rating: cleanRating,
        comment: cleanComment,
        is_hidden: false,
      })
      .select('*')
      .single();

    if (
      res.error &&
      (res.error.code === 'PGRST204' ||
        res.error.code === '42703' ||
        res.error.message.toLowerCase().includes('customer_id') ||
        res.error.message.toLowerCase().includes('is_hidden'))
    ) {
      res = await client
        .from('reviews')
        .insert({
          business_id: params.businessId,
          user_id: params.userId,
          rating: cleanRating,
          comment: cleanComment,
        })
        .select('*')
        .single();
    }

    if (res.error) {
      return {
        data: null,
        error: sanitizeSupabaseError(res.error.message),
        connected: true,
      };
    }

    return {
      data: mapReviewRow(res.data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },
};
