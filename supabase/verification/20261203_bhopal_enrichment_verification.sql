-- =============================================================================
-- SMARTQ 2.0 — BHOPAL 46 BUSINESSES ENRICHMENT & GOVERNANCE VERIFICATION REPORT
-- File: supabase/verification/20261203_bhopal_enrichment_verification.sql
-- =============================================================================
-- PURPOSE:
--   100% READ-ONLY consolidated verification suite to run AFTER executing:
--     1) supabase/migrations/20261203_bhopal_enrichment_and_governance_schema.sql
--     2) supabase/migrations/20261203_bhopal_46_businesses_enrichment_data.sql
--
-- VALIDATES:
--   - Exact 46 imported bhopal_public_directory_2026 records preserved (no duplicates)
--   - Strict security invariants (unverified, booking_enabled=false, owner_id IS NULL, is_demo=false)
--   - Zero fake operational rows in public.services, counters, products, queue_tokens, orders
--   - Valid verified Bhopal coordinates (rejects [0,0] and generic Bhopal centroids)
--   - Normalized child table population (hours, public_services, media_assets, field_evidence, quality_audits)
--   - RLS enabled and least-privilege grants enforced on all 5 new enrichment/governance tables
--   - Informational public services strictly isolated from operational public.services
--   - All SECURITY DEFINER functions retain safe search_path=public,pg_temp and trigger helper is SECURITY INVOKER
--   - Existing OSM safety trigger and public discovery policy remain intact
--   - Admin-only governance RLS policies active with zero anon/PUBLIC access
-- =============================================================================

-- -----------------------------------------------------------------------------
-- QUERY 1: Consolidated PASS / FAIL Security & Data Integrity Audit
-- -----------------------------------------------------------------------------
WITH imported AS (
  SELECT
    b.id,
    b.slug,
    b.name,
    b.category,
    b.locality,
    b.status::text AS status_val,
    b.booking_enabled,
    b.owner_id,
    b.lat,
    b.lng,
    b.pin_code,
    b.secondary_phone,
    b.public_email,
    b.whatsapp_number,
    b.website,
    b.source_url,
    b.description,
    b.opening_hours_verified,
    b.quality_status,
    b.data_confidence_score,
    COALESCE(to_jsonb(b)->>'public_phone', to_jsonb(b)->>'phone') AS primary_phone,
    COALESCE((to_jsonb(b)->>'is_demo')::boolean, false) AS is_demo_flag,
    COALESCE(to_jsonb(b)->>'verification_status', b.status::text) AS verification_status_val
  FROM public.businesses b
  WHERE b.data_source = 'bhopal_public_directory_2026'
),
child_counts AS (
  SELECT
    (SELECT count(*) FROM public.services s               JOIN imported i ON i.id = s.business_id) AS fake_operational_services,
    (SELECT count(*) FROM public.counters c               JOIN imported i ON i.id = c.business_id) AS fake_counters,
    (SELECT count(*) FROM public.products pr              JOIN imported i ON i.id = pr.business_id) AS fake_products,
    (SELECT count(*) FROM public.queue_tokens qt          JOIN imported i ON i.id = qt.business_id) AS fake_queue_tokens,
    (SELECT count(*) FROM public.orders o                 JOIN imported i ON i.id = o.business_id) AS fake_orders,
    (SELECT count(*) FROM public.business_operating_hours h  JOIN imported i ON i.id = h.business_id) AS structured_hour_rows,
    (SELECT count(*) FROM public.business_public_services ps JOIN imported i ON i.id = ps.business_id) AS public_service_rows,
    (SELECT count(*) FROM public.business_public_services ps JOIN imported i ON i.id = ps.business_id WHERE ps.is_informational_only IS DISTINCT FROM true) AS non_informational_public_services,
    (SELECT count(*) FROM public.business_media_assets m     JOIN imported i ON i.id = m.business_id) AS media_asset_rows,
    (SELECT count(*) FROM public.business_field_evidence fe  JOIN imported i ON i.id = fe.business_id) AS field_evidence_rows,
    (SELECT count(*) FROM public.business_quality_audits qa  JOIN imported i ON i.id = qa.business_id) AS quality_audit_rows
),
rls_status AS (
  SELECT
    count(*) FILTER (WHERE c.relrowsecurity) AS tables_with_rls,
    count(*) AS total_enrichment_tables
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'business_operating_hours',
      'business_public_services',
      'business_media_assets',
      'business_field_evidence',
      'business_quality_audits'
    )
),
anon_governance_leaks AS (
  SELECT
    (
      SELECT count(*)
      FROM information_schema.role_table_grants g
      WHERE g.table_schema = 'public'
        AND g.grantee IN ('anon', 'PUBLIC')
        AND (
          (g.table_name IN ('business_field_evidence', 'business_quality_audits'))
          OR (
            g.table_name IN ('business_operating_hours', 'business_public_services', 'business_media_assets')
            AND g.privilege_type <> 'SELECT'
          )
        )
    )
    + (
      SELECT count(*)
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'smartq_touch_enrichment_updated_at'
        AND (
          has_function_privilege('anon', p.oid, 'EXECUTE')
          OR has_function_privilege('public', p.oid, 'EXECUTE')
        )
    )
    AS leaked_grants
),
secdef_check AS (
  SELECT
    count(*) FILTER (WHERE p.prosecdef = true) AS total_secdef,
    count(*) FILTER (
      WHERE p.prosecdef = true
        AND NOT EXISTS (
          SELECT 1
          FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
          WHERE lower(regexp_replace(cfg, '\s+', '', 'g')) = 'search_path=public,pg_temp'
        )
    ) AS unsafe_secdef,
    count(*) FILTER (
      WHERE p.proname = 'smartq_touch_enrichment_updated_at'
        AND p.prosecdef = false
        AND EXISTS (
          SELECT 1
          FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
          WHERE lower(regexp_replace(cfg, '\s+', '', 'g')) = 'search_path=public,pg_temp'
        )
    ) AS helper_fn_ok,
    count(*) FILTER (
      WHERE p.proname = 'smartq_touch_enrichment_updated_at'
        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    ) AS helper_auth_exec
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prokind = 'f'
),
osm_guardrail_check AS (
  SELECT
    (
      SELECT count(*)
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'businesses'
        AND t.tgname = 'trg_guard_osm_business_safety'
        AND NOT t.tgisinternal
        AND t.tgenabled <> 'D'
    ) AS active_osm_triggers,
    (
      SELECT count(*)
      FROM pg_policies pol
      WHERE pol.schemaname = 'public'
        AND pol.tablename = 'businesses'
        AND pol.policyname = 'businesses_public_discovery_published'
    ) AS discovery_policy_present
),
governance_policy_check AS (
  SELECT
    count(*) FILTER (
      WHERE pol.tablename IN ('business_field_evidence', 'business_quality_audits')
        AND ('authenticated' = ANY(pol.roles::text[]))
    ) AS admin_policies_present,
    count(*) FILTER (
      WHERE pol.tablename IN ('business_field_evidence', 'business_quality_audits')
        AND ('anon' = ANY(pol.roles::text[]) OR 'public' = ANY(pol.roles::text[]))
    ) AS leaky_policies
  FROM pg_policies pol
  WHERE pol.schemaname = 'public'
),
dup_slugs AS (
  SELECT count(*) AS dup_groups
  FROM (
    SELECT lower(trim(slug))
    FROM imported
    GROUP BY lower(trim(slug))
    HAVING count(*) > 1
  ) d
),
invalid_coords AS (
  SELECT count(*) AS bad_coord_rows
  FROM imported
  WHERE (lat IS NOT NULL OR lng IS NOT NULL)
    AND (
      lat IS NULL OR lng IS NULL
      OR (abs(lat) < 0.0001 AND abs(lng) < 0.0001)
      OR lat < 23.08 OR lat > 23.38
      OR lng < 77.25 OR lng > 77.58
      OR (abs(lat - 23.2599) < 0.0005 AND abs(lng - 77.4126) < 0.0005)
      OR (abs(lat - 23.249647) < 0.0005 AND abs(lng - 77.426291) < 0.0005)
    )
),
checks AS (
  SELECT '01_IMPORTED_COUNT' AS check_id,
    CASE WHEN (SELECT count(*) FROM imported) = 46 THEN 'PASS' ELSE 'FAIL' END AS result,
    'imported=' || (SELECT count(*) FROM imported) || ' (expected=46)' AS detail
  UNION ALL
  SELECT '02_NO_DUPLICATE_SLUGS',
    CASE WHEN (SELECT dup_groups FROM dup_slugs) = 0 THEN 'PASS' ELSE 'FAIL' END,
    'duplicate_slug_groups=' || (SELECT dup_groups FROM dup_slugs)
  UNION ALL
  SELECT '03_SECURITY_UNVERIFIED_LOCK',
    CASE WHEN (
      SELECT count(*) FROM imported
      WHERE status_val = 'unverified'
        AND verification_status_val = 'unverified'
        AND booking_enabled = false
        AND owner_id IS NULL
        AND is_demo_flag = false
    ) = (SELECT count(*) FROM imported)
      AND (SELECT count(*) FROM imported) = 46
    THEN 'PASS' ELSE 'FAIL' END,
    'locked_unverified=' || (
      SELECT count(*) FROM imported
      WHERE status_val = 'unverified' AND verification_status_val = 'unverified'
        AND booking_enabled = false AND owner_id IS NULL AND is_demo_flag = false
    ) || '/' || (SELECT count(*) FROM imported)
  UNION ALL
  SELECT '04_ZERO_FAKE_OPERATIONAL_ROWS',
    CASE WHEN (
      SELECT fake_operational_services + fake_counters + fake_products + fake_queue_tokens + fake_orders
      FROM child_counts
    ) = 0
      THEN 'PASS' ELSE 'FAIL' END,
    'services=' || (SELECT fake_operational_services FROM child_counts)
      || ' | counters=' || (SELECT fake_counters FROM child_counts)
      || ' | products=' || (SELECT fake_products FROM child_counts)
      || ' | tokens=' || (SELECT fake_queue_tokens FROM child_counts)
      || ' | orders=' || (SELECT fake_orders FROM child_counts)
  UNION ALL
  SELECT '05_VALID_BHOPAL_COORDINATES',
    CASE WHEN (SELECT bad_coord_rows FROM invalid_coords) = 0 THEN 'PASS' ELSE 'FAIL' END,
    'verified_coord_pairs=' || (SELECT count(*) FROM imported WHERE lat IS NOT NULL AND lng IS NOT NULL)
      || '/46 | invalid=' || (SELECT bad_coord_rows FROM invalid_coords)
  UNION ALL
  SELECT '06_NORMALIZED_ENRICHMENT_TABLES',
    CASE WHEN (
      SELECT structured_hour_rows > 0 AND public_service_rows > 0 AND media_asset_rows > 0
             AND field_evidence_rows > 0 AND quality_audit_rows = 46
      FROM child_counts
    ) THEN 'PASS' ELSE 'FAIL' END,
    'hours=' || (SELECT structured_hour_rows FROM child_counts)
      || ' | public_services=' || (SELECT public_service_rows FROM child_counts)
      || ' | media=' || (SELECT media_asset_rows FROM child_counts)
      || ' | evidence=' || (SELECT field_evidence_rows FROM child_counts)
      || ' | audits=' || (SELECT quality_audit_rows FROM child_counts)
  UNION ALL
  SELECT '07_ENRICHMENT_TABLES_RLS',
    CASE WHEN (SELECT tables_with_rls = 5 AND total_enrichment_tables = 5 FROM rls_status)
      THEN 'PASS' ELSE 'FAIL' END,
    'rls_enabled=' || (SELECT tables_with_rls FROM rls_status) || '/' || (SELECT total_enrichment_tables FROM rls_status)
  UNION ALL
  SELECT '08_ZERO_ANON_GOVERNANCE_LEAKS',
    CASE WHEN (SELECT leaked_grants FROM anon_governance_leaks) = 0 THEN 'PASS' ELSE 'FAIL' END,
    'leaked_anon_or_public_grants=' || (SELECT leaked_grants FROM anon_governance_leaks)
  UNION ALL
  SELECT '09_PUBLIC_SERVICES_ISOLATED',
    CASE WHEN (
      SELECT public_service_rows > 0
         AND non_informational_public_services = 0
         AND fake_operational_services = 0
      FROM child_counts
    ) THEN 'PASS' ELSE 'FAIL' END,
    'informational_rows=' || (SELECT public_service_rows FROM child_counts)
      || ' | non_informational=' || (SELECT non_informational_public_services FROM child_counts)
      || ' | operational_services=' || (SELECT fake_operational_services FROM child_counts)
  UNION ALL
  SELECT '10_SECDEF_SEARCH_PATH_INTACT',
    CASE WHEN (
      SELECT unsafe_secdef = 0 AND helper_fn_ok = 1 AND helper_auth_exec = 1
      FROM secdef_check
    ) THEN 'PASS' ELSE 'FAIL' END,
    'total_secdef=' || (SELECT total_secdef FROM secdef_check)
      || ' | unsafe_secdef=' || (SELECT unsafe_secdef FROM secdef_check)
      || ' | helper_invoker_ok=' || (SELECT helper_fn_ok FROM secdef_check)
      || ' | helper_auth_exec=' || (SELECT helper_auth_exec FROM secdef_check)
  UNION ALL
  SELECT '11_OSM_GUARDRAIL_TRIGGER_INTACT',
    CASE WHEN (
      SELECT active_osm_triggers >= 1 AND discovery_policy_present >= 1
      FROM osm_guardrail_check
    ) THEN 'PASS' ELSE 'FAIL' END,
    'osm_trigger_enabled=' || (SELECT active_osm_triggers FROM osm_guardrail_check)
      || ' | discovery_policy=' || (SELECT discovery_policy_present FROM osm_guardrail_check)
  UNION ALL
  SELECT '12_ADMIN_GOVERNANCE_POLICIES',
    CASE WHEN (
      SELECT admin_policies_present >= 2 AND leaky_policies = 0
      FROM governance_policy_check
    ) THEN 'PASS' ELSE 'FAIL' END,
    'admin_policies=' || (SELECT admin_policies_present FROM governance_policy_check)
      || ' | leaky_policies=' || (SELECT leaky_policies FROM governance_policy_check)
),
summary AS (
  SELECT
    '00_SUMMARY' AS check_id,
    CASE WHEN count(*) FILTER (WHERE result = 'FAIL') = 0 THEN 'PASS' ELSE 'FAIL' END AS result,
    'passed=' || count(*) FILTER (WHERE result = 'PASS') || '/' || count(*)
      || ' | failed=' || count(*) FILTER (WHERE result = 'FAIL') AS detail
  FROM checks
)
SELECT check_id, result, detail
FROM (
  SELECT * FROM summary
  UNION ALL
  SELECT * FROM checks
) report
ORDER BY
  CASE check_id WHEN '00_SUMMARY' THEN 0 ELSE 1 END,
  check_id;

-- -----------------------------------------------------------------------------
-- QUERY 2: Field Completeness & Quality Status Breakdown (Read-Only)
-- -----------------------------------------------------------------------------
SELECT
  count(*) AS total_businesses,
  count(*) FILTER (WHERE quality_status = 'VERIFIED') AS status_verified,
  count(*) FILTER (WHERE quality_status = 'PARTIALLY_VERIFIED') AS status_partially_verified,
  count(*) FILTER (WHERE quality_status = 'NEEDS_REVIEW') AS status_needs_review,
  count(*) FILTER (WHERE COALESCE(to_jsonb(b)->>'public_phone', to_jsonb(b)->>'phone') IS NOT NULL) AS with_primary_phone,
  count(*) FILTER (WHERE secondary_phone IS NOT NULL) AS with_secondary_phone,
  count(*) FILTER (WHERE public_email IS NOT NULL) AS with_public_email,
  count(*) FILTER (WHERE whatsapp_number IS NOT NULL) AS with_whatsapp,
  count(*) FILTER (WHERE website IS NOT NULL) AS with_website,
  count(*) FILTER (WHERE pin_code IS NOT NULL) AS with_pin_code,
  count(*) FILTER (WHERE lat IS NOT NULL AND lng IS NOT NULL) AS with_verified_coords,
  count(*) FILTER (WHERE opening_hours_verified = true) AS with_verified_hours,
  count(*) FILTER (WHERE description IS NOT NULL) AS with_description,
  count(*) FILTER (WHERE logo_url IS NOT NULL OR cover_image_url IS NOT NULL) AS with_official_media,
  round(avg(data_confidence_score)::numeric, 1) AS avg_confidence_score
FROM public.businesses b
WHERE b.data_source = 'bhopal_public_directory_2026';
