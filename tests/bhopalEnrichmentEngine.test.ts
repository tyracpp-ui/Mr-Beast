import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import {
  BHOPAL_46_ENRICHED_BUSINESSES,
  BHOPAL_46_QUALITY_SUMMARY,
  BHOPAL_ENRICHED_BY_SLUG,
} from '../src/data/bhopalEnrichedDirectory';
import {
  auditBusinessQuality,
  detectDuplicateBranches,
  evaluateOpenNowIst,
  isGenericBhopalCentroid,
  isValidBhopalPinCode,
  isValidEmailFormat,
  isValidHttpUrl,
  isValidIndianPhone,
  isVerifiedBhopalCoordinate,
} from '../src/lib/businessQualityEngine';
import {
  PUBLIC_DIRECTORY_DATA_SOURCE,
  serializePublicDirectoryBusinessServer,
  serializeSanitizedPublicBusinessServer,
} from '../src/lib/osmSafety';
import {
  createGovernanceHandlers,
  type GovernanceAuthResult,
  type GovernanceRole,
} from '../src/server/governanceHandlers';
import { filterAndRankBusinesses, mapBusinessRow } from '../src/services/businessService';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ONBOARDING_SQL_PATH = path.join(
  ROOT,
  'supabase/migrations/20261202_bhopal_real_businesses_onboarding.sql'
);
const SCHEMA_SQL_PATH = path.join(
  ROOT,
  'supabase/migrations/20261203_bhopal_enrichment_and_governance_schema.sql'
);
const DATA_SQL_PATH = path.join(
  ROOT,
  'supabase/migrations/20261203_bhopal_46_businesses_enrichment_data.sql'
);
const VERIFY_SQL_PATH = path.join(
  ROOT,
  'supabase/verification/20261203_bhopal_enrichment_verification.sql'
);
const ROLLBACK_SQL_PATH = path.join(
  ROOT,
  'supabase/verification/20261203_bhopal_enrichment_rollback.sql'
);

test('Enriched dataset contains exactly 46 audited Bhopal businesses with zero duplicates and exact onboarding reconciliation', () => {
  assert.equal(BHOPAL_46_ENRICHED_BUSINESSES.length, 46);
  assert.equal(Object.keys(BHOPAL_ENRICHED_BY_SLUG).length, 46);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.totalAudited, 46);

  const duplicates = detectDuplicateBranches(BHOPAL_46_ENRICHED_BUSINESSES);
  assert.deepEqual(duplicates, []);

  // Reconcile against the 48-row onboarding migration (46 new + 2 skipped duplicates)
  const onboardingSql = fs.readFileSync(ONBOARDING_SQL_PATH, 'utf8');
  const skippedDuplicates = new Set([
    'asha-niketan-hospital-arera-colony-bhopal',
    'bansal-hospital-shahpura-bhopal',
  ]);
  for (const rec of BHOPAL_46_ENRICHED_BUSINESSES) {
    assert.equal(skippedDuplicates.has(rec.slug), false, `Skipped duplicate must not be enriched: ${rec.slug}`);
    assert.ok(
      onboardingSql.includes(`'${rec.slug}'`),
      `Enriched slug ${rec.slug} must match the 20261202 onboarding migration`
    );
  }
});

test('All 46 enriched records preserve strict non-booking, unverified, owner_id=NULL security invariants', () => {
  for (const rec of BHOPAL_46_ENRICHED_BUSINESSES) {
    assert.equal(rec.data_source, PUBLIC_DIRECTORY_DATA_SOURCE);
    assert.equal(rec.status, 'unverified');
    assert.equal(rec.verification_status, 'unverified');
    assert.equal(rec.booking_enabled, false);
    assert.equal(rec.owner_id, null);
    assert.equal(rec.is_demo, false);
    assert.equal(rec.city, 'Bhopal');
    assert.ok(isValidHttpUrl(rec.source_url), `Invalid source_url on ${rec.slug}`);
    assert.ok(rec.field_evidence.length >= 2, `Missing field evidence on ${rec.slug}`);
    for (const ev of rec.field_evidence) {
      assert.ok(isValidHttpUrl(ev.source_url), `Invalid evidence source_url on ${rec.slug}.${ev.field_name}`);
    }
  }
});

test('Coordinate validation rejects [0,0], out-of-Bhopal coordinates, and generic city centroids; NULL coords stay NULL', () => {
  assert.equal(isVerifiedBhopalCoordinate(0, 0), false);
  assert.equal(isVerifiedBhopalCoordinate(null, null), false);
  assert.equal(isVerifiedBhopalCoordinate(28.6139, 77.209), false); // New Delhi
  assert.equal(isGenericBhopalCentroid(23.2599, 77.4126), true);
  assert.equal(isVerifiedBhopalCoordinate(23.2599, 77.4126), false);
  assert.equal(isGenericBhopalCentroid(23.249647, 77.426291), true);
  assert.equal(isVerifiedBhopalCoordinate(23.249647, 77.426291), false);
  assert.equal(isVerifiedBhopalCoordinate(23.2334717, 77.4398402), true); // Flesh Fitness Club verified pin

  let verifiedCoordCount = 0;
  let nullCoordCount = 0;
  for (const rec of BHOPAL_46_ENRICHED_BUSINESSES) {
    if (rec.lat === null && rec.lng === null) {
      nullCoordCount += 1;
      assert.equal(rec.location_accuracy, 'unverified_missing');
    } else {
      verifiedCoordCount += 1;
      assert.equal(
        isVerifiedBhopalCoordinate(rec.lat, rec.lng),
        true,
        `Non-null coordinates on ${rec.slug} must pass verified Bhopal coordinate check`
      );
    }
  }
  assert.equal(verifiedCoordCount, 35);
  assert.equal(nullCoordCount, 11);
});

test('Contact, PIN, email, and URL validators enforce format hygiene and preserve NULLs for unpublished fields', () => {
  assert.equal(isValidBhopalPinCode('462016'), true);
  assert.equal(isValidBhopalPinCode('4520249'), false); // BGS Honda typo PIN
  assert.equal(isValidBhopalPinCode('110001'), false);
  assert.equal(isValidIndianPhone('+91 755 242 2222'), true);
  assert.equal(isValidIndianPhone('9999999999'), false);
  assert.equal(isValidEmailFormat('info@narmadahealthgroup.com'), true);
  assert.equal(isValidEmailFormat('not-an-email'), false);
  assert.equal(isValidHttpUrl('https://www.bghbhopal.com/'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);

  // Verify unpublished fields remain null rather than fabricated
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.pinCode, 43);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.operatingHours, 37);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.publicEmail, 39);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.secondaryPhone, 18);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.whatsapp, 15);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.images, 29);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.coordinates, 35);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.phone, 46);
  assert.equal(BHOPAL_46_QUALITY_SUMMARY.completeness.website, 45);
});

test('Real source conflicts are deterministically flagged NEEDS_REVIEW', () => {
  const expectedNeedsReview = [
    'dr-lal-pathlabs-bittan-market-bhopal',
    'nikky-bawa-medi-salon-lalghati-bhopal',
    'bgs-honda-kolar-road-bhopal',
    'suditi-hospital-lalghati-bhopal',
    'titan-eye-plus-new-market-bhopal',
    'surjeet-hyundai-service-kolar-road-bhopal',
  ];

  for (const slug of expectedNeedsReview) {
    const rec = BHOPAL_ENRICHED_BY_SLUG[slug];
    assert.ok(rec, `Missing expected record ${slug}`);
    const audit = auditBusinessQuality(rec);
    assert.equal(
      audit.qualityStatus,
      'NEEDS_REVIEW',
      `Expected ${slug} to be flagged NEEDS_REVIEW, got ${audit.qualityStatus}`
    );
  }
});

test('evaluateOpenNowIst handles open windows, midday breaks, closed weekdays, 24/7 hospitals, and unknown unverified hours', () => {
  // 1. Smile Gallery Dental Wellness Centre: Mon-Sat 10:30-14:00 & 17:00-20:30 (break 14:00-17:00), Sun Closed
  const smileGallery =
    BHOPAL_ENRICHED_BY_SLUG['smile-gallery-dental-wellness-centre-arera-colony-bhopal'];
  assert.ok(smileGallery);
  // Wednesday 2026-12-02 11:30 IST = 2026-12-02T06:00:00Z
  const wedMorning = evaluateOpenNowIst(smileGallery.operating_hours, new Date('2026-12-02T06:00:00Z'));
  assert.equal(wedMorning.status, 'open');
  assert.equal(wedMorning.isOpen, true);

  // Wednesday 2026-12-02 15:00 IST = 2026-12-02T09:30:00Z (midday break)
  const wedBreak = evaluateOpenNowIst(smileGallery.operating_hours, new Date('2026-12-02T09:30:00Z'));
  assert.equal(wedBreak.status, 'break');
  assert.equal(wedBreak.isOpen, false);

  // Sunday 2026-12-06 12:00 IST = 2026-12-06T06:30:00Z (Sunday closed)
  const sunClosed = evaluateOpenNowIst(smileGallery.operating_hours, new Date('2026-12-06T06:30:00Z'));
  assert.equal(sunClosed.status, 'closed');
  assert.equal(sunClosed.isOpen, false);

  // 2. IFB Point MP Nagar: Closed Wednesdays
  const ifbPoint = BHOPAL_ENRICHED_BY_SLUG['ifb-point-mp-nagar-bhopal'];
  assert.ok(ifbPoint);
  const ifbWed = evaluateOpenNowIst(ifbPoint.operating_hours, new Date('2026-12-02T07:00:00Z'));
  assert.equal(ifbWed.status, 'closed');
  assert.equal(ifbWed.isOpen, false);

  // 3. Narmada Trauma Centre: 24/7 Emergency Hospital
  const narmada = BHOPAL_ENRICHED_BY_SLUG['narmada-trauma-centre-arera-colony-bhopal'];
  assert.ok(narmada);
  const narmada3am = evaluateOpenNowIst(narmada.operating_hours, new Date('2026-12-02T21:30:00Z')); // 03:00 IST
  assert.equal(narmada3am.status, 'open');
  assert.equal(narmada3am.isOpen, true);

  // 4. Unverified hours (Chahak General Hospital has empty operating_hours) -> strictly unknown
  const chahak = BHOPAL_ENRICHED_BY_SLUG['chahak-general-hospital-kohefiza-bhopal'];
  assert.ok(chahak);
  const unknownEval = evaluateOpenNowIst(chahak.operating_hours, new Date('2026-12-02T06:00:00Z'));
  assert.equal(unknownEval.status, 'unknown');
  assert.equal(unknownEval.isOpen, null);
});

test('filterAndRankBusinesses supports subcategory, localityFilter, openNowOnly, verifiedInfoOnly, and hasPublicContactOnly', () => {
  const sampleItems = [
    BHOPAL_ENRICHED_BY_SLUG['smile-gallery-dental-wellness-centre-arera-colony-bhopal'],
    BHOPAL_ENRICHED_BY_SLUG['chahak-general-hospital-kohefiza-bhopal'],
    BHOPAL_ENRICHED_BY_SLUG['ifb-point-mp-nagar-bhopal'],
    BHOPAL_ENRICHED_BY_SLUG['flesh-fitness-club-mp-nagar-bhopal'],
  ].map((rec, idx) =>
    mapBusinessRow({
      id: `dir-${idx + 1}`,
      slug: rec.slug,
      name: rec.name,
      category: rec.category,
      subcategory: rec.subcategory,
      address: rec.address,
      locality: rec.locality,
      city: rec.city,
      lat: rec.lat,
      lng: rec.lng,
      public_phone: rec.phone,
      website: rec.website,
      data_source: rec.data_source,
      status: 'unverified',
      verification_status: 'unverified',
      booking_enabled: false,
      owner_id: null,
      is_demo: false,
    })
  );

  // Wednesday 11:30 IST -> Smile Gallery OPEN, Flesh Fitness OPEN, IFB Point CLOSED (Wed), Chahak UNKNOWN (unverified)
  const wed1130Ist = new Date('2026-12-02T06:00:00Z');
  const openOnly = filterAndRankBusinesses(sampleItems, {
    openNowOnly: true,
    nowDate: wed1130Ist,
  });
  assert.deepEqual(
    openOnly.map((b) => b.slug).sort(),
    [
      'flesh-fitness-club-mp-nagar-bhopal',
      'smile-gallery-dental-wellness-centre-arera-colony-bhopal',
    ]
  );

  // Locality filter
  const mpNagarOnly = filterAndRankBusinesses(sampleItems, { localityFilter: 'MP Nagar' });
  assert.equal(mpNagarOnly.length, 2);

  // Subcategory filter
  const dentalOnly = filterAndRankBusinesses(sampleItems, {
    subcategory: sampleItems[0].subcategory,
  });
  assert.equal(dentalOnly.length, 1);
  assert.equal(dentalOnly[0].slug, 'smile-gallery-dental-wellness-centre-arera-colony-bhopal');

  // Has Public Contact filter
  const withContact = filterAndRankBusinesses(sampleItems, { hasPublicContactOnly: true });
  assert.equal(withContact.length, 4);
});

test('Public directory serialization clamps booking_enabled=false while OSM listings continue stripping contacts', () => {
  // Even if tampered flags were passed in, directory serializer clamps strictly unverified & non-bookable
  const tamperedDir = serializePublicDirectoryBusinessServer({
    id: 'dir-1',
    slug: 'smile-gallery-dental-wellness-centre-arera-colony-bhopal',
    name: 'Smile Gallery Dental Wellness Centre',
    category: 'healthcare',
    data_source: PUBLIC_DIRECTORY_DATA_SOURCE,
    status: 'bookable',
    verification_status: 'verified',
    booking_enabled: true,
    owner_id: 'attacker-id',
    public_phone: '+91 81092 86862',
    public_email: 'smilegallerybhopal@gmail.com',
  });

  assert.ok(tamperedDir, 'Public directory serializer should return sanitized payload');
  assert.equal(tamperedDir.status, 'unverified');
  assert.equal(tamperedDir.verification_status, 'unverified');
  assert.equal(tamperedDir.is_verified, false);
  assert.equal(tamperedDir.booking_enabled, false);
  assert.equal('owner_id' in tamperedDir, false);
  assert.equal(tamperedDir.phone, '+91 81092 86862');
  assert.equal(tamperedDir.email, 'smilegallerybhopal@gmail.com');

  // OSM serializer still strips phone/email and remains non-bookable
  const osmRow = serializeSanitizedPublicBusinessServer({
    id: 'osm-1',
    slug: 'osm-shop-1',
    name: 'OSM Shop',
    category: 'retail',
    data_source: 'openstreetmap',
    status: 'bookable',
    booking_enabled: true,
    public_phone: '+91 9876543210',
    email: 'private@example.com',
  });
  assert.ok(osmRow, 'OSM serializer should return sanitized payload');
  assert.equal(osmRow.booking_enabled, false);
  assert.equal(osmRow.status, 'unverified');
  assert.equal('phone' in osmRow ? osmRow.phone : null, null);
  assert.equal('email' in osmRow ? osmRow.email : null, null);
});

test('All 4 SQL migration, verification, and rollback files enforce schema, RLS, and non-destructive safeguards', () => {
  const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
  const dataSql = fs.readFileSync(DATA_SQL_PATH, 'utf8');
  const verifySql = fs.readFileSync(VERIFY_SQL_PATH, 'utf8');
  const rollbackSql = fs.readFileSync(ROLLBACK_SQL_PATH, 'utf8');

  // Schema migration: 5 normalized tables + RLS + SECURITY INVOKER + safe search_path + zero anon governance grants
  for (const table of [
    'business_operating_hours',
    'business_public_services',
    'business_media_assets',
    'business_field_evidence',
    'business_quality_audits',
  ]) {
    assert.ok(
      new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+public\\.${table}\\b`).test(schemaSql),
      `Missing table ${table}`
    );
    assert.ok(
      new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`).test(
        schemaSql
      ),
      `Missing RLS on ${table}`
    );
  }
  assert.ok(schemaSql.includes('SECURITY INVOKER'));
  assert.equal(/SECURITY\s+DEFINER/i.test(schemaSql), false, 'Schema migration must not define new SECURITY DEFINER functions');
  assert.ok(schemaSql.includes('SET search_path = public, pg_temp'));
  assert.ok(
    /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.smartq_touch_enrichment_updated_at\(\)\s+TO\s+authenticated,\s*service_role/i.test(
      schemaSql
    ),
    'Trigger helper must grant EXECUTE to authenticated and service_role'
  );
  assert.equal(
    /\bb\.status\s+IN\s*\(/i.test(schemaSql),
    false,
    'RLS policies must cast b.status::text to avoid Postgres enum input error on active'
  );
  assert.ok(schemaSql.includes("lower(COALESCE(b.status::text, '')) IN ('verified', 'bookable', 'active')"));
  assert.ok(schemaSql.includes("lower(p.role::text) = 'admin'"));
  assert.ok(
    /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.business_field_evidence\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i.test(
      schemaSql
    )
  );
  assert.ok(
    /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.business_quality_audits\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i.test(
      schemaSql
    )
  );

  // Data migration: strictly guarded WHERE clause, zero operational child table writes, all 46 slugs included
  assert.ok(dataSql.includes("data_source = 'bhopal_public_directory_2026'"));
  assert.ok(dataSql.includes('owner_id IS NULL'));
  assert.ok(dataSql.includes('booking_enabled = false'));
  assert.ok(dataSql.includes("b.status::text = 'unverified'"));
  assert.ok(dataSql.includes('v_opening_hours_type'));
  assert.equal(/INSERT\s+INTO\s+public\.(services|counters|products|queue_tokens|orders)\b/i.test(dataSql), false);
  assert.equal(/\b(owner_id|booking_enabled|status|verification_status|is_demo)\s*=/i.test(dataSql.split('SET')[1].split('FROM _smartq_bhopal_46_enrichment')[0]), false);
  for (const rec of BHOPAL_46_ENRICHED_BUSINESSES) {
    assert.ok(dataSql.includes(`'${rec.slug}'`), `Data migration missing slug ${rec.slug}`);
  }

  // Verification SQL: enum-safe COALESCE, all 12 checks, outer SELECT ORDER BY, read-only
  assert.ok(verifySql.includes("COALESCE(to_jsonb(b)->>'verification_status', b.status::text)"));
  assert.ok(verifySql.includes('public.products'));
  assert.ok(verifySql.includes('public.orders'));
  assert.ok(verifySql.includes('09_PUBLIC_SERVICES_ISOLATED'));
  assert.ok(verifySql.includes('10_SECDEF_SEARCH_PATH_INTACT'));
  assert.ok(verifySql.includes('11_OSM_GUARDRAIL_TRIGGER_INTACT'));
  assert.ok(verifySql.includes('12_ADMIN_GOVERNANCE_POLICIES'));
  assert.ok(verifySql.includes('FROM ('));
  assert.ok(verifySql.includes("CASE check_id WHEN '00_SUMMARY' THEN 0 ELSE 1 END"));
  assert.equal(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i.test(verifySql.replace(/--[^\n]*/g, '')), false);

  // Rollback SQL: never deletes rows from public.businesses and reverts enrichment cleanly
  assert.equal(/DELETE\s+FROM\s+public\.businesses\b/i.test(rollbackSql), false);
  assert.ok(rollbackSql.includes("data_source = 'bhopal_public_directory_2026'"));
  assert.ok(rollbackSql.includes("status::text = 'unverified'"));
  assert.ok(rollbackSql.includes("'titan-eye-plus-new-market-bhopal'"));
  assert.ok(rollbackSql.includes("'surjeet-hyundai-service-kolar-road-bhopal'"));
});

test('Admin Data Governance API enforces admin-only auth and never mutates booking_enabled or owner_id', async () => {
  const adminLogs: Array<Record<string, unknown>> = [];
  const businessRows = [
    {
      id: 'biz-smile',
      slug: 'smile-gallery-dental-wellness-centre-arera-colony-bhopal',
      data_source: PUBLIC_DIRECTORY_DATA_SOURCE,
      status: 'unverified',
      verification_status: 'unverified',
      booking_enabled: false,
      owner_id: null,
    },
  ];
  const evidenceUpdates: Array<Record<string, unknown>> = [];

  const mockClient = {
    from: (table: string) => {
      let pendingUpdate: Record<string, unknown> | null = null;
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        is: () => builder,
        limit: () => Promise.resolve({ data: table === 'businesses' ? businessRows : [], error: null }),
        maybeSingle: async () => ({ data: table === 'businesses' ? businessRows[0] : null, error: null }),
        insert: (payload: Record<string, unknown>) => {
          if (table === 'admin_logs') adminLogs.push(payload);
          return Promise.resolve({ data: payload, error: null });
        },
        update: (patch: Record<string, unknown>) => {
          pendingUpdate = patch;
          return {
            eq: () => ({
              eq: async () => {
                if (table === 'business_field_evidence' && pendingUpdate) {
                  evidenceUpdates.push(pendingUpdate);
                }
                return { data: null, error: null };
              },
            }),
          };
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;

  const makeRes = () => {
    let statusCode = 200;
    let body: unknown = null;
    const res = {
      setHeader: () => res,
      status: (code: number) => {
        statusCode = code;
        return res;
      },
      json: (payload: unknown) => {
        body = payload;
        return res;
      },
    } as unknown as Response;
    return { res, getStatus: () => statusCode, getBody: () => body as Record<string, unknown> };
  };

  // 1. Reject non-admin caller
  const forbiddenHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: async (_req: Request, allowed?: readonly GovernanceRole[]): Promise<GovernanceAuthResult> => {
      if (allowed?.includes('admin')) {
        return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Admin role required.' };
      }
      return { ok: true, userId: 'u-1', role: 'customer', fullName: 'Customer' };
    },
    getServiceClient: () => mockClient,
  });

  const forbiddenOverview = makeRes();
  await forbiddenHandlers.getDataGovernanceOverview({} as Request, forbiddenOverview.res);
  assert.equal(forbiddenOverview.getStatus(), 403);

  const forbiddenReview = makeRes();
  await forbiddenHandlers.reviewFieldEvidence(
    {
      body: {
        slug: 'smile-gallery-dental-wellness-centre-arera-colony-bhopal',
        fieldName: 'opening_hours',
        reviewStatus: 'accepted',
      },
    } as Request,
    forbiddenReview.res
  );
  assert.equal(forbiddenReview.getStatus(), 403);

  // 2. Allow admin caller to fetch overview & submit controlled field review
  const adminHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: async (): Promise<GovernanceAuthResult> => ({
      ok: true,
      userId: 'admin-1',
      role: 'admin',
      fullName: 'SmartQ Admin',
    }),
    getServiceClient: () => mockClient,
  });

  const okOverview = makeRes();
  await adminHandlers.getDataGovernanceOverview({} as Request, okOverview.res);
  assert.equal(okOverview.getStatus(), 200);
  assert.equal(okOverview.getBody().ok, true);
  assert.equal((okOverview.getBody().records as unknown[]).length, 46);

  const okReview = makeRes();
  await adminHandlers.reviewFieldEvidence(
    {
      body: {
        slug: 'smile-gallery-dental-wellness-centre-arera-colony-bhopal',
        fieldName: 'opening_hours',
        reviewStatus: 'accepted',
        reviewNotes: 'Confirmed on official clinic page',
      },
    } as Request,
    okReview.res
  );
  assert.equal(okReview.getStatus(), 200);
  assert.equal(okReview.getBody().ok, true);
  assert.equal(okReview.getBody().persistedToEvidenceTable, true);
  assert.equal(evidenceUpdates.length, 1);
  assert.equal(evidenceUpdates[0].review_status, 'accepted');
  assert.equal(adminLogs.length, 1);
  assert.equal((adminLogs[0].details as Record<string, unknown>).booking_enabled_modified, false);
  // Confirm business row was NEVER mutated
  assert.equal(businessRows[0].booking_enabled, false);
  assert.equal(businessRows[0].status, 'unverified');
  assert.equal(businessRows[0].owner_id, null);
});
