/**
 * SmartQ 2.0 — Bhopal Business Data Quality, Verification & Open-Now Engine
 *
 * Pure, deterministic data-governance engine for auditing, scoring, and filtering
 * Bhopal local business directory records.
 *
 * Security & Integrity Rules:
 * - Never fabricates missing fields (missing coordinates, hours, emails, phones stay null).
 * - Never allows data completeness or quality scores to activate SmartQ booking or
 *   bypass owner verification (`status = 'unverified'`, `booking_enabled = false`).
 * - Open-Now evaluation strictly requires verified operating hours; unverified or
 *   missing schedules always return `status: 'unknown'` (`isOpen: null`).
 * - Map coordinate checks reject invalid pairs and known generic city centroids.
 */

export type DataQualityStatus =
  | 'VERIFIED'
  | 'PARTIALLY_VERIFIED'
  | 'NEEDS_REVIEW'
  | 'CLOSED_OR_UNTRACEABLE';

export type EvidenceSourceType =
  | 'official_branch_website'
  | 'official_brand_locator'
  | 'google_maps_official_embed'
  | 'openstreetmap_poi'
  | 'public_directory';

export type FieldReviewStatus = 'pending' | 'accepted' | 'rejected' | 'needs_review';

export type WeekdayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export const WEEKDAY_ORDER: readonly WeekdayKey[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

export const SOURCE_CONFIDENCE_WEIGHTS: Record<EvidenceSourceType, number> = {
  official_branch_website: 95,
  official_brand_locator: 95,
  google_maps_official_embed: 90,
  openstreetmap_poi: 88,
  public_directory: 70,
};

export interface OperatingHourEntry {
  day: WeekdayKey;
  is_closed: boolean;
  open_time: string | null; // HH:MM (24h)
  close_time: string | null; // HH:MM (24h)
  break_start?: string | null; // HH:MM (24h)
  break_end?: string | null; // HH:MM (24h)
  is_24_hours?: boolean;
  notes?: string | null;
  is_verified: boolean;
  source_url: string | null;
}

export interface PublicServiceCatalogItem {
  name: string;
  category_label: string;
  description: string | null;
  source_url: string;
}

export interface BusinessMediaAsset {
  media_type: 'logo' | 'exterior' | 'interior' | 'cover';
  url: string;
  source_url: string;
  usage_restrictions: string;
  is_verified: boolean;
}

export interface FieldEvidenceRecord {
  field_name: string;
  existing_value: string | null;
  enriched_value: string | null;
  source_url: string;
  source_type: EvidenceSourceType;
  evidence_date: string;
  confidence_score: number;
  verification_status: DataQualityStatus;
  review_status: FieldReviewStatus;
  notes?: string | null;
}

export interface EnrichedBhopalBusinessRecord {
  slug: string;
  name: string;
  brand_name: string | null;
  branch_name: string | null;
  category: string;
  subcategory: string;
  description: string | null;
  address: string;
  locality: string;
  neighbourhood: string | null;
  ward: string | null;
  city: 'Bhopal';
  pin_code: string | null;
  lat: number | null;
  lng: number | null;
  location_accuracy: 'verified_branch_pin' | 'verified_osm_poi' | 'unverified_missing';
  map_url: string | null;
  phone: string | null;
  secondary_phone: string | null;
  public_email: string | null;
  whatsapp_number: string | null;
  website: string | null;
  branch_url: string;
  source_url: string;
  source_type: EvidenceSourceType;
  data_collected_at: string;
  data_source: 'bhopal_public_directory_2026';
  // Security invariants — ALWAYS enforced for unverified directory listings
  status: 'unverified';
  verification_status: 'unverified';
  booking_enabled: false;
  owner_id: null;
  is_demo: false;
  // Structured enrichments
  opening_hours_summary: string | null;
  opening_hours_verified: boolean;
  operating_hours: OperatingHourEntry[];
  public_services: PublicServiceCatalogItem[];
  facilities: string[];
  specializations: string[];
  accessibility_info: string | null;
  media_assets: BusinessMediaAsset[];
  field_evidence: FieldEvidenceRecord[];
  closure_flagged?: boolean;
  review_flags?: string[];
}

export interface QualityIssue {
  code: string;
  field: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
}

export interface BusinessQualityAuditResult {
  slug: string;
  name: string;
  category: string;
  locality: string;
  qualityStatus: DataQualityStatus;
  confidenceScore: number;
  completenessScore: number;
  issues: QualityIssue[];
  missingFields: string[];
  conflictFields: string[];
  hasVerifiedCoordinates: boolean;
  hasVerifiedHours: boolean;
  hasPublicContact: boolean;
  evidenceCount: number;
  lastVerifiedAt: string;
}

export interface OpenNowEvaluation {
  status: 'open' | 'closed' | 'break' | 'unknown';
  isOpen: boolean | null;
  label: string;
  todayHoursLabel: string | null;
}

// Known generic Bhopal city centroids that must NEVER be accepted as branch POI pins
const REJECTED_GENERIC_CENTROIDS: ReadonlyArray<{ lat: number; lng: number }> = [
  { lat: 23.2599, lng: 77.4126 }, // Generic Bhopal city center
  { lat: 23.249647, lng: 77.426291 }, // Generic CarDekho city fallback
];

const BHOPAL_BOUNDS = {
  minLat: 23.08,
  maxLat: 23.38,
  minLng: 77.25,
  maxLng: 77.58,
};

export function isValidBhopalPinCode(pin: string | null | undefined): boolean {
  if (!pin) return false;
  return /^4620\d{2}$/.test(pin.trim());
}

export function isValidHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidEmailFormat(email: string | null | undefined): boolean {
  if (!email) return false;
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim());
}

export function isValidIndianPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const digits = phone.replace(/\D/g, '');
  // Accept 10-digit mobile, 11-12 digit (+91/0 prefixed) mobile/landline, or 1800 toll-free
  if (digits.length < 10 || digits.length > 13) return false;
  if (/^(\d)\1{7,}$/.test(digits)) return false; // reject repeated dummy digits like 9999999999
  return true;
}

export function isGenericBhopalCentroid(lat: number, lng: number): boolean {
  return REJECTED_GENERIC_CENTROIDS.some(
    (c) => Math.abs(lat - c.lat) < 0.0005 && Math.abs(lng - c.lng) < 0.0005
  );
}

export function isVerifiedBhopalCoordinate(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  if (
    lat < BHOPAL_BOUNDS.minLat ||
    lat > BHOPAL_BOUNDS.maxLat ||
    lng < BHOPAL_BOUNDS.minLng ||
    lng > BHOPAL_BOUNDS.maxLng
  ) {
    return false;
  }
  if (isGenericBhopalCentroid(lat, lng)) return false;
  return true;
}

function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 24 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

export function formatTime12h(hhmm: string | null | undefined): string {
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return '';
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatOperatingHourSlot(entry: OperatingHourEntry): string {
  if (!entry.is_verified) return 'Unverified';
  if (entry.is_closed) return 'Closed';
  if (entry.is_24_hours) return 'Open 24 hours';
  if (!entry.open_time || !entry.close_time) return 'Hours unverified';
  const base = `${formatTime12h(entry.open_time)} – ${formatTime12h(entry.close_time)}`;
  if (entry.break_start && entry.break_end) {
    return `${formatTime12h(entry.open_time)} – ${formatTime12h(entry.break_start)}, ${formatTime12h(entry.break_end)} – ${formatTime12h(entry.close_time)}`;
  }
  return base;
}

/**
 * Evaluates whether a business is currently open in Asia/Kolkata (IST, UTC+5:30).
 * Strictly returns `status: 'unknown'` (`isOpen: null`) unless verified structured
 * operating hours exist for the current IST weekday.
 */
export function evaluateOpenNowIst(
  hours: readonly OperatingHourEntry[] | null | undefined,
  nowDate: Date = new Date()
): OpenNowEvaluation {
  if (!hours || hours.length === 0) {
    return { status: 'unknown', isOpen: null, label: 'Hours unverified', todayHoursLabel: null };
  }

  // Convert UTC timestamp to Asia/Kolkata (+05:30) deterministically without locale drift
  const istMs = nowDate.getTime() + 330 * 60 * 1000;
  const istDate = new Date(istMs);
  // getUTCDay: 0=Sun, 1=Mon, ..., 6=Sat
  const dayMap: readonly WeekdayKey[] = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const todayKey = dayMap[istDate.getUTCDay()];
  const currentMinutes = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();

  const todayEntry = hours.find((h) => h.day === todayKey);
  if (!todayEntry || !todayEntry.is_verified) {
    return { status: 'unknown', isOpen: null, label: 'Hours unverified', todayHoursLabel: null };
  }

  const todayLabel = formatOperatingHourSlot(todayEntry);

  if (todayEntry.is_closed) {
    return { status: 'closed', isOpen: false, label: 'Closed today', todayHoursLabel: todayLabel };
  }

  if (todayEntry.is_24_hours) {
    return { status: 'open', isOpen: true, label: 'Open 24 hours', todayHoursLabel: todayLabel };
  }

  const openMin = parseTimeToMinutes(todayEntry.open_time);
  const closeMin = parseTimeToMinutes(todayEntry.close_time);
  if (openMin === null || closeMin === null) {
    return { status: 'unknown', isOpen: null, label: 'Hours unverified', todayHoursLabel: null };
  }

  const breakStart = parseTimeToMinutes(todayEntry.break_start);
  const breakEnd = parseTimeToMinutes(todayEntry.break_end);

  if (
    breakStart !== null &&
    breakEnd !== null &&
    currentMinutes >= breakStart &&
    currentMinutes < breakEnd
  ) {
    return {
      status: 'break',
      isOpen: false,
      label: `Midday break (reopens ${formatTime12h(todayEntry.break_end)})`,
      todayHoursLabel: todayLabel,
    };
  }

  const isWithinWindow =
    closeMin > openMin
      ? currentMinutes >= openMin && currentMinutes < closeMin
      : currentMinutes >= openMin || currentMinutes < closeMin;

  if (isWithinWindow) {
    return {
      status: 'open',
      isOpen: true,
      label: `Open now · Closes ${formatTime12h(todayEntry.close_time)}`,
      todayHoursLabel: todayLabel,
    };
  }

  return {
    status: 'closed',
    isOpen: false,
    label:
      currentMinutes < openMin
        ? `Closed · Opens ${formatTime12h(todayEntry.open_time)}`
        : 'Closed now',
    todayHoursLabel: todayLabel,
  };
}

/**
 * Runs deterministic quality validation, completeness scoring, conflict detection,
 * and status assignment on an enriched Bhopal business record.
 */
export function auditBusinessQuality(
  record: EnrichedBhopalBusinessRecord
): BusinessQualityAuditResult {
  const issues: QualityIssue[] = [];
  const missingFields: string[] = [];
  const conflictFields: string[] = [];

  if (!record.name.trim()) {
    issues.push({ code: 'MISSING_NAME', field: 'name', severity: 'critical', message: 'Business name is missing.' });
    missingFields.push('name');
  }
  if (!record.category.trim() || !record.subcategory.trim()) {
    issues.push({ code: 'MISSING_CATEGORY', field: 'category', severity: 'critical', message: 'Category or subcategory is missing.' });
    missingFields.push('category');
  }
  if (!record.locality.trim() || !record.address.trim()) {
    issues.push({ code: 'MISSING_LOCATION_TEXT', field: 'address', severity: 'critical', message: 'Street address or locality is missing.' });
    missingFields.push('address');
  }

  if (!record.pin_code) {
    missingFields.push('pin_code');
    issues.push({ code: 'MISSING_PIN', field: 'pin_code', severity: 'info', message: 'Verified Bhopal PIN code not published on branch page.' });
  } else if (!isValidBhopalPinCode(record.pin_code)) {
    issues.push({ code: 'INVALID_PIN', field: 'pin_code', severity: 'warning', message: `PIN code "${record.pin_code}" does not match Bhopal 4620xx format.` });
    conflictFields.push('pin_code');
  }

  const hasValidPhone = isValidIndianPhone(record.phone);
  if (!record.phone) {
    missingFields.push('phone');
    issues.push({ code: 'MISSING_PHONE', field: 'phone', severity: 'warning', message: 'Public branch phone number is not published.' });
  } else if (!hasValidPhone) {
    issues.push({ code: 'INVALID_PHONE', field: 'phone', severity: 'warning', message: `Phone "${record.phone}" failed Indian phone format validation.` });
  }

  if (!record.public_email) {
    missingFields.push('public_email');
  } else if (!isValidEmailFormat(record.public_email)) {
    issues.push({ code: 'INVALID_EMAIL', field: 'public_email', severity: 'warning', message: `Email "${record.public_email}" is malformed.` });
  }

  if (!record.website) {
    missingFields.push('website');
  } else if (!isValidHttpUrl(record.website)) {
    issues.push({ code: 'INVALID_WEBSITE', field: 'website', severity: 'warning', message: 'Website URL is not a valid http/https URL.' });
  }

  if (!isValidHttpUrl(record.source_url)) {
    issues.push({ code: 'MISSING_SOURCE_URL', field: 'source_url', severity: 'critical', message: 'Source evidence URL is missing or invalid.' });
    missingFields.push('source_url');
  }

  const hasVerifiedCoordinates = isVerifiedBhopalCoordinate(record.lat, record.lng);
  if (record.lat === null || record.lng === null) {
    missingFields.push('coordinates');
    issues.push({ code: 'MISSING_COORDINATES', field: 'coordinates', severity: 'info', message: 'Exact branch GPS coordinates are unavailable; omitted from map.' });
  } else if (!hasVerifiedCoordinates) {
    issues.push({ code: 'INVALID_COORDINATES', field: 'coordinates', severity: 'critical', message: 'Coordinates fall outside Bhopal bounds or match a generic city centroid.' });
    conflictFields.push('coordinates');
  }

  const verifiedDayEntries = record.operating_hours.filter((h) => h.is_verified);
  const hasVerifiedHours = record.opening_hours_verified && verifiedDayEntries.length > 0;
  if (!hasVerifiedHours) {
    missingFields.push('operating_hours');
    issues.push({ code: 'MISSING_HOURS', field: 'operating_hours', severity: 'info', message: 'Branch-specific operating hours are not explicitly published.' });
  }

  if (!record.description) {
    missingFields.push('description');
  }
  if (record.public_services.length === 0) {
    missingFields.push('public_services');
  }
  if (record.media_assets.length === 0) {
    missingFields.push('media_assets');
  }

  // Flag field-level conflicts recorded during evidence verification
  for (const ev of record.field_evidence) {
    if (ev.verification_status === 'NEEDS_REVIEW' || ev.review_status === 'needs_review') {
      if (!conflictFields.includes(ev.field_name)) {
        conflictFields.push(ev.field_name);
      }
      issues.push({
        code: 'FIELD_CONFLICT',
        field: ev.field_name,
        severity: 'warning',
        message: ev.notes || `Field "${ev.field_name}" has conflicting or single-directory evidence and needs admin review.`,
      });
    }
  }

  for (const flag of record.review_flags ?? []) {
    issues.push({
      code: 'REVIEW_FLAG',
      field: 'general',
      severity: 'warning',
      message: flag,
    });
  }

  // Deterministic completeness score (0-100 across 10 core directory dimensions)
  const completenessChecks = [
    Boolean(record.name && record.address && record.locality), // 10
    Boolean(record.pin_code && isValidBhopalPinCode(record.pin_code)), // 10
    hasValidPhone, // 10
    Boolean(record.public_email && isValidEmailFormat(record.public_email)), // 10
    Boolean(record.website && isValidHttpUrl(record.website)), // 10
    hasVerifiedCoordinates, // 10
    hasVerifiedHours, // 10
    Boolean(record.description), // 10
    record.public_services.length > 0, // 10
    record.media_assets.length > 0, // 10
  ];
  const completenessScore = Math.round(
    (completenessChecks.filter(Boolean).length / completenessChecks.length) * 100
  );

  // Deterministic confidence score (weighted average of field evidence confidence + source weight)
  const evidenceScores = record.field_evidence.map((e) => e.confidence_score);
  const baseSourceScore = SOURCE_CONFIDENCE_WEIGHTS[record.source_type];
  const avgEvidence =
    evidenceScores.length > 0
      ? evidenceScores.reduce((sum, v) => sum + v, 0) / evidenceScores.length
      : baseSourceScore;
  const conflictPenalty = conflictFields.length * 8 + (record.review_flags?.length ?? 0) * 5;
  const criticalPenalty = issues.filter((i) => i.severity === 'critical').length * 20;
  const confidenceScore = Math.max(
    0,
    Math.min(100, Math.round(avgEvidence * 0.7 + completenessScore * 0.3 - conflictPenalty - criticalPenalty))
  );

  const hasCritical = issues.some((i) => i.severity === 'critical');
  let qualityStatus: DataQualityStatus;
  if (record.closure_flagged) {
    qualityStatus = 'CLOSED_OR_UNTRACEABLE';
  } else if (
    hasCritical ||
    conflictFields.length > 0 ||
    (record.review_flags && record.review_flags.length > 0) ||
    (!hasValidPhone && !hasVerifiedCoordinates)
  ) {
    qualityStatus = 'NEEDS_REVIEW';
  } else if (
    hasValidPhone &&
    hasVerifiedCoordinates &&
    hasVerifiedHours &&
    Boolean(record.description) &&
    record.source_type !== 'public_directory'
  ) {
    qualityStatus = 'VERIFIED';
  } else {
    qualityStatus = 'PARTIALLY_VERIFIED';
  }

  return {
    slug: record.slug,
    name: record.name,
    category: record.category,
    locality: record.locality,
    qualityStatus,
    confidenceScore,
    completenessScore,
    issues,
    missingFields,
    conflictFields,
    hasVerifiedCoordinates,
    hasVerifiedHours,
    hasPublicContact: hasValidPhone || Boolean(record.public_email) || Boolean(record.whatsapp_number),
    evidenceCount: record.field_evidence.length,
    lastVerifiedAt: record.data_collected_at,
  };
}

export function detectDuplicateBranches(
  records: readonly EnrichedBhopalBusinessRecord[]
): Array<{ reason: string; slugs: string[] }> {
  const duplicates: Array<{ reason: string; slugs: string[] }> = [];
  const bySlug = new Map<string, string[]>();
  const byNameLocalityAddr = new Map<string, string[]>();

  for (const r of records) {
    const sKey = r.slug.trim().toLowerCase();
    bySlug.set(sKey, [...(bySlug.get(sKey) ?? []), r.slug]);

    const norm = (val: string) => val.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const sig = `${norm(r.name)}::${norm(r.locality)}::${norm(r.address)}`;
    byNameLocalityAddr.set(sig, [...(byNameLocalityAddr.get(sig) ?? []), r.slug]);
  }

  for (const [slug, group] of bySlug.entries()) {
    if (group.length > 1) {
      duplicates.push({ reason: `Duplicate slug: ${slug}`, slugs: group });
    }
  }
  for (const [sig, group] of byNameLocalityAddr.entries()) {
    if (group.length > 1) {
      duplicates.push({ reason: `Duplicate business signature: ${sig}`, slugs: group });
    }
  }
  return duplicates;
}

export interface DirectoryQualitySummary {
  totalAudited: number;
  statusCounts: Record<DataQualityStatus, number>;
  averageConfidence: number;
  averageCompleteness: number;
  completeness: {
    phone: number;
    secondaryPhone: number;
    publicEmail: number;
    whatsapp: number;
    website: number;
    coordinates: number;
    operatingHours: number;
    description: number;
    publicServices: number;
    evidenceUrls: number;
    images: number;
    pinCode: number;
  };
  categoryBreakdown: Array<{
    category: string;
    total: number;
    verified: number;
    partiallyVerified: number;
    needsReview: number;
    avgConfidence: number;
  }>;
  localityBreakdown: Array<{
    locality: string;
    total: number;
    withCoords: number;
    withHours: number;
    avgConfidence: number;
  }>;
  audits: BusinessQualityAuditResult[];
}

export function summarizeDirectoryQuality(
  records: readonly EnrichedBhopalBusinessRecord[]
): DirectoryQualitySummary {
  const audits = records.map(auditBusinessQuality);
  const total = records.length;

  const statusCounts: Record<DataQualityStatus, number> = {
    VERIFIED: 0,
    PARTIALLY_VERIFIED: 0,
    NEEDS_REVIEW: 0,
    CLOSED_OR_UNTRACEABLE: 0,
  };

  for (const a of audits) {
    statusCounts[a.qualityStatus] += 1;
  }

  const avgConfidence =
    total > 0 ? Math.round(audits.reduce((s, a) => s + a.confidenceScore, 0) / total) : 0;
  const avgCompleteness =
    total > 0 ? Math.round(audits.reduce((s, a) => s + a.completenessScore, 0) / total) : 0;

  const completeness = {
    phone: records.filter((r) => isValidIndianPhone(r.phone)).length,
    secondaryPhone: records.filter((r) => isValidIndianPhone(r.secondary_phone)).length,
    publicEmail: records.filter((r) => isValidEmailFormat(r.public_email)).length,
    whatsapp: records.filter((r) => Boolean(r.whatsapp_number)).length,
    website: records.filter((r) => isValidHttpUrl(r.website)).length,
    coordinates: records.filter((r) => isVerifiedBhopalCoordinate(r.lat, r.lng)).length,
    operatingHours: records.filter(
      (r) => r.opening_hours_verified && r.operating_hours.some((h) => h.is_verified)
    ).length,
    description: records.filter((r) => Boolean(r.description)).length,
    publicServices: records.filter((r) => r.public_services.length > 0).length,
    evidenceUrls: records.filter((r) => isValidHttpUrl(r.source_url)).length,
    images: records.filter((r) => r.media_assets.length > 0).length,
    pinCode: records.filter((r) => isValidBhopalPinCode(r.pin_code)).length,
  };

  const catMap = new Map<
    string,
    { total: number; verified: number; partiallyVerified: number; needsReview: number; confSum: number }
  >();
  const locMap = new Map<
    string,
    { total: number; withCoords: number; withHours: number; confSum: number }
  >();

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const aud = audits[i];

    const c = catMap.get(rec.category) ?? {
      total: 0,
      verified: 0,
      partiallyVerified: 0,
      needsReview: 0,
      confSum: 0,
    };
    c.total += 1;
    if (aud.qualityStatus === 'VERIFIED') c.verified += 1;
    else if (aud.qualityStatus === 'PARTIALLY_VERIFIED') c.partiallyVerified += 1;
    else if (aud.qualityStatus === 'NEEDS_REVIEW') c.needsReview += 1;
    c.confSum += aud.confidenceScore;
    catMap.set(rec.category, c);

    const l = locMap.get(rec.locality) ?? { total: 0, withCoords: 0, withHours: 0, confSum: 0 };
    l.total += 1;
    if (aud.hasVerifiedCoordinates) l.withCoords += 1;
    if (aud.hasVerifiedHours) l.withHours += 1;
    l.confSum += aud.confidenceScore;
    locMap.set(rec.locality, l);
  }

  return {
    totalAudited: total,
    statusCounts,
    averageConfidence: avgConfidence,
    averageCompleteness: avgCompleteness,
    completeness,
    categoryBreakdown: Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        total: v.total,
        verified: v.verified,
        partiallyVerified: v.partiallyVerified,
        needsReview: v.needsReview,
        avgConfidence: Math.round(v.confSum / v.total),
      }))
      .sort((a, b) => b.total - a.total),
    localityBreakdown: Array.from(locMap.entries())
      .map(([locality, v]) => ({
        locality,
        total: v.total,
        withCoords: v.withCoords,
        withHours: v.withHours,
        avgConfidence: Math.round(v.confSum / v.total),
      }))
      .sort((a, b) => b.total - a.total || a.locality.localeCompare(b.locality)),
    audits,
  };
}
