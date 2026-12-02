-- ============================================================================
-- SMARTQ 2.0 — FINAL CONSOLIDATED SECURITY & INTEGRITY VERIFICATION REPORT
-- File: supabase/verification/20261202_final_security_audit_report.sql
--
-- PURPOSE:
--   Single read-only audit query returning a compact PASS / FAIL report across:
--     * All 8 core tables (RLS enabled, PUBLIC/anon isolation, service_role grants)
--     * All 10 security-sensitive RPCs (single overload, SECURITY DEFINER,
--       safe search_path, PUBLIC/anon denial on private/mutating RPCs,
--       get_public_live_queue OSM & public_display_enabled guardrails)
--     * Global SECURITY DEFINER search_path & Phase 16 notification RPC sweep
--     * admin_logs schema & RLS policies (actor_id, target_type, append-only)
--     * OSM / unverified booking guardrails & verified business preservation
--
-- HOW TO RUN:
--   Execute this entire file in Supabase SQL Editor AFTER applying:
--     supabase/migrations/20261202_final_security_audit_consolidation.sql
--   Expect row `00_SUMMARY` (`OVERALL_AUDIT_STATUS`) to report `PASS`.
-- ============================================================================

WITH
core_tables(table_name, table_kind, required_service_privs) AS (
  VALUES
    ('businesses',   'public_catalogue',    ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('services',     'public_catalogue',    ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('counters',     'public_catalogue',    ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('products',     'public_catalogue',    ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('queue_tokens', 'private_operational', ARRAY['SELECT','INSERT','UPDATE']),
    ('orders',       'private_operational', ARRAY['SELECT','INSERT','UPDATE']),
    ('profiles',     'private_operational', ARRAY['SELECT','UPDATE']),
    ('admin_logs',   'private_operational', ARRAY['SELECT','INSERT'])
),
table_audit AS (
  SELECT
    'T-' || ct.table_name AS check_id,
    'CORE_TABLE' AS category,
    'public.' || ct.table_name AS target,
    CASE
      WHEN cls.oid IS NULL OR cls.relrowsecurity IS NOT TRUE THEN 'FAIL'
      WHEN ct.table_kind = 'private_operational' AND (
        SELECT COUNT(*) FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public'
          AND tp.table_name = ct.table_name
          AND tp.grantee IN ('PUBLIC', 'anon')
      ) > 0 THEN 'FAIL'
      WHEN ct.table_kind = 'public_catalogue' AND (
        SELECT COUNT(*) FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public'
          AND tp.table_name = ct.table_name
          AND (
            tp.grantee = 'PUBLIC'
            OR (tp.grantee = 'anon' AND tp.privilege_type <> 'SELECT')
          )
      ) > 0 THEN 'FAIL'
      WHEN (
        SELECT COUNT(DISTINCT tp.privilege_type)
        FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public'
          AND tp.table_name = ct.table_name
          AND tp.grantee = 'service_role'
          AND tp.privilege_type = ANY(ct.required_service_privs)
      ) < cardinality(ct.required_service_privs) THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'kind=%s | rls=%s | pub_anon_unsafe=%s | service_role_privs=%s/%s',
      ct.table_kind,
      COALESCE(cls.relrowsecurity::text, 'MISSING_TABLE'),
      CASE
        WHEN ct.table_kind = 'private_operational' THEN (
          SELECT COUNT(*) FROM information_schema.table_privileges tp
          WHERE tp.table_schema = 'public' AND tp.table_name = ct.table_name AND tp.grantee IN ('PUBLIC', 'anon')
        )
        ELSE (
          SELECT COUNT(*) FROM information_schema.table_privileges tp
          WHERE tp.table_schema = 'public' AND tp.table_name = ct.table_name
            AND (tp.grantee = 'PUBLIC' OR (tp.grantee = 'anon' AND tp.privilege_type <> 'SELECT'))
        )
      END,
      (
        SELECT COUNT(DISTINCT tp.privilege_type)
        FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public' AND tp.table_name = ct.table_name
          AND tp.grantee = 'service_role' AND tp.privilege_type = ANY(ct.required_service_privs)
      ),
      cardinality(ct.required_service_privs)
    ) AS details
  FROM core_tables ct
  LEFT JOIN pg_class cls
    ON cls.relname = ct.table_name
   AND cls.relnamespace = 'public'::regnamespace
   AND cls.relkind IN ('r', 'p')
),
security_rpcs(rpc_name, allow_anon) AS (
  VALUES
    ('update_token_status',            false),
    ('get_public_live_queue',          true),
    ('book_queue_token',               false),
    ('call_next_token',                false),
    ('customer_switch_token_counter',  false),
    ('create_validated_order',         false),
    ('get_business_owner_dashboard',   false),
    ('get_business_customer_activity', false),
    ('assign_counter_operator',        false),
    ('admin_review_business',          false)
),
rpc_audit AS (
  SELECT
    'R-' || sr.rpc_name AS check_id,
    'SECURITY_RPC' AS category,
    'public.' || sr.rpc_name AS target,
    CASE
      WHEN COALESCE(proc_stats.overload_count, 0) <> 1 THEN 'FAIL'
      WHEN proc_stats.secdef_count <> 1 THEN 'FAIL'
      WHEN proc_stats.safe_search_path_count <> 1 THEN 'FAIL'
      WHEN sr.allow_anon = false AND COALESCE(priv_stats.pub_anon_exec, 0) > 0 THEN 'FAIL'
      WHEN sr.allow_anon = false AND COALESCE(priv_stats.auth_exec, 0) = 0 THEN 'FAIL'
      WHEN sr.allow_anon = true AND (
        COALESCE(priv_stats.public_exec, 0) > 0
        OR COALESCE(priv_stats.anon_exec, 0) = 0
        OR COALESCE(priv_stats.auth_exec, 0) = 0
        OR COALESCE(proc_stats.has_live_guards, false) = false
      ) THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'overloads=%s | secdef=%s | safe_search_path=%s | pub_exec=%s | anon_exec=%s | auth_exec=%s%s',
      COALESCE(proc_stats.overload_count, 0),
      COALESCE(proc_stats.secdef_count, 0),
      COALESCE(proc_stats.safe_search_path_count, 0),
      COALESCE(priv_stats.public_exec, 0),
      COALESCE(priv_stats.anon_exec, 0),
      COALESCE(priv_stats.auth_exec, 0),
      CASE WHEN sr.allow_anon THEN format(' | live_guards=%s', COALESCE(proc_stats.has_live_guards, false)) ELSE '' END
    ) AS details
  FROM security_rpcs sr
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) AS overload_count,
      COUNT(*) FILTER (WHERE p.prosecdef = true) AS secdef_count,
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
          WHERE cfg LIKE 'search_path=%public%' AND cfg LIKE '%pg_temp%'
        )
      ) AS safe_search_path_count,
      bool_and(
        sr.rpc_name <> 'get_public_live_queue'
        OR (
          pg_get_functiondef(p.oid) ILIKE '%public_display_enabled%'
          AND pg_get_functiondef(p.oid) ILIKE '%openstreetmap%'
        )
      ) AS has_live_guards
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prokind = 'f'
      AND p.proname = sr.rpc_name
  ) proc_stats ON true
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE rp.grantee IN ('PUBLIC', 'anon') AND rp.privilege_type = 'EXECUTE') AS pub_anon_exec,
      COUNT(*) FILTER (WHERE rp.grantee = 'PUBLIC' AND rp.privilege_type = 'EXECUTE') AS public_exec,
      COUNT(*) FILTER (WHERE rp.grantee = 'anon' AND rp.privilege_type = 'EXECUTE') AS anon_exec,
      COUNT(*) FILTER (WHERE rp.grantee = 'authenticated' AND rp.privilege_type = 'EXECUTE') AS auth_exec
    FROM information_schema.routine_privileges rp
    WHERE rp.routine_schema = 'public'
      AND rp.routine_name = sr.rpc_name
  ) priv_stats ON true
),
global_secdef_and_notif_audit AS (
  SELECT
    'S-SECDEF-SEARCH-PATH' AS check_id,
    'FUNCTION_HYGIENE' AS category,
    'public.* (SECURITY DEFINER)' AS target,
    CASE
      WHEN COUNT(*) FILTER (
        WHERE NOT EXISTS (
          SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
          WHERE cfg LIKE 'search_path=%public%' AND cfg LIKE '%pg_temp%'
        )
      ) = 0 THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    format(
      'total_secdef=%s | missing_safe_search_path=%s',
      COUNT(*),
      COUNT(*) FILTER (
        WHERE NOT EXISTS (
          SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
          WHERE cfg LIKE 'search_path=%public%' AND cfg LIKE '%pg_temp%'
        )
      )
    ) AS details
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.prosecdef = true

  UNION ALL

  SELECT
    'S-PHASE16-NOTIF-GRANTS' AS check_id,
    'FUNCTION_HYGIENE' AS category,
    'public.notification_* RPCs (if installed)' AS target,
    CASE
      WHEN COUNT(*) FILTER (
        WHERE rp.grantee IN ('PUBLIC', 'anon')
           OR (rp.routine_name = 'enqueue_notification' AND rp.grantee = 'authenticated')
      ) = 0 THEN 'PASS'
      ELSE 'FAIL'
    END AS details_status,
    format(
      'unsafe_grants_found=%s',
      COUNT(*) FILTER (
        WHERE rp.grantee IN ('PUBLIC', 'anon')
           OR (rp.routine_name = 'enqueue_notification' AND rp.grantee = 'authenticated')
      )
    ) AS details
  FROM information_schema.routine_privileges rp
  WHERE rp.routine_schema = 'public'
    AND rp.routine_name IN (
      'enqueue_notification',
      'mark_notification_read',
      'mark_all_notifications_read',
      'report_customer_eta_alert'
    )
    AND rp.privilege_type = 'EXECUTE'
),
admin_logs_audit AS (
  SELECT
    'A-ADMIN-LOGS' AS check_id,
    'ADMIN_LOGS' AS category,
    'public.admin_logs (schema + RLS + append-only)' AS target,
    CASE
      WHEN (
        SELECT COUNT(*) FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = 'admin_logs' AND c.column_name IN ('actor_id', 'target_type')
      ) < 2 THEN 'FAIL'
      WHEN (
        SELECT COUNT(*) FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = 'admin_logs' AND c.column_name IN ('admin_id', 'target_table')
      ) > 0 THEN 'FAIL'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies pol
        WHERE pol.schemaname = 'public' AND pol.tablename = 'admin_logs'
          AND pol.policyname = 'admin_logs_admin_select' AND pol.cmd = 'SELECT'
          AND pol.qual ILIKE '%admin%'
      ) THEN 'FAIL'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies pol
        WHERE pol.schemaname = 'public' AND pol.tablename = 'admin_logs'
          AND pol.policyname = 'admin_logs_admin_insert' AND pol.cmd = 'INSERT'
          AND pol.with_check ILIKE '%actor_id%'
          AND pol.with_check ILIKE '%auth.uid()%'
          AND pol.with_check ILIKE '%admin%'
          AND pol.with_check NOT ILIKE '%admin_id%'
      ) THEN 'FAIL'
      WHEN (
        SELECT COUNT(*) FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public' AND tp.table_name = 'admin_logs'
          AND tp.grantee = 'authenticated' AND tp.privilege_type IN ('UPDATE', 'DELETE', 'TRUNCATE')
      ) > 0 THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'actor_target_cols=%s/2 | legacy_bad_cols=%s | policies=%s | auth_mutating_privs=%s',
      (SELECT COUNT(*) FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'admin_logs' AND c.column_name IN ('actor_id', 'target_type')),
      (SELECT COUNT(*) FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'admin_logs' AND c.column_name IN ('admin_id', 'target_table')),
      (SELECT string_agg(pol.policyname || '(' || pol.cmd || ')', ', ' ORDER BY pol.policyname) FROM pg_policies pol WHERE pol.schemaname = 'public' AND pol.tablename = 'admin_logs'),
      (SELECT COUNT(*) FROM information_schema.table_privileges tp WHERE tp.table_schema = 'public' AND tp.table_name = 'admin_logs' AND tp.grantee = 'authenticated' AND tp.privilege_type IN ('UPDATE', 'DELETE', 'TRUNCATE'))
    ) AS details
),
osm_and_verified_audit AS (
  SELECT
    'O-BOOKING-DEFAULT-TRIGGER' AS check_id,
    'OSM_GUARDRAIL' AS category,
    'public.businesses (default + trigger)' AS target,
    CASE
      WHEN lower(COALESCE((
        SELECT col.column_default FROM information_schema.columns col
        WHERE col.table_schema = 'public' AND col.table_name = 'businesses' AND col.column_name = 'booking_enabled'
      ), '')) NOT LIKE '%false%' THEN 'FAIL'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_trigger tg
        WHERE tg.tgrelid = 'public.businesses'::regclass
          AND tg.tgname = 'trg_guard_osm_business_safety'
          AND tg.tgenabled <> 'D'
      ) THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'booking_enabled_default=%s | trigger_active=%s',
      COALESCE((
        SELECT col.column_default FROM information_schema.columns col
        WHERE col.table_schema = 'public' AND col.table_name = 'businesses' AND col.column_name = 'booking_enabled'
      ), 'NULL'),
      EXISTS (
        SELECT 1 FROM pg_trigger tg
        WHERE tg.tgrelid = 'public.businesses'::regclass
          AND tg.tgname = 'trg_guard_osm_business_safety'
          AND tg.tgenabled <> 'D'
      )
    ) AS details

  UNION ALL

  SELECT
    'O-OSM-NON-BOOKABLE' AS check_id,
    'OSM_GUARDRAIL' AS category,
    'public.businesses (OSM / unverified safety)' AS target,
    CASE
      WHEN COUNT(*) FILTER (
        WHERE lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
              ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
          AND (
            COALESCE(b.booking_enabled, false) = true
            OR lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
            OR b.verification_status IS NULL
          )
      ) > 0 THEN 'FAIL'
      WHEN COUNT(*) FILTER (
        WHERE lower(COALESCE(b.status::text, '')) IN ('unverified', 'pending', 'rejected')
          AND COALESCE(b.booking_enabled, false) = true
      ) > 0 THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'total_osm=%s | unsafe_osm_rows=%s | unsafe_unpublished_bookable=%s',
      COUNT(*) FILTER (
        WHERE lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
              ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
      ),
      COUNT(*) FILTER (
        WHERE lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
              ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
          AND (
            COALESCE(b.booking_enabled, false) = true
            OR lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
            OR b.verification_status IS NULL
          )
      ),
      COUNT(*) FILTER (
        WHERE lower(COALESCE(b.status::text, '')) IN ('unverified', 'pending', 'rejected')
          AND COALESCE(b.booking_enabled, false) = true
      )
    ) AS details
  FROM public.businesses b

  UNION ALL

  SELECT
    'V-VERIFIED-BUSINESSES' AS check_id,
    'VERIFIED_INTEGRITY' AS category,
    'public.businesses (verified & demo preserved)' AS target,
    CASE
      WHEN COUNT(*) FILTER (
        WHERE NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND lower(COALESCE(b.verification_status, '')) IN ('verified', 'demo_sandbox')
        AND lower(COALESCE(b.status::text, '')) = 'unverified'
      ) > 0 THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'verified_bookable=%s | verified_paused_or_closed=%s | demo_bookable=%s | downgraded_verified=%s',
      COUNT(*) FILTER (
        WHERE NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
        AND COALESCE(b.booking_enabled, false) = true
      ),
      COUNT(*) FILTER (
        WHERE NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
        AND COALESCE(b.booking_enabled, false) = false
      ),
      COUNT(*) FILTER (
        WHERE (COALESCE(b.is_demo, false) = true OR lower(COALESCE(b.data_source, '')) = 'smartq_demo_sandbox')
          AND lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
      ),
      COUNT(*) FILTER (
        WHERE NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND lower(COALESCE(b.verification_status, '')) IN ('verified', 'demo_sandbox')
        AND lower(COALESCE(b.status::text, '')) = 'unverified'
      )
    ) AS details
  FROM public.businesses b
),
all_checks AS (
  SELECT * FROM table_audit
  UNION ALL
  SELECT * FROM rpc_audit
  UNION ALL
  SELECT * FROM global_secdef_and_notif_audit
  UNION ALL
  SELECT * FROM admin_logs_audit
  UNION ALL
  SELECT * FROM osm_and_verified_audit
),
final_report AS (
  SELECT
    '00_SUMMARY' AS check_id,
    'OVERALL' AS category,
    'OVERALL_AUDIT_STATUS' AS target,
    CASE WHEN COUNT(*) FILTER (WHERE status <> 'PASS') = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    format(
      'total_checks=%s | passed=%s | failed=%s',
      COUNT(*),
      COUNT(*) FILTER (WHERE status = 'PASS'),
      COUNT(*) FILTER (WHERE status <> 'PASS')
    ) AS details
  FROM all_checks

  UNION ALL

  SELECT check_id, category, target, status, details
  FROM all_checks
)
SELECT check_id, category, target, status, details
FROM final_report
ORDER BY
  CASE check_id WHEN '00_SUMMARY' THEN 0 ELSE 1 END,
  category,
  check_id;
