import type {
  ExistingBusinessSignature,
  ExistingLocalitySignature,
  ParsedImportRow,
  ParsedLocalityImportRow,
} from '../lib/bulkImport';
import { hasValidCoordinates } from '../lib/location';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import { isEnumStatusInputError } from './businessService';
import type {
  AdminCoverageOverview,
  AdminLogRecord,
  BusinessDiscoveryItem,
  DistributionBucket,
  ServiceResult,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const PUBLIC_BUSINESS_STATUSES = ['verified', 'active', 'bookable'] as const;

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

async function getAdminAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function mapAdminBusinessRow(raw: Record<string, unknown>): BusinessDiscoveryItem {
  const lat = toNumberOrNull(raw.lat ?? raw.latitude);
  const lng = toNumberOrNull(raw.lng ?? raw.longitude);
  const businessStatus = toStringOrNull(raw.status)?.toLowerCase() ?? 'pending';
  const verificationStatus = toStringOrNull(raw.verification_status) ?? businessStatus;
  const isVerified =
    typeof raw.is_verified === 'boolean'
      ? raw.is_verified
      : businessStatus === 'verified' || businessStatus === 'bookable';
  const isActive = (PUBLIC_BUSINESS_STATUSES as readonly string[]).includes(businessStatus);

  return {
    id: String(raw.id),
    owner_id: toStringOrNull(raw.owner_id),
    slug: toStringOrNull(raw.slug),
    name: toStringOrNull(raw.name) ?? 'Unnamed Business',
    category: toStringOrNull(raw.category) ?? 'other',
    subcategory: toStringOrNull(raw.subcategory ?? raw.sub_category),
    description: toStringOrNull(raw.description),
    address: toStringOrNull(raw.address ?? raw.street_address),
    locality: toStringOrNull(raw.locality ?? raw.area),
    ward: toStringOrNull(raw.ward),
    city: toStringOrNull(raw.city) ?? 'Bhopal',
    lat: hasValidCoordinates(lat, lng) ? lat : null,
    lng: hasValidCoordinates(lat, lng) ? lng : null,
    phone: toStringOrNull(raw.public_phone ?? raw.phone ?? raw.contact_phone),
    opening_hours:
      typeof raw.opening_hours === 'string'
        ? raw.opening_hours
        : raw.opening_hours && typeof raw.opening_hours === 'object'
          ? (raw.opening_hours as Record<string, string>)
          : null,
    is_verified: isVerified,
    verification_status: verificationStatus,
    status: businessStatus,
    data_source: toStringOrNull(raw.data_source),
    is_demo: Boolean(raw.is_demo),
    is_active: isActive,
    supports_smartq_booking: Boolean(raw.booking_enabled ?? false),
    queue_paused: Boolean(raw.queue_paused ?? false),
    no_show_grace_minutes: Math.max(1, Math.floor(toNumberOrNull(raw.no_show_grace_minutes) ?? 5)),
    average_rating: toNumberOrNull(raw.average_rating ?? raw.rating),
    review_count: Math.max(0, Math.floor(toNumberOrNull(raw.review_count) ?? 0)),
    active_services_count: Math.max(0, Math.floor(toNumberOrNull(raw.active_services_count) ?? 0)),
    created_at: toStringOrNull(raw.created_at),
  };
}

function mapAdminLogRow(raw: Record<string, unknown>): AdminLogRecord {
  let details: Record<string, unknown> | null = null;
  if (raw.details && typeof raw.details === 'object' && !Array.isArray(raw.details)) {
    details = raw.details as Record<string, unknown>;
  } else if (raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata)) {
    details = raw.metadata as Record<string, unknown>;
  }

  return {
    id: String(raw.id),
    admin_id: toStringOrNull(raw.admin_id ?? raw.actor_id),
    action: toStringOrNull(raw.action) ?? 'admin_action',
    target_table: toStringOrNull(raw.target_table ?? raw.entity_type),
    target_id: toStringOrNull(raw.target_id ?? raw.entity_id),
    details,
    created_at: toStringOrNull(raw.created_at) ?? new Date().toISOString(),
  };
}

export type AdminBusinessFilter = 'pending_unverified' | 'bookable_verified' | 'rejected' | 'all';
export type BulkImportTargetStatus = 'unverified' | 'pending' | 'verified' | 'bookable';

export interface ImportServerStatus {
  ok: boolean;
  adminVerified: boolean;
  supabaseUrlConfigured: boolean;
  serviceRoleConfigured: boolean;
  serviceRoleError: string | null;
  rlsBypassReady: boolean;
  osmPolicy?: string;
  error?: string | null;
  code?: string | null;
}

export interface DryRunBusinessSample {
  rowNumber: number;
  name: string;
  slug: string;
  data_source: string;
  isOsm: boolean;
  effectiveStatus: BulkImportTargetStatus;
  booking_enabled: boolean;
  verification_status: string | null;
  action: 'insert' | 'duplicate' | 'invalid';
  reason: string | null;
}

export interface DryRunBusinessesResult {
  ok: boolean;
  dryRun: true;
  adminVerified: boolean;
  serviceRoleVerified: boolean;
  databaseExistingCount: number;
  checkedCount: number;
  wouldInsertCount: number;
  duplicateCount: number;
  invalidCount: number;
  osmForcedUnverifiedCount: number;
  samplePreview: DryRunBusinessSample[];
  error?: string | null;
  code?: string | null;
}

export interface BatchInsertOutcome {
  insertedCount: number;
  servicesInsertedCount: number;
  countersInsertedCount: number;
  productsInsertedCount: number;
  osmForcedUnverifiedCount?: number;
  failedRows: Array<{ row: ParsedImportRow; error: string }>;
  fatalError?: string | null;
  errorCode?: string | null;
}

export interface LocalityBatchInsertOutcome {
  insertedCount: number;
  skippedCount: number;
  failedRows: Array<{ row: ParsedLocalityImportRow; error: string }>;
  missingTable?: boolean;
  fatalError?: string | null;
  errorCode?: string | null;
}

export const adminService = {
  async listBusinessesForReview(
    filter: AdminBusinessFilter = 'pending_unverified'
  ): Promise<ServiceResult<BusinessDiscoveryItem[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const buildQuery = (strictStatuses = false) => {
      let query = client
        .from('businesses')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (filter === 'pending_unverified') {
        query = query.in('status', ['pending', 'unverified']);
      } else if (filter === 'bookable_verified') {
        query = query.in(
          'status',
          strictStatuses ? ['bookable', 'verified'] : ['bookable', 'verified', 'active']
        );
      } else if (filter === 'rejected') {
        query = query.eq('status', 'rejected');
      }

      return query;
    };

    let { data, error } = await buildQuery(false);
    if (error && filter === 'bookable_verified' && isEnumStatusInputError(error.message)) {
      const retry = await buildQuery(true);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: ((data ?? []) as Record<string, unknown>[]).map(mapAdminBusinessRow),
      error: null,
      connected: true,
    };
  },

  async logAdminAction(params: {
    adminId: string;
    action: string;
    targetTable: string;
    targetId: string | null;
    details?: Record<string, unknown>;
  }): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const primaryPayload: Record<string, unknown> = {
      admin_id: params.adminId,
      action: params.action,
      target_table: params.targetTable,
      target_id: params.targetId,
      details: params.details ?? {},
    };

    const { error } = await client.from('admin_logs').insert(primaryPayload);

    if (error && error.message.includes('details')) {
      const alt = await client.from('admin_logs').insert({
        admin_id: params.adminId,
        action: params.action,
        target_table: params.targetTable,
        target_id: params.targetId,
        metadata: params.details ?? {},
      });
      return {
        data: null,
        error: alt.error ? sanitizeSupabaseError(alt.error.message) : null,
        connected: true,
      };
    }

    return {
      data: null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async reviewBusiness(params: {
    adminId: string;
    businessId: string;
    businessName: string;
    previousStatus: string | null;
    decision: 'approve' | 'reject';
    note?: string;
  }): Promise<ServiceResult<BusinessDiscoveryItem>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const updatePayload =
      params.decision === 'approve'
        ? { status: 'bookable', booking_enabled: true }
        : { status: 'rejected', booking_enabled: false };

    const { data, error } = await client
      .from('businesses')
      .update(updatePayload)
      .eq('id', params.businessId)
      .select('*')
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    await this.logAdminAction({
      adminId: params.adminId,
      action: params.decision === 'approve' ? 'approve_business' : 'reject_business',
      targetTable: 'businesses',
      targetId: params.businessId,
      details: {
        business_name: params.businessName,
        previous_status: params.previousStatus,
        new_status: updatePayload.status,
        booking_enabled: updatePayload.booking_enabled,
        note: params.note?.trim() || null,
      },
    });

    return {
      data: mapAdminBusinessRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  /**
   * Checks server-side Admin Bulk Importer readiness (admin auth + SUPABASE_SERVICE_ROLE_KEY).
   */
  async getImportServerStatus(): Promise<ImportServerStatus> {
    const token = await getAdminAccessToken();
    if (!token) {
      return {
        ok: false,
        adminVerified: false,
        supabaseUrlConfigured: false,
        serviceRoleConfigured: false,
        serviceRoleError: null,
        rlsBypassReady: false,
        error: 'Not signed in. Sign in with an authorized admin account to use the bulk importer.',
        code: 'UNAUTHORIZED',
      };
    }

    try {
      const response = await fetch('/api/admin/import/status', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseJsonSafe<ImportServerStatus>(response);
      if (!response.ok || !data?.ok) {
        return {
          ok: false,
          adminVerified: false,
          supabaseUrlConfigured: false,
          serviceRoleConfigured: false,
          serviceRoleError: data?.serviceRoleError ?? null,
          rlsBypassReady: false,
          error:
            data?.error ?? `Unable to verify server bulk import status (HTTP ${response.status}).`,
          code: data?.code ?? `HTTP_${response.status}`,
        };
      }
      return data;
    } catch {
      return {
        ok: false,
        adminVerified: false,
        supabaseUrlConfigured: false,
        serviceRoleConfigured: false,
        serviceRoleError: null,
        rlsBypassReady: false,
        error: 'Unable to reach the SmartQ server import API.',
        code: 'NETWORK_ERROR',
      };
    }
  },

  /**
   * Loads existing business signatures via the server-side admin endpoint (uses service-role key
   * so duplicate detection sees all rows while RLS stays enabled).
   */
  async getExistingBusinessSignatures(): Promise<
    ServiceResult<ExistingBusinessSignature[]> & { errorCode?: string | null }
  > {
    const token = await getAdminAccessToken();
    if (!token) {
      return {
        data: [],
        error: 'Please sign in as an admin before uploading a dataset.',
        connected: false,
        errorCode: 'UNAUTHORIZED',
      };
    }

    try {
      const response = await fetch('/api/admin/import/signatures', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        signatures?: ExistingBusinessSignature[];
        error?: string;
        code?: string;
      }>(response);

      if (!response.ok || !data?.ok) {
        return {
          data: [],
          error:
            data?.error ?? `Server duplicate-check request failed (HTTP ${response.status}).`,
          connected: true,
          errorCode: data?.code ?? `HTTP_${response.status}`,
        };
      }

      return {
        data: data.signatures ?? [],
        error: null,
        connected: true,
        errorCode: null,
      };
    } catch {
      return {
        data: [],
        error: 'Unable to reach the SmartQ server import API for duplicate checks.',
        connected: false,
        errorCode: 'NETWORK_ERROR',
      };
    }
  },

  /**
   * Runs a safe server-side dry-run (verifies admin role, service-role readiness, live DB
   * duplicates, and OpenStreetMap unverified enforcement without inserting any rows).
   */
  async dryRunBusinessImport(params: {
    rows: Array<Partial<ParsedImportRow>>;
    targetStatus: BulkImportTargetStatus;
  }): Promise<DryRunBusinessesResult> {
    const token = await getAdminAccessToken();
    if (!token) {
      return {
        ok: false,
        dryRun: true,
        adminVerified: false,
        serviceRoleVerified: false,
        databaseExistingCount: 0,
        checkedCount: 0,
        wouldInsertCount: 0,
        duplicateCount: 0,
        invalidCount: 0,
        osmForcedUnverifiedCount: 0,
        samplePreview: [],
        error: 'Please sign in as an authorized admin before running a dry-run.',
        code: 'UNAUTHORIZED',
      };
    }

    try {
      const response = await fetch('/api/admin/import/businesses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          dryRun: true,
          targetStatus: params.targetStatus,
          rows: params.rows,
        }),
      });
      const data = await parseJsonSafe<DryRunBusinessesResult>(response);
      if (!response.ok || !data?.ok) {
        return {
          ok: false,
          dryRun: true,
          adminVerified: response.status !== 401 && response.status !== 403,
          serviceRoleVerified: false,
          databaseExistingCount: 0,
          checkedCount: 0,
          wouldInsertCount: 0,
          duplicateCount: 0,
          invalidCount: 0,
          osmForcedUnverifiedCount: 0,
          samplePreview: [],
          error: data?.error ?? `Server dry-run failed (HTTP ${response.status}).`,
          code: data?.code ?? `HTTP_${response.status}`,
        };
      }
      return data;
    } catch {
      return {
        ok: false,
        dryRun: true,
        adminVerified: false,
        serviceRoleVerified: false,
        databaseExistingCount: 0,
        checkedCount: 0,
        wouldInsertCount: 0,
        duplicateCount: 0,
        invalidCount: 0,
        osmForcedUnverifiedCount: 0,
        samplePreview: [],
        error: 'Unable to reach the SmartQ server dry-run endpoint.',
        code: 'NETWORK_ERROR',
      };
    }
  },

  /**
   * Inserts a validated batch of businesses (and nested services/counters/products) via the
   * admin-verified server API using SUPABASE_SERVICE_ROLE_KEY (RLS stays enabled).
   */
  async insertBusinessBatch(params: {
    rows: ParsedImportRow[];
    targetStatus: BulkImportTargetStatus;
    phoneColumnMode?: 'public_phone' | 'phone';
  }): Promise<{ outcome: BatchInsertOutcome; detectedPhoneColumn: 'public_phone' | 'phone' }> {
    const token = await getAdminAccessToken();
    const fallbackPhoneCol = params.phoneColumnMode ?? 'public_phone';
    if (!token) {
      return {
        outcome: {
          insertedCount: 0,
          servicesInsertedCount: 0,
          countersInsertedCount: 0,
          productsInsertedCount: 0,
          osmForcedUnverifiedCount: 0,
          failedRows: params.rows.map((row) => ({
            row,
            error: 'Authentication required. Sign in as an admin.',
          })),
          fatalError: 'Authentication required. Sign in as an authorized SmartQ admin.',
          errorCode: 'UNAUTHORIZED',
        },
        detectedPhoneColumn: fallbackPhoneCol,
      };
    }

    try {
      const response = await fetch('/api/admin/import/businesses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          dryRun: false,
          rows: params.rows,
          targetStatus: params.targetStatus,
          phoneColumnMode: fallbackPhoneCol,
        }),
      });

      const data = await parseJsonSafe<{
        ok?: boolean;
        insertedCount?: number;
        servicesInsertedCount?: number;
        countersInsertedCount?: number;
        productsInsertedCount?: number;
        osmForcedUnverifiedCount?: number;
        failedRows?: Array<{ rowNumber: number; name: string; error: string }>;
        detectedPhoneColumn?: 'public_phone' | 'phone';
        error?: string;
        code?: string;
      }>(response);

      if (!response.ok || !data?.ok) {
        const errorMsg =
          data?.error ?? `Server bulk import failed (HTTP ${response.status}).`;
        const isFatal =
          response.status === 401 ||
          response.status === 403 ||
          response.status === 503 ||
          data?.code === 'MISSING_SERVICE_ROLE_KEY';

        return {
          outcome: {
            insertedCount: 0,
            servicesInsertedCount: 0,
            countersInsertedCount: 0,
            productsInsertedCount: 0,
            osmForcedUnverifiedCount: 0,
            failedRows: params.rows.map((row) => ({ row, error: errorMsg })),
            fatalError: isFatal ? errorMsg : null,
            errorCode: data?.code ?? `HTTP_${response.status}`,
          },
          detectedPhoneColumn: fallbackPhoneCol,
        };
      }

      const rowByNumber = new Map<number, ParsedImportRow>();
      for (const row of params.rows) {
        rowByNumber.set(row.rowNumber, row);
      }

      const mappedFailedRows = (data.failedRows ?? []).map((item) => ({
        row: rowByNumber.get(item.rowNumber) ?? params.rows[0],
        error: item.error,
      }));

      return {
        outcome: {
          insertedCount: data.insertedCount ?? 0,
          servicesInsertedCount: data.servicesInsertedCount ?? 0,
          countersInsertedCount: data.countersInsertedCount ?? 0,
          productsInsertedCount: data.productsInsertedCount ?? 0,
          osmForcedUnverifiedCount: data.osmForcedUnverifiedCount ?? 0,
          failedRows: mappedFailedRows,
          fatalError: null,
          errorCode: null,
        },
        detectedPhoneColumn: data.detectedPhoneColumn ?? fallbackPhoneCol,
      };
    } catch {
      const errorMsg = 'Network error while sending batch to the SmartQ import server.';
      return {
        outcome: {
          insertedCount: 0,
          servicesInsertedCount: 0,
          countersInsertedCount: 0,
          productsInsertedCount: 0,
          osmForcedUnverifiedCount: 0,
          failedRows: params.rows.map((row) => ({ row, error: errorMsg })),
          fatalError: errorMsg,
          errorCode: 'NETWORK_ERROR',
        },
        detectedPhoneColumn: fallbackPhoneCol,
      };
    }
  },

  /**
   * Loads existing Bhopal localities from `public.localities` via server admin API.
   */
  async getExistingLocalitySignatures(): Promise<
    ServiceResult<ExistingLocalitySignature[]> & { missingTable?: boolean; errorCode?: string | null }
  > {
    const token = await getAdminAccessToken();
    if (!token) {
      return {
        data: [],
        error: 'Please sign in as an admin before uploading localities.',
        connected: false,
        errorCode: 'UNAUTHORIZED',
      };
    }

    try {
      const response = await fetch('/api/admin/import/locality-signatures', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        signatures?: ExistingLocalitySignature[];
        missingTable?: boolean;
        error?: string;
        code?: string;
      }>(response);

      if (!response.ok || !data?.ok) {
        return {
          data: [],
          error: data?.error ?? `Could not load localities (HTTP ${response.status}).`,
          connected: true,
          missingTable: Boolean(data?.missingTable),
          errorCode: data?.code ?? `HTTP_${response.status}`,
        };
      }

      return {
        data: data.signatures ?? [],
        error: null,
        connected: true,
        errorCode: null,
      };
    } catch {
      return {
        data: [],
        error: 'Unable to reach the SmartQ server import API.',
        connected: false,
        errorCode: 'NETWORK_ERROR',
      };
    }
  },

  /**
   * Idempotently inserts Bhopal localities via server admin API using service-role key.
   */
  async insertLocalitiesBatch(
    rows: ParsedLocalityImportRow[]
  ): Promise<LocalityBatchInsertOutcome> {
    const token = await getAdminAccessToken();
    if (!token) {
      return {
        insertedCount: 0,
        skippedCount: 0,
        failedRows: rows.map((row) => ({
          row,
          error: 'Authentication required. Sign in as an admin.',
        })),
        fatalError: 'Authentication required. Sign in as an authorized SmartQ admin.',
        errorCode: 'UNAUTHORIZED',
      };
    }

    try {
      const response = await fetch('/api/admin/import/localities', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dryRun: false, rows }),
      });

      const data = await parseJsonSafe<{
        ok?: boolean;
        insertedCount?: number;
        skippedCount?: number;
        failedRows?: Array<{ rowNumber: number; name: string; error: string }>;
        missingTable?: boolean;
        error?: string;
        code?: string;
      }>(response);

      if (!response.ok || !data?.ok) {
        const errorMsg =
          data?.error ?? `Server locality import failed (HTTP ${response.status}).`;
        const isFatal =
          response.status === 401 ||
          response.status === 403 ||
          response.status === 503 ||
          data?.code === 'MISSING_SERVICE_ROLE_KEY';

        return {
          insertedCount: 0,
          skippedCount: 0,
          failedRows: rows.map((row) => ({ row, error: errorMsg })),
          missingTable: Boolean(data?.missingTable),
          fatalError: isFatal ? errorMsg : null,
          errorCode: data?.code ?? `HTTP_${response.status}`,
        };
      }

      const rowByNumber = new Map<number, ParsedLocalityImportRow>();
      for (const row of rows) {
        rowByNumber.set(row.rowNumber, row);
      }

      return {
        insertedCount: data.insertedCount ?? 0,
        skippedCount: data.skippedCount ?? 0,
        failedRows: (data.failedRows ?? []).map((item) => ({
          row: rowByNumber.get(item.rowNumber) ?? rows[0],
          error: item.error,
        })),
        fatalError: null,
        errorCode: null,
      };
    } catch {
      const errorMsg = 'Network error while sending locality batch to the SmartQ import server.';
      return {
        insertedCount: 0,
        skippedCount: 0,
        failedRows: rows.map((row) => ({ row, error: errorMsg })),
        fatalError: errorMsg,
        errorCode: 'NETWORK_ERROR',
      };
    }
  },

  /**
   * Writes an admin bulk-import audit log entry server-side (admin_id derived from verified JWT).
   */
  async logBulkImportAudit(params: {
    action: string;
    targetTable: string;
    details?: Record<string, unknown>;
  }): Promise<ServiceResult<null>> {
    const token = await getAdminAccessToken();
    if (!token) {
      return { data: null, error: 'Not authenticated.', connected: false };
    }

    try {
      const response = await fetch('/api/admin/import/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: params.action,
          targetTable: params.targetTable,
          details: params.details ?? {},
        }),
      });
      if (!response.ok) {
        const data = await parseJsonSafe<{ error?: string }>(response);
        return { data: null, error: data?.error ?? 'Audit log write failed.', connected: true };
      }
      return { data: null, error: null, connected: true };
    } catch {
      return { data: null, error: 'Unable to reach audit log endpoint.', connected: false };
    }
  },

  async getCoverageOverview(): Promise<ServiceResult<AdminCoverageOverview>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const [businessesRes, logsRes] = await Promise.all([
      client.from('businesses').select('status, locality, ward').limit(5000),
      client.from('admin_logs').select('*').order('created_at', { ascending: false }).limit(50),
    ]);

    if (businessesRes.error) {
      return {
        data: null,
        error: sanitizeSupabaseError(businessesRes.error.message),
        connected: true,
      };
    }

    const rows = (businessesRes.data ?? []) as Array<{
      status?: string | null;
      locality?: string | null;
      ward?: string | null;
    }>;

    let verifiedOrBookableCount = 0;
    let pendingOrUnverifiedCount = 0;
    let rejectedCount = 0;

    const localityCounts = new Map<string, number>();
    const wardCounts = new Map<string, number>();

    for (const row of rows) {
      const status = (row.status ?? '').toLowerCase();
      if (status === 'verified' || status === 'bookable' || status === 'active') {
        verifiedOrBookableCount += 1;
      } else if (status === 'pending' || status === 'unverified') {
        pendingOrUnverifiedCount += 1;
      } else if (status === 'rejected') {
        rejectedCount += 1;
      }

      const localityLabel = toStringOrNull(row.locality) ?? 'Unspecified Locality';
      localityCounts.set(localityLabel, (localityCounts.get(localityLabel) ?? 0) + 1);

      const wardLabel = toStringOrNull(row.ward) ?? 'Unspecified Ward';
      wardCounts.set(wardLabel, (wardCounts.get(wardLabel) ?? 0) + 1);
    }

    const sortBuckets = (map: Map<string, number>): DistributionBucket[] =>
      Array.from(map.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    const recentLogs = logsRes.error
      ? []
      : ((logsRes.data ?? []) as Record<string, unknown>[]).map(mapAdminLogRow);

    return {
      data: {
        totalBusinesses: rows.length,
        verifiedOrBookableCount,
        pendingOrUnverifiedCount,
        rejectedCount,
        localityDistribution: sortBuckets(localityCounts).slice(0, 20),
        wardDistribution: sortBuckets(wardCounts).slice(0, 20),
        recentLogs,
      },
      error: null,
      connected: true,
    };
  },
};
