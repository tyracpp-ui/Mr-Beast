import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import {
  extractRawRecordsFromFile,
  isOpenStreetMapSource,
  validateImportRecordsInChunks,
} from '../src/lib/bulkImport';
import {
  guardOwnerBusinessWritePayload,
  isBookableBusinessRow,
  isLiveQueueEligibleBusiness,
  isOpenStreetMapSourceLike,
  normalizeServerImportBusinessRow,
  resolveBusinessVerificationAndBookingFlags,
  serializePublicOsmBusinessServer,
  serializeSanitizedPublicBusinessServer,
} from '../src/lib/osmSafety';
import {
  createGovernanceHandlers,
  type GovernanceAuthResult,
  type GovernanceRole,
} from '../src/server/governanceHandlers';
import { isOsmUnverifiedBusiness, mapBusinessRow } from '../src/services/businessService';

type Row = Record<string, unknown>;

function createMockReviewDb(businesses: Row[], services: Row[], counters: Row[]) {
  const adminLogs: Row[] = [];
  const state = {
    businesses: businesses.map((b) => ({ ...b })),
    services: services.map((s) => ({ ...s })),
    counters: counters.map((c) => ({ ...c })),
    admin_logs: adminLogs,
  };

  const makeQuery = (table: keyof typeof state) => {
    let rows = state[table].map((r) => ({ ...r }));
    let pendingInsert: Row | Row[] | null = null;
    let pendingUpdate: Row | null = null;

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        rows = rows.filter((r) => r[col] === val);
        return builder;
      },
      insert: (payload: Row | Row[]) => {
        pendingInsert = payload;
        return builder;
      },
      update: (patch: Row) => {
        pendingUpdate = patch;
        return builder;
      },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      single: async () => {
        if (pendingUpdate && rows.length > 0) {
          const targetId = rows[0].id;
          const idx = state[table].findIndex((r) => r.id === targetId);
          if (idx >= 0) {
            state[table][idx] = { ...state[table][idx], ...pendingUpdate };
            return { data: { ...state[table][idx] }, error: null };
          }
        }
        return rows[0]
          ? { data: rows[0], error: null }
          : { data: null, error: { message: 'Row not found' } };
      },
      then: (resolve: (value: { data: Row[]; error: null }) => void) => {
        if (pendingInsert) {
          const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          for (const item of items) {
            state[table].push({ id: `log-${state[table].length + 1}`, ...item });
          }
          resolve({ data: items, error: null });
          return;
        }
        resolve({ data: rows, error: null });
      },
    };
    return builder;
  };

  return {
    state,
    client: {
      from: (table: keyof typeof state) => makeQuery(table),
    } as unknown as SupabaseClient,
  };
}

function createMockRes() {
  const result = {
    statusCode: 200,
    body: null as Record<string, unknown> | null,
  };
  const res = {
    setHeader() {},
    status(code: number) {
      result.statusCode = code;
      return res;
    },
    json(payload: Record<string, unknown>) {
      result.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, result };
}

function createAdminAuthVerifier() {
  return async (
    _req: Request,
    allowedRoles?: readonly GovernanceRole[]
  ): Promise<GovernanceAuthResult> => {
    if (allowedRoles && !allowedRoles.includes('admin')) {
      return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Admin required' };
    }
    return { ok: true, userId: 'admin-1', role: 'admin', fullName: 'Admin Tester' };
  };
}

test('OSM bulk import & Overpass parsers force unverified + booking_enabled=false even if input flags request bookable', async () => {
  // 1. GeoJSON FeatureCollection & Overpass JSON extraction
  const overpassPayload = JSON.stringify({
    elements: [
      {
        type: 'node',
        lat: 23.2332,
        lon: 77.4343,
        tags: {
          name: 'Bhopal Civic Pharmacy',
          amenity: 'pharmacy',
          'addr:suburb': 'MP Nagar',
          data_source: 'smartq_merchant', // attempt to spoof non-OSM source inside Overpass payload
        },
      },
    ],
  });
  const extracted = extractRawRecordsFromFile('bhopal_osm.json', overpassPayload);
  assert.equal(extracted.error, null);
  assert.equal(extracted.records.length, 1);
  assert.equal(extracted.records[0]?.data_source, 'openstreetmap_overpass');
  assert.equal(extracted.records[0]?.verification_status, 'unverified');
  assert.equal(extracted.records[0]?.booking_enabled, false);

  // 2. Chunk validation clamps OSM rows regardless of metadata alias or attempted flags
  const validated = await validateImportRecordsInChunks({
    records: [
      {
        name: 'Overpass Clinic',
        category: 'healthcare',
        locality: 'Arera Colony',
        data_source: 'osm_overpass',
        verification_status: 'verified',
        booking_enabled: true,
      },
      {
        name: 'OsmId Tagged Shop',
        category: 'shopping',
        locality: 'New Market',
        data_source: 'bhopal_dataset_import',
        osm_id: 'node/981273',
        booking_enabled: true,
      },
      {
        name: 'Verified Partner Diagnostic',
        category: 'healthcare',
        locality: 'Kolar Road',
        data_source: 'bhopal_partner_submission_2026',
        verification_status: 'verified',
        booking_enabled: true,
      },
    ],
    existingSignatures: [],
    defaultDataSource: 'bhopal_dataset_import',
  });

  assert.equal(validated[0]?.is_osm, true);
  assert.equal(validated[0]?.booking_enabled, false);
  assert.equal(validated[0]?.verification_status, 'unverified');

  assert.equal(validated[1]?.is_osm, true);
  assert.equal(validated[1]?.booking_enabled, false);
  assert.equal(validated[1]?.verification_status, 'unverified');

  assert.equal(validated[2]?.is_osm, false);
  assert.equal(validated[2]?.booking_enabled, true);
  assert.equal(validated[2]?.verification_status, 'verified');

  // 3. Server-side normalizer enforces unverified & booking_enabled=false even if targetStatus='bookable'
  const serverOsmRow = normalizeServerImportBusinessRow(
    {
      name: 'Audit OSM Cafe',
      category: 'food',
      locality: 'Shahpura',
      source: 'OpenStreetMap Overpass Export',
      verification_status: 'approved',
      booking_enabled: true,
      supports_smartq_booking: true,
    },
    'bookable',
    0
  );
  assert.equal(serverOsmRow.isOsm, true);
  assert.equal(serverOsmRow.osmClamped, true);
  assert.equal(serverOsmRow.effectiveStatus, 'unverified');
  assert.equal(serverOsmRow.verification_status, 'unverified');
  assert.equal(serverOsmRow.booking_enabled, false);

  // Non-OSM rows targeted as pending/unverified cannot sneak booking_enabled=true
  const serverPendingRow = normalizeServerImportBusinessRow(
    {
      name: 'Pending Partner Shop',
      category: 'shopping',
      data_source: 'smartq_merchant',
      booking_enabled: true,
    },
    'pending',
    1
  );
  assert.equal(serverPendingRow.isOsm, false);
  assert.equal(serverPendingRow.effectiveStatus, 'pending');
  assert.equal(serverPendingRow.booking_enabled, false);

  // Verified non-OSM partner and demo sandbox remain bookable when targeted
  const serverDemoRow = normalizeServerImportBusinessRow(
    {
      name: '[Demo] SmartQ Clinic',
      category: 'healthcare',
      data_source: 'smartq_demo_sandbox',
      verification_status: 'demo_sandbox',
      is_demo: true,
    },
    'bookable',
    2
  );
  assert.equal(serverDemoRow.isOsm, false);
  assert.equal(serverDemoRow.effectiveStatus, 'bookable');
  assert.equal(serverDemoRow.booking_enabled, true);
});

test('Public serializers, mappers, live-queue, and booking guards reject audit Query 8 stale OSM rows', () => {
  // Exact failure shape from audit Query 8: status='bookable', booking_enabled=true, verification_status=null
  const staleAuditOsmRows = [
    {
      id: 'osm-audit-1',
      slug: 'audit-osm-medical',
      name: 'Audit OSM Medical Store',
      category: 'healthcare',
      status: 'bookable',
      booking_enabled: true,
      verification_status: null,
      data_source: 'openstreetmap_overpass',
      phone: '+91-755-9999999',
      email: 'private@example.com',
      is_active: true,
    },
    {
      id: 'osm-audit-2',
      slug: 'audit-osm-clinic',
      name: 'Audit OSM Clinic',
      category: 'healthcare',
      status: 'bookable',
      booking_enabled: true,
      verification_status: null,
      data_source: 'osm_overpass',
      is_active: true,
    },
    {
      id: 'osm-audit-3',
      slug: 'audit-osm-cafe',
      name: 'Audit OSM Cafe',
      category: 'food',
      status: 'verified',
      booking_enabled: true,
      verification_status: 'osm',
      data_source: 'bhopal_import',
      is_active: true,
    },
  ];

  for (const row of staleAuditOsmRows) {
    assert.equal(isOpenStreetMapSourceLike(row), true);
    assert.equal(isOpenStreetMapSource(row), true);

    const flags = resolveBusinessVerificationAndBookingFlags(row);
    assert.equal(flags.isOsm, true);
    assert.equal(flags.status, 'unverified');
    assert.equal(flags.verification_status, row.verification_status ?? 'unverified');
    assert.equal(flags.is_verified, false);
    assert.equal(flags.is_active, false);
    assert.equal(flags.supports_smartq_booking, false);

    // Public API serializers clamp status/booking and strip phone/email
    const sanitized = serializeSanitizedPublicBusinessServer(row);
    assert.ok(sanitized);
    assert.equal(sanitized?.status, 'unverified');
    assert.equal(sanitized?.verification_status, 'unverified');
    assert.equal(sanitized?.is_verified, false);
    assert.equal(sanitized?.booking_enabled, false);
    assert.equal('phone' in (sanitized ?? {}), false);
    assert.equal('email' in (sanitized ?? {}), false);

    const osmSerialized = serializePublicOsmBusinessServer(row);
    assert.ok(osmSerialized);
    assert.equal(osmSerialized?.booking_enabled, false);
    assert.equal(osmSerialized?.status, 'unverified');

    // Frontend mapper & live-queue/booking eligibility checks reject stale OSM rows
    const mapped = mapBusinessRow(row);
    assert.equal(mapped.is_verified, false);
    assert.equal(mapped.supports_smartq_booking, false);
    assert.equal(mapped.status, 'unverified');
    assert.equal(mapped.phone, null);
    assert.equal(mapped.email, null);
    assert.equal(isOsmUnverifiedBusiness(mapped), true);

    assert.equal(isLiveQueueEligibleBusiness(row), false);
    assert.equal(isBookableBusinessRow(row), false);
  }

  // Legitimate verified merchant and demo sandbox businesses remain bookable and live-queue eligible
  const verifiedMerchant = {
    id: 'biz-verified-1',
    name: 'City Care Hospital',
    category: 'healthcare',
    status: 'bookable',
    booking_enabled: true,
    queue_paused: false,
    verification_status: 'verified',
    data_source: 'smartq_merchant',
    is_active: true,
    is_demo: false,
    public_phone: '+91-755-1234567',
  };
  assert.equal(isLiveQueueEligibleBusiness(verifiedMerchant), true);
  assert.equal(isBookableBusinessRow(verifiedMerchant), true);
  const serializedMerchant = serializeSanitizedPublicBusinessServer(verifiedMerchant);
  assert.equal(serializedMerchant?.booking_enabled, true);
  assert.equal(serializedMerchant?.is_verified, true);
  assert.equal(serializedMerchant?.phone, '+91-755-1234567');

  const demoSandbox = {
    id: 'biz-demo-1',
    name: '[Demo] SmartQ Care Clinic',
    category: 'healthcare',
    status: 'bookable',
    booking_enabled: true,
    queue_paused: false,
    verification_status: 'demo_sandbox',
    data_source: 'smartq_demo_sandbox',
    is_active: true,
    is_demo: true,
  };
  assert.equal(isLiveQueueEligibleBusiness(demoSandbox), true);
  assert.equal(isBookableBusinessRow(demoSandbox), true);
  assert.equal(mapBusinessRow(demoSandbox).supports_smartq_booking, true);

  // Temporarily closed verified merchant: live screen still accessible, new bookings disabled
  const closedVerified = { ...verifiedMerchant, booking_enabled: false, queue_paused: true };
  assert.equal(isLiveQueueEligibleBusiness(closedVerified), true);
  assert.equal(isBookableBusinessRow(closedVerified), false);
});

test('Owner creation defaults to pending/non-bookable and admin verification blocks OSM approval', async () => {
  // 1. New owner business registration forces status='pending' and booking_enabled=false
  const createGuard = guardOwnerBusinessWritePayload({
    existing: null,
    payload: {
      name: 'New Bhopal Dental',
      status: 'bookable',
      booking_enabled: true,
    },
  });
  assert.equal(createGuard.ok, true);
  if (createGuard.ok) {
    assert.equal(createGuard.payload.status, 'pending');
    assert.equal(createGuard.payload.verification_status, 'pending');
    assert.equal(createGuard.payload.data_source, 'smartq_merchant');
    assert.equal(createGuard.payload.booking_enabled, false);
    assert.equal(createGuard.clampedBooking, true);
  }

  // 2. Unverified/pending owner business cannot turn on booking_enabled via operating toggle
  const pendingToggle = guardOwnerBusinessWritePayload({
    existing: { id: 'b-pending', status: 'pending', data_source: 'smartq_merchant' },
    payload: { booking_enabled: true, queue_paused: false },
    rejectExplicitEnableOnUnverified: true,
  });
  assert.equal(pendingToggle.ok, false);

  // 3. Verified owner can toggle booking_enabled / queue_paused freely
  const verifiedToggle = guardOwnerBusinessWritePayload({
    existing: { id: 'b-ver', status: 'bookable', data_source: 'smartq_merchant' },
    payload: { booking_enabled: false, queue_paused: true },
    rejectExplicitEnableOnUnverified: true,
  });
  assert.equal(verifiedToggle.ok, true);
  if (verifiedToggle.ok) {
    assert.equal(verifiedToggle.payload.booking_enabled, false);
    assert.equal(verifiedToggle.payload.queue_paused, true);
  }

  // 4. Admin approval rejects stale OSM row even if owner, active service, and active counter exist
  const { state, client } = createMockReviewDb(
    [
      {
        id: 'osm-with-owner',
        owner_id: 'owner-1',
        name: 'OSM Clinic With Owner',
        status: 'bookable',
        booking_enabled: true,
        verification_status: null,
        data_source: 'openstreetmap_overpass',
      },
      {
        id: 'legit-pending',
        owner_id: 'owner-2',
        name: 'Legit Bhopal Clinic',
        status: 'pending',
        booking_enabled: false,
        verification_status: 'pending',
        data_source: 'smartq_merchant',
      },
    ],
    [
      { id: 's-osm', business_id: 'osm-with-owner', is_active: true },
      { id: 's-legit', business_id: 'legit-pending', is_active: true },
    ],
    [
      { id: 'c-osm', business_id: 'osm-with-owner', is_active: true },
      { id: 'c-legit', business_id: 'legit-pending', is_active: true },
    ]
  );

  const handlers = createGovernanceHandlers({
    verifyAuthenticatedRole: createAdminAuthVerifier(),
    getServiceClient: () => client,
  });

  const osmApproveRes = createMockRes();
  await handlers.reviewBusiness(
    { params: { businessId: 'osm-with-owner' }, body: { decision: 'approve' } } as unknown as Request,
    osmApproveRes.res
  );
  assert.equal(osmApproveRes.result.statusCode, 400);
  assert.equal(osmApproveRes.result.body?.code, 'OSM_LISTING_NON_BOOKABLE');

  // Legitimate merchant approval transitions pending -> bookable + booking_enabled=true
  const legitApproveRes = createMockRes();
  await handlers.reviewBusiness(
    {
      params: { businessId: 'legit-pending' },
      body: { decision: 'approve', note: 'Ownership & counter verified' },
    } as unknown as Request,
    legitApproveRes.res
  );
  assert.equal(legitApproveRes.result.statusCode, 200);
  const updatedLegit = state.businesses.find((b) => b.id === 'legit-pending');
  assert.equal(updatedLegit?.status, 'bookable');
  assert.equal(updatedLegit?.booking_enabled, true);
  assert.equal(updatedLegit?.verification_status, 'verified');
});

test('OSM SQL repair migration is non-destructive, rerunnable, and includes trigger + RPC guards', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261202_enforce_osm_unverified_and_booking_guardrails.sql'
  );
  assert.equal(fs.existsSync(migrationPath), true);
  const sql = fs.readFileSync(migrationPath, 'utf8');

  assert.match(sql, /\bBEGIN;/);
  assert.match(sql, /\bCOMMIT;/);
  assert.match(sql, /ALTER TABLE public\.businesses\s+ALTER COLUMN booking_enabled SET DEFAULT false;/i);
  assert.match(sql, /UPDATE public\.businesses/i);
  assert.match(sql, /guard_osm_business_safety/i);
  assert.match(sql, /CREATE TRIGGER trg_guard_osm_business_safety/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_public_live_queue/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.book_queue_token/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_validated_order/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_review_business/i);

  // Must remain strictly non-destructive
  assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false);
  assert.equal(/\bTRUNCATE\b/i.test(sql), false);
});

test('Final consolidated security audit migration & PASS/FAIL verification report cover all 8 tables, 10 RPCs, admin_logs, and OSM/verified rules', () => {
  const consolidatedPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261202_final_security_audit_consolidation.sql'
  );
  const reportPath = path.resolve(
    process.cwd(),
    'supabase/verification/20261202_final_security_audit_report.sql'
  );

  assert.equal(fs.existsSync(consolidatedPath), true);
  assert.equal(fs.existsSync(reportPath), true);

  const migrationSql = fs.readFileSync(consolidatedPath, 'utf8');
  const reportSql = fs.readFileSync(reportPath, 'utf8');

  const coreTables = [
    'businesses',
    'services',
    'counters',
    'products',
    'queue_tokens',
    'orders',
    'profiles',
    'admin_logs',
  ];
  const securityRpcs = [
    'update_token_status',
    'get_public_live_queue',
    'book_queue_token',
    'call_next_token',
    'customer_switch_token_counter',
    'create_validated_order',
    'get_business_owner_dashboard',
    'get_business_customer_activity',
    'assign_counter_operator',
    'admin_review_business',
  ];

  // Consolidated migration checks
  assert.match(migrationSql, /\bBEGIN;/);
  assert.match(migrationSql, /\bCOMMIT;/);
  assert.equal(/\bDROP\s+TABLE\b/i.test(migrationSql), false);
  assert.equal(/\bTRUNCATE\s+TABLE\b/i.test(migrationSql), false);

  for (const tbl of coreTables) {
    assert.match(migrationSql, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`, 'i'));
    assert.match(migrationSql, new RegExp(`REVOKE ALL ON TABLE public\\.${tbl} FROM PUBLIC;`, 'i'));
    assert.match(migrationSql, new RegExp(`REVOKE ALL ON TABLE public\\.${tbl} FROM anon;`, 'i'));
    assert.match(migrationSql, new RegExp(`TO (?:authenticated, )?service_role;`, 'i'));
  }

  for (const rpc of securityRpcs) {
    assert.match(migrationSql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`, 'i'));
    if (rpc !== 'get_public_live_queue') {
      assert.match(migrationSql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${rpc}\\([^)]*\\) FROM anon;`, 'i'));
    }
  }

  // get_public_live_queue must restore public_display_enabled + priority fields while excluding OSM
  assert.match(migrationSql, /IF v_biz\.public_display_enabled = false THEN/i);
  assert.match(migrationSql, /'priority_enabled',\s*v_biz\.priority_enabled/i);
  assert.match(migrationSql, /'public_display_enabled',\s*false/i);

  // admin_logs RLS uses actor_id & target_type (never admin_id/target_table columns)
  assert.match(migrationSql, /WITH CHECK \(\s*actor_id = auth\.uid\(\)/i);
  assert.match(migrationSql, /INSERT INTO public\.admin_logs \(\s*actor_id,\s*action,\s*target_type,/i);

  // Final verification report checks: strictly read-only, covers all 8 tables & 10 RPCs
  const reportSqlNoComments = reportSql.replace(/--.*$/gm, '');
  assert.match(reportSql, /OVERALL_AUDIT_STATUS/);
  assert.match(reportSql, /'PASS'/);
  assert.match(reportSql, /'FAIL'/);
  assert.match(
    reportSqlNoComments,
    /final_report AS \([\s\S]*UNION ALL[\s\S]*\)\s*SELECT check_id, category, target, status, details\s+FROM final_report\s+ORDER BY\s+CASE check_id WHEN '00_SUMMARY' THEN 0 ELSE 1 END/i
  );
  assert.equal(
    /\b(INSERT\s+INTO|UPDATE\s+public\.\w+\s+SET|DELETE\s+FROM|DROP\s+TABLE|TRUNCATE\s+TABLE)\b/i.test(
      reportSqlNoComments
    ),
    false
  );

  for (const tbl of coreTables) {
    assert.match(reportSql, new RegExp(`'${tbl}'`));
  }
  for (const rpc of securityRpcs) {
    assert.match(reportSql, new RegExp(`'${rpc}'`));
  }
});

test('SECURITY DEFINER search_path remediation migration & 14-function overload verification SQL are non-destructive and preserve bodies/signatures/grants', () => {
  const fixPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261202_fix_secdef_search_path_configurations.sql'
  );
  const verifyPath = path.resolve(
    process.cwd(),
    'supabase/verification/20261202_verify_secdef_and_overloads.sql'
  );

  assert.equal(fs.existsSync(fixPath), true);
  assert.equal(fs.existsSync(verifyPath), true);

  const fixSql = fs.readFileSync(fixPath, 'utf8');
  const fixNoComments = fixSql.replace(/--.*$/gm, '');
  const verifySql = fs.readFileSync(verifyPath, 'utf8');
  const verifyNoComments = verifySql.replace(/--.*$/gm, '');

  // Migration checks: only ALTER FUNCTION ... SET search_path = public, pg_temp; zero body/signature/grant mutations
  assert.match(fixSql, /\bBEGIN;/);
  assert.match(fixSql, /\bCOMMIT;/);
  assert.match(fixNoComments, /ALTER FUNCTION %s SET search_path = public, pg_temp/i);
  assert.match(fixNoComments, /search_path=public,pg_temp/i);
  assert.equal(/\b(DROP\s+FUNCTION|DROP\s+TABLE|CREATE\s+OR\s+REPLACE\s+FUNCTION|TRUNCATE|REVOKE|GRANT)\b/i.test(fixNoComments), false);

  // Verification SQL checks: read-only, inspects all SECURITY DEFINER functions & overloads safely
  assert.match(verifyNoComments, /p\.prosecdef\s*=\s*true/i);
  assert.match(verifyNoComments, /search_path=public,pg_temp/i);
  assert.match(verifyNoComments, /pg_get_function_identity_arguments\(p\.oid\)/i);
  assert.match(verifyNoComments, /pg_get_function_result\(p\.oid\)/i);
  assert.match(verifyNoComments, /'get_public_live_queue'/);
  assert.match(verifyNoComments, /'book_queue_token'/);
  assert.match(verifyNoComments, /'update_token_status'/);
  assert.match(
    verifyNoComments,
    /final_report AS \([\s\S]*UNION ALL[\s\S]*\)\s*SELECT check_id, category, target, status, details\s+FROM final_report\s+ORDER BY\s+CASE check_id WHEN '00_SUMMARY' THEN 0 ELSE 1 END/i
  );
  assert.equal(
    /\b(INSERT\s+INTO|UPDATE\s+public\.\w+\s+SET|DELETE\s+FROM|DROP\s+TABLE|TRUNCATE\s+TABLE|ALTER\s+FUNCTION)\b/i.test(
      verifyNoComments
    ),
    false
  );
});


