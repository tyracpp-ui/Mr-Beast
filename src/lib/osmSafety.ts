export const OSM_SOURCE_REGEX =
  /(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass/i;

export const PUBLIC_DIRECTORY_DATA_SOURCE = 'bhopal_public_directory_2026';

const PUBLISHED_STATUS_SET = new Set(['verified', 'active', 'bookable']);
const NON_PUBLISHED_STATUS_SET = new Set(['unverified', 'pending', 'rejected']);

export type AllowedImportTargetStatus = 'unverified' | 'pending' | 'verified' | 'bookable';

function toTrimmedStrOrNull(value: unknown, maxLength = 300): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function toFiniteCoord(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function slugifyText(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

export function sanitizeHttpUrlValue(value: unknown): string | null {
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

export function extractSafePhotoUrls(raw: Record<string, unknown>): string[] {
  const urls = new Set<string>();
  const addCandidate = (candidate: unknown) => {
    const safe = sanitizeHttpUrlValue(candidate);
    if (safe) urls.add(safe);
  };

  if (Array.isArray(raw.photos)) {
    for (const item of raw.photos) {
      if (typeof item === 'string') {
        addCandidate(item);
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        addCandidate(obj.url ?? obj.src ?? obj.image_url);
      }
    }
  }

  for (const key of ['cover_image_url', 'image_url', 'photo_url', 'logo_url', 'banner_url']) {
    addCandidate(raw[key]);
  }

  return Array.from(urls).slice(0, 12);
}

export function sanitizeOpeningHoursValue(value: unknown): Record<string, string> | string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim().slice(0, 400);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim().length > 0) {
        entries.push([k.slice(0, 40), v.trim().slice(0, 120)]);
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        const obj = v as Record<string, unknown>;
        const open = typeof obj.open === 'string' ? obj.open.trim() : '';
        const close = typeof obj.close === 'string' ? obj.close.trim() : '';
        if (open && close) {
          entries.push([k.slice(0, 40), `${open} - ${close}`]);
        }
      }
    }
    if (entries.length > 0) {
      return Object.fromEntries(entries);
    }
  }
  return null;
}

export function isPublishedBusinessStatus(status: unknown): boolean {
  if (typeof status !== 'string') return false;
  return PUBLISHED_STATUS_SET.has(status.trim().toLowerCase());
}

/**
 * Authoritative detection for OpenStreetMap / Overpass imported listings across
 * any combination of `data_source`, `verification_status`, `source`, `provider`,
 * `dataset`, `origin`, or `osm_id`/`osm_type` metadata.
 */
export function isOpenStreetMapSourceLike(record: {
  data_source?: unknown;
  verification_status?: unknown;
  source?: unknown;
  provider?: unknown;
  dataset?: unknown;
  origin?: unknown;
  osm_id?: unknown;
  osm_type?: unknown;
} | null | undefined): boolean {
  if (!record || typeof record !== 'object') return false;

  if (
    (typeof record.osm_id === 'string' && record.osm_id.trim().length > 0) ||
    (typeof record.osm_id === 'number' && Number.isFinite(record.osm_id)) ||
    (typeof record.osm_type === 'string' && record.osm_type.trim().length > 0)
  ) {
    return true;
  }

  const combined = [
    record.data_source,
    record.verification_status,
    record.source,
    record.provider,
    record.dataset,
    record.origin,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');

  if (!combined) return false;
  return OSM_SOURCE_REGEX.test(combined);
}

/**
 * Identifies audited public Bhopal directory listings (`bhopal_public_directory_2026`).
 * These remain strictly unverified and non-bookable until real owner verification,
 * while safely displaying verified public business contact details and metadata.
 */
export function isPublicDirectorySourceLike(
  record: { data_source?: unknown } | null | undefined
): boolean {
  if (!record || typeof record !== 'object') return false;
  return (
    typeof record.data_source === 'string' &&
    record.data_source.trim().toLowerCase() === PUBLIC_DIRECTORY_DATA_SOURCE
  );
}

export interface ResolvedBusinessSafetyFlags {
  isOsm: boolean;
  status: string | null;
  verification_status: string | null;
  is_verified: boolean;
  is_active: boolean;
  supports_smartq_booking: boolean;
}

/**
 * Resolves authoritative verification & booking flags for any business row.
 * Even if an OSM database row accidentally carries status='bookable' and
 * booking_enabled=true (e.g. legacy/unmigrated rows), this clamps it to
 * unverified & non-bookable while keeping legitimate verified non-OSM owners intact.
 */
export function resolveBusinessVerificationAndBookingFlags(raw: {
  data_source?: unknown;
  verification_status?: unknown;
  status?: unknown;
  booking_enabled?: unknown;
  supports_smartq_booking?: unknown;
  is_booking_enabled?: unknown;
  is_verified?: unknown;
  is_active?: unknown;
  source?: unknown;
  provider?: unknown;
  dataset?: unknown;
  origin?: unknown;
  osm_id?: unknown;
  osm_type?: unknown;
}): ResolvedBusinessSafetyFlags {
  const rawStatus = toTrimmedStrOrNull(raw.status, 40)?.toLowerCase() ?? null;
  const rawVerification = toTrimmedStrOrNull(raw.verification_status, 80);
  const isOsm = isOpenStreetMapSourceLike(raw);

  if (isOsm) {
    const safeStatus = rawStatus === 'rejected' ? 'rejected' : 'unverified';
    const safeVerification =
      !rawVerification ||
      /^(verified|approved|bookable|active)$/i.test(rawVerification)
        ? 'unverified'
        : rawVerification;
    return {
      isOsm: true,
      status: safeStatus,
      verification_status: safeVerification,
      is_verified: false,
      is_active: false,
      supports_smartq_booking: false,
    };
  }

  const verificationLower = rawVerification?.toLowerCase() ?? null;
  const explicitlyUnpublished = rawStatus !== null && NON_PUBLISHED_STATUS_SET.has(rawStatus);
  const isVerified = explicitlyUnpublished
    ? false
    : typeof raw.is_verified === 'boolean'
      ? raw.is_verified
      : rawStatus === 'verified' ||
        rawStatus === 'bookable' ||
        verificationLower === 'verified' ||
        verificationLower === 'approved';

  const isActive =
    raw.is_active === false
      ? false
      : rawStatus !== null
        ? PUBLISHED_STATUS_SET.has(rawStatus)
        : true;

  const rawBookingEnabled = Boolean(
    raw.booking_enabled ?? raw.supports_smartq_booking ?? raw.is_booking_enabled ?? false
  );

  const supportsSmartqBooking =
    !explicitlyUnpublished && isVerified && isActive && rawBookingEnabled;

  return {
    isOsm: false,
    status: rawStatus,
    verification_status: rawVerification ?? rawStatus,
    is_verified: isVerified,
    is_active: isActive,
    supports_smartq_booking: supportsSmartqBooking,
  };
}

/**
 * Checks whether a business row is eligible to serve a public live queue screen or accept bookings.
 * Rejects any OSM listing even if database flags were accidentally left true.
 */
export function isLiveQueueEligibleBusiness(raw: Record<string, unknown> | null | undefined): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (isOpenStreetMapSourceLike(raw)) return false;
  if (raw.is_active === false) return false;
  return isPublishedBusinessStatus(raw.status);
}

/**
 * Checks whether a business row can legally accept a queue token booking or pickup order.
 * Rejects unverified, inactive, paused, or OSM listings even if flags are accidentally true.
 */
export function isBookableBusinessRow(raw: Record<string, unknown> | null | undefined): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (isOpenStreetMapSourceLike(raw)) return false;
  if (raw.is_active === false) return false;
  if (raw.queue_paused === true) return false;
  if (!isPublishedBusinessStatus(raw.status)) return false;
  const bookingFlag = Boolean(
    raw.booking_enabled ?? raw.supports_smartq_booking ?? raw.is_booking_enabled ?? false
  );
  return bookingFlag;
}

/**
 * Guards owner-initiated business creation and profile updates so new or unverified/OSM
 * businesses default to pending/unverified + booking_enabled=false while verified merchants
 * retain their normal open/paused/temporary-closure toggles.
 */
export function guardOwnerBusinessWritePayload(params: {
  existing: Record<string, unknown> | null;
  payload: Record<string, unknown>;
  rejectExplicitEnableOnUnverified?: boolean;
}):
  | { ok: true; payload: Record<string, unknown>; clampedBooking: boolean }
  | { ok: false; error: string } {
  const { existing, payload, rejectExplicitEnableOnUnverified = false } = params;
  const nextPayload: Record<string, unknown> = { ...payload };

  if (!existing) {
    // New business owner registration MUST start pending and non-bookable until admin review
    const isOsmInput = isOpenStreetMapSourceLike(nextPayload);
    nextPayload.status = isOsmInput ? 'unverified' : 'pending';
    nextPayload.verification_status = isOsmInput ? 'unverified' : 'pending';
    nextPayload.data_source = isOsmInput
      ? toTrimmedStrOrNull(nextPayload.data_source, 120) ?? 'openstreetmap_overpass'
      : 'smartq_merchant';
    nextPayload.booking_enabled = false;
    return {
      ok: true,
      payload: nextPayload,
      clampedBooking: payload.booking_enabled === true,
    };
  }

  const isExistingOsm = isOpenStreetMapSourceLike(existing);
  const existingPublished = !isExistingOsm && isPublishedBusinessStatus(existing.status);

  if (isExistingOsm) {
    if (rejectExplicitEnableOnUnverified && nextPayload.booking_enabled === true) {
      return {
        ok: false,
        error:
          'OpenStreetMap directory listings cannot enable digital booking until legitimate ownership and verification are completed.',
      };
    }
    nextPayload.booking_enabled = false;
    return {
      ok: true,
      payload: nextPayload,
      clampedBooking: payload.booking_enabled === true,
    };
  }

  if (!existingPublished) {
    if (rejectExplicitEnableOnUnverified && nextPayload.booking_enabled === true) {
      return {
        ok: false,
        error:
          'Your business must be verified by an administrator before digital token booking can be enabled.',
      };
    }
    nextPayload.booking_enabled = false;
    return {
      ok: true,
      payload: nextPayload,
      clampedBooking: payload.booking_enabled === true,
    };
  }

  return { ok: true, payload: nextPayload, clampedBooking: false };
}

export interface ServerImportServiceSeed {
  name: string;
  estimated_duration_min: number;
  price: number | null;
  description: string | null;
}

export interface ServerImportCounterSeed {
  name: string;
  counter_number: string | null;
}

export interface ServerImportProductSeed {
  name: string;
  price: number;
  in_stock: boolean;
}

export interface NormalizedServerBusinessRow {
  rowNumber: number;
  name: string;
  slug: string;
  category: string;
  subcategory: string | null;
  address: string | null;
  locality: string | null;
  ward: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  opening_hours: string | null;
  public_phone: string | null;
  verification_status: string | null;
  data_source: string;
  effectiveStatus: AllowedImportTargetStatus;
  booking_enabled: boolean;
  is_demo: boolean;
  isOsm: boolean;
  osmClamped: boolean;
  services: ServerImportServiceSeed[];
  counters: ServerImportCounterSeed[];
  products: ServerImportProductSeed[];
  invalidReason: string | null;
}

/**
 * Authoritative server-side normalization for bulk business imports.
 * Enforces:
 *   1. OSM / Overpass records ALWAYS get status='unverified', verification_status='unverified',
 *      and booking_enabled=false regardless of targetStatus or input flags.
 *   2. Non-OSM records with targetStatus='unverified' or 'pending' ALWAYS clamp booking_enabled=false.
 *   3. Non-OSM records with targetStatus='verified' default booking_enabled=false unless explicitly true.
 *   4. Only verified non-OSM datasets explicitly targeted as 'bookable' default booking_enabled=true.
 */
export function normalizeServerImportBusinessRow(
  raw: Record<string, unknown>,
  targetStatus: AllowedImportTargetStatus,
  index: number
): NormalizedServerBusinessRow {
  const rowNumber =
    typeof raw.rowNumber === 'number' && Number.isFinite(raw.rowNumber)
      ? Math.floor(raw.rowNumber)
      : index + 2;
  const name = toTrimmedStrOrNull(raw.name, 200) ?? '';
  const category = toTrimmedStrOrNull(raw.category, 80) ?? '';
  const locality = toTrimmedStrOrNull(raw.locality, 140);
  const rawSlug = toTrimmedStrOrNull(raw.slug, 120);
  const slug =
    slugifyText(rawSlug || (locality ? `${name}-${locality}` : name)) ||
    `smartq-business-${rowNumber}`;

  const dataSource =
    toTrimmedStrOrNull(raw.data_source ?? raw.source, 160) ?? 'bhopal_dataset_import';
  const rawVerificationStatus = toTrimmedStrOrNull(raw.verification_status, 80);
  const isOsm = isOpenStreetMapSourceLike({
    data_source: dataSource,
    verification_status: rawVerificationStatus,
    source: raw.source,
    provider: raw.provider,
    dataset: raw.dataset,
    origin: raw.origin,
    osm_id: raw.osm_id,
    osm_type: raw.osm_type,
  });

  let effectiveStatus: AllowedImportTargetStatus = targetStatus;
  let bookingEnabled = false;
  let verificationStatus = rawVerificationStatus;
  let osmClamped = false;

  if (isOsm) {
    const requestedVerifiedOrBookable =
      targetStatus === 'verified' ||
      targetStatus === 'bookable' ||
      raw.booking_enabled === true ||
      raw.supports_smartq_booking === true ||
      Boolean(
        rawVerificationStatus &&
          /^(verified|approved|bookable|active)$/i.test(rawVerificationStatus)
      );

    effectiveStatus = 'unverified';
    bookingEnabled = false;
    verificationStatus =
      !rawVerificationStatus ||
      /^(verified|approved|bookable|active)$/i.test(rawVerificationStatus)
        ? 'unverified'
        : rawVerificationStatus;
    osmClamped = requestedVerifiedOrBookable || effectiveStatus === 'unverified';
  } else if (targetStatus === 'unverified' || targetStatus === 'pending') {
    effectiveStatus = targetStatus;
    bookingEnabled = false;
    if (
      !verificationStatus ||
      /^(verified|approved|bookable|active)$/i.test(verificationStatus)
    ) {
      verificationStatus = targetStatus;
    }
  } else if (targetStatus === 'verified') {
    effectiveStatus = 'verified';
    bookingEnabled = raw.booking_enabled === true;
    verificationStatus = verificationStatus ?? 'verified';
  } else {
    // targetStatus === 'bookable' for legitimate non-OSM partner datasets
    effectiveStatus = 'bookable';
    bookingEnabled = raw.booking_enabled === false ? false : true;
    verificationStatus = verificationStatus ?? 'verified';
  }

  const lat = toFiniteCoord(raw.lat, -90, 90);
  const lng = toFiniteCoord(raw.lng, -180, 180);
  const hasValidPair = lat !== null && lng !== null && !(lat === 0 && lng === 0);

  const services: ServerImportServiceSeed[] = Array.isArray(raw.services)
    ? raw.services
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          name: toTrimmedStrOrNull(s.name, 140) ?? '',
          estimated_duration_min: Math.max(
            1,
            Math.min(240, Math.round(Number(s.estimated_duration_min) || 10))
          ),
          price:
            s.price !== null && s.price !== undefined && Number.isFinite(Number(s.price))
              ? Math.max(0, Number(s.price))
              : null,
          description: toTrimmedStrOrNull(s.description, 400),
        }))
        .filter((s) => s.name.length > 0)
        .slice(0, 30)
    : [];

  const counters: ServerImportCounterSeed[] = Array.isArray(raw.counters)
    ? raw.counters
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          name: toTrimmedStrOrNull(c.name, 120) ?? '',
          counter_number: toTrimmedStrOrNull(c.counter_number, 32),
        }))
        .filter((c) => c.name.length > 0)
        .slice(0, 20)
    : [];

  const products: ServerImportProductSeed[] = Array.isArray(raw.products)
    ? raw.products
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => ({
          name: toTrimmedStrOrNull(p.name, 140) ?? '',
          price: Number.isFinite(Number(p.price)) ? Math.max(0, Number(p.price)) : 0,
          in_stock: typeof p.in_stock === 'boolean' ? p.in_stock : true,
        }))
        .filter((p) => p.name.length > 0)
        .slice(0, 60)
    : [];

  let invalidReason: string | null = null;
  if (!name) {
    invalidReason = 'Missing required field: name';
  } else if (!category) {
    invalidReason = 'Missing required field: category';
  }

  return {
    rowNumber,
    name,
    slug,
    category,
    subcategory: toTrimmedStrOrNull(raw.subcategory, 120),
    address: toTrimmedStrOrNull(raw.address, 400),
    locality,
    ward: toTrimmedStrOrNull(raw.ward, 60),
    city: toTrimmedStrOrNull(raw.city, 100) ?? 'Bhopal',
    lat: hasValidPair ? lat : null,
    lng: hasValidPair ? lng : null,
    opening_hours: toTrimmedStrOrNull(raw.opening_hours, 240),
    public_phone: toTrimmedStrOrNull(raw.public_phone ?? raw.phone, 40),
    verification_status: verificationStatus,
    data_source: dataSource,
    effectiveStatus,
    booking_enabled: bookingEnabled,
    is_demo: Boolean(raw.is_demo),
    isOsm,
    osmClamped,
    services,
    counters,
    products,
    invalidReason,
  };
}

export interface SanitizedPublicOsmBusiness {
  id: string;
  slug: string | null;
  name: string;
  category: string;
  subcategory: string | null;
  description: string | null;
  address: string | null;
  locality: string | null;
  ward: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  opening_hours: Record<string, string> | string | null;
  website: string | null;
  photos: string[];
  data_source: string;
  status: 'unverified';
  verification_status: 'unverified';
  is_verified: false;
  booking_enabled: false;
  is_demo: false;
  created_at: string | null;
}

export function serializePublicOsmBusinessServer(
  raw: Record<string, unknown>
): SanitizedPublicOsmBusiness | null {
  const id = toTrimmedStrOrNull(raw.id, 80);
  const name = toTrimmedStrOrNull(raw.name, 200);
  if (!id || !name || !isOpenStreetMapSourceLike(raw)) {
    return null;
  }

  const lat = toFiniteCoord(raw.lat ?? raw.latitude, -90, 90);
  const lng = toFiniteCoord(raw.lng ?? raw.longitude, -180, 180);
  const hasCoords = lat !== null && lng !== null && !(lat === 0 && lng === 0);

  return {
    id,
    slug: toTrimmedStrOrNull(raw.slug, 140),
    name,
    category: toTrimmedStrOrNull(raw.category, 80) ?? 'other',
    subcategory: toTrimmedStrOrNull(raw.subcategory ?? raw.sub_category, 120),
    description: toTrimmedStrOrNull(raw.description, 1000),
    address: toTrimmedStrOrNull(raw.address ?? raw.street_address, 300),
    locality: toTrimmedStrOrNull(raw.locality ?? raw.area, 140),
    ward: toTrimmedStrOrNull(raw.ward, 60),
    city: toTrimmedStrOrNull(raw.city, 100) ?? 'Bhopal',
    lat: hasCoords ? lat : null,
    lng: hasCoords ? lng : null,
    opening_hours: sanitizeOpeningHoursValue(raw.opening_hours),
    website: sanitizeHttpUrlValue(raw.website ?? raw.website_url),
    photos: extractSafePhotoUrls(raw),
    data_source: toTrimmedStrOrNull(raw.data_source, 80) ?? 'openstreetmap_overpass',
    status: 'unverified',
    verification_status: 'unverified',
    is_verified: false,
    booking_enabled: false,
    is_demo: false,
    created_at: toTrimmedStrOrNull(raw.created_at, 64),
  };
}

export interface SanitizedPublicDirectoryBusiness {
  id: string;
  slug: string | null;
  name: string;
  category: string;
  subcategory: string | null;
  description: string | null;
  address: string | null;
  locality: string | null;
  neighbourhood: string | null;
  ward: string | null;
  city: string;
  pin_code: string | null;
  lat: number | null;
  lng: number | null;
  location_accuracy: string | null;
  map_url: string | null;
  phone: string | null;
  secondary_phone: string | null;
  email: string | null;
  whatsapp_number: string | null;
  opening_hours: Record<string, string> | string | null;
  opening_hours_verified: boolean;
  website: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  photos: string[];
  facilities: string[];
  specializations: string[];
  accessibility_info: string | null;
  source_url: string | null;
  data_collected_at: string | null;
  quality_status: string | null;
  data_confidence_score: number | null;
  last_verified_at: string | null;
  data_source: string;
  status: 'unverified';
  verification_status: 'unverified';
  is_verified: false;
  booking_enabled: false;
  is_demo: false;
  created_at: string | null;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 120))
    .slice(0, 20);
}

export function serializePublicDirectoryBusinessServer(
  raw: Record<string, unknown>
): SanitizedPublicDirectoryBusiness | null {
  const id = toTrimmedStrOrNull(raw.id, 80);
  const name = toTrimmedStrOrNull(raw.name, 200);
  if (!id || !name || !isPublicDirectorySourceLike(raw)) {
    return null;
  }

  const lat = toFiniteCoord(raw.lat ?? raw.latitude, -90, 90);
  const lng = toFiniteCoord(raw.lng ?? raw.longitude, -180, 180);
  const hasCoords = lat !== null && lng !== null && !(lat === 0 && lng === 0);

  return {
    id,
    slug: toTrimmedStrOrNull(raw.slug, 140),
    name,
    category: toTrimmedStrOrNull(raw.category, 80) ?? 'other',
    subcategory: toTrimmedStrOrNull(raw.subcategory ?? raw.sub_category, 120),
    description: toTrimmedStrOrNull(raw.description, 1500),
    address: toTrimmedStrOrNull(raw.address ?? raw.street_address, 400),
    locality: toTrimmedStrOrNull(raw.locality ?? raw.area, 140),
    neighbourhood: toTrimmedStrOrNull(raw.neighbourhood, 140),
    ward: toTrimmedStrOrNull(raw.ward, 60),
    city: toTrimmedStrOrNull(raw.city, 100) ?? 'Bhopal',
    pin_code: toTrimmedStrOrNull(raw.pin_code, 12),
    lat: hasCoords ? lat : null,
    lng: hasCoords ? lng : null,
    location_accuracy: toTrimmedStrOrNull(raw.location_accuracy, 40),
    map_url: sanitizeHttpUrlValue(raw.map_url),
    phone: toTrimmedStrOrNull(raw.public_phone ?? raw.phone ?? raw.contact_phone, 40),
    secondary_phone: toTrimmedStrOrNull(raw.secondary_phone, 40),
    email: toTrimmedStrOrNull(raw.public_email ?? raw.email ?? raw.contact_email, 160),
    whatsapp_number: toTrimmedStrOrNull(raw.whatsapp_number, 40),
    opening_hours: sanitizeOpeningHoursValue(raw.opening_hours),
    opening_hours_verified: Boolean(raw.opening_hours_verified),
    website: sanitizeHttpUrlValue(raw.website ?? raw.website_url),
    logo_url: sanitizeHttpUrlValue(raw.logo_url),
    cover_image_url: sanitizeHttpUrlValue(raw.cover_image_url),
    photos: extractSafePhotoUrls(raw),
    facilities: toStringArray(raw.facilities),
    specializations: toStringArray(raw.specializations),
    accessibility_info: toTrimmedStrOrNull(raw.accessibility_info, 300),
    source_url: sanitizeHttpUrlValue(raw.source_url),
    data_collected_at: toTrimmedStrOrNull(raw.data_collected_at, 32),
    quality_status: toTrimmedStrOrNull(raw.quality_status, 40),
    data_confidence_score:
      typeof raw.data_confidence_score === 'number' && Number.isFinite(raw.data_confidence_score)
        ? Math.max(0, Math.min(100, Math.round(raw.data_confidence_score)))
        : null,
    last_verified_at: toTrimmedStrOrNull(raw.last_verified_at, 32),
    data_source: PUBLIC_DIRECTORY_DATA_SOURCE,
    status: 'unverified',
    verification_status: 'unverified',
    is_verified: false,
    booking_enabled: false,
    is_demo: false,
    created_at: toTrimmedStrOrNull(raw.created_at, 64),
  };
}

export function serializeSanitizedPublicBusinessServer(
  raw: Record<string, unknown>
): Record<string, unknown> | null {
  const id = toTrimmedStrOrNull(raw.id, 80);
  const name = toTrimmedStrOrNull(raw.name, 200);
  if (!id || !name) return null;

  // Enforce OSM isolation BEFORE checking status so stale DB rows with
  // status='bookable' or booking_enabled=true are never exposed as bookable/verified.
  if (isOpenStreetMapSourceLike(raw)) {
    return serializePublicOsmBusinessServer(raw) as unknown as Record<string, unknown> | null;
  }

  // Enforce strict unverified & non-bookable directory serialization for audited Bhopal directory rows
  if (isPublicDirectorySourceLike(raw)) {
    return serializePublicDirectoryBusinessServer(raw) as unknown as Record<string, unknown> | null;
  }

  const status = toTrimmedStrOrNull(raw.status, 40)?.toLowerCase() ?? null;
  if (!isPublishedBusinessStatus(status)) {
    return null;
  }

  const flags = resolveBusinessVerificationAndBookingFlags(raw);
  const dataSource = toTrimmedStrOrNull(raw.data_source, 80);
  const lat = toFiniteCoord(raw.lat ?? raw.latitude, -90, 90);
  const lng = toFiniteCoord(raw.lng ?? raw.longitude, -180, 180);
  const hasCoords = lat !== null && lng !== null && !(lat === 0 && lng === 0);

  return {
    id,
    slug: toTrimmedStrOrNull(raw.slug, 140),
    name,
    category: toTrimmedStrOrNull(raw.category, 80) ?? 'other',
    subcategory: toTrimmedStrOrNull(raw.subcategory ?? raw.sub_category, 120),
    description: toTrimmedStrOrNull(raw.description, 1500),
    address: toTrimmedStrOrNull(raw.address ?? raw.street_address, 400),
    locality: toTrimmedStrOrNull(raw.locality ?? raw.area, 140),
    ward: toTrimmedStrOrNull(raw.ward, 60),
    city: toTrimmedStrOrNull(raw.city, 100) ?? 'Bhopal',
    lat: hasCoords ? lat : null,
    lng: hasCoords ? lng : null,
    phone: toTrimmedStrOrNull(raw.public_phone ?? raw.phone ?? raw.contact_phone, 40),
    email: toTrimmedStrOrNull(raw.public_email ?? raw.contact_email ?? raw.email, 160),
    website: sanitizeHttpUrlValue(raw.website ?? raw.website_url),
    photos: extractSafePhotoUrls(raw),
    opening_hours: sanitizeOpeningHoursValue(raw.opening_hours),
    is_verified: flags.is_verified,
    verification_status: flags.verification_status,
    status,
    data_source: dataSource,
    is_demo: Boolean(raw.is_demo),
    booking_enabled: flags.supports_smartq_booking,
    queue_paused: Boolean(raw.queue_paused ?? false),
    no_show_grace_minutes:
      typeof raw.no_show_grace_minutes === 'number' && Number.isFinite(raw.no_show_grace_minutes)
        ? raw.no_show_grace_minutes
        : 5,
    priority_enabled: typeof raw.priority_enabled === 'boolean' ? raw.priority_enabled : true,
    priority_ratio:
      typeof raw.priority_ratio === 'number' && Number.isFinite(raw.priority_ratio)
        ? raw.priority_ratio
        : 2,
    consecutive_priority_served:
      typeof raw.consecutive_priority_served === 'number' &&
      Number.isFinite(raw.consecutive_priority_served)
        ? raw.consecutive_priority_served
        : 0,
    public_display_enabled:
      typeof raw.public_display_enabled === 'boolean' ? raw.public_display_enabled : true,
    average_rating:
      typeof raw.average_rating === 'number' && Number.isFinite(raw.average_rating)
        ? raw.average_rating
        : typeof raw.rating_avg === 'number' && Number.isFinite(raw.rating_avg)
          ? raw.rating_avg
          : null,
    review_count:
      typeof raw.review_count === 'number' && Number.isFinite(raw.review_count)
        ? raw.review_count
        : 0,
    active_services_count:
      typeof raw.active_services_count === 'number' && Number.isFinite(raw.active_services_count)
        ? raw.active_services_count
        : 0,
    created_at: toTrimmedStrOrNull(raw.created_at, 64),
  };
}
