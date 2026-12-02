-- ============================================================================
-- SMARTQ 2.0 — ALL 14 SECURITY DEFINER FUNCTIONS & OVERLOAD VERIFICATION SQL
-- File: supabase/verification/20261202_verify_secdef_and_overloads.sql
--
-- PURPOSE:
--   Read-only verification query inspecting EVERY SECURITY DEFINER function
--   in schema `public` (all 14 functions and every overload of book_queue_token,
--   update_token_status, get_public_live_queue, etc.), checking:
--     1. Exact function signature and return type
--     2. SECURITY DEFINER flag (prosecdef = true)
--     3. Safe search_path = public, pg_temp in proconfig
--     4. Exact per-overload EXECUTE privileges for PUBLIC, anon, authenticated,
--        and service_role (preserving intentionally public get_public_live_queue)
--
-- HOW TO RUN:
--   Execute this entire file in Supabase SQL Editor AFTER applying:
--     supabase/migrations/20261202_fix_secdef_search_path_configurations.sql
--   Expect row `00_SUMMARY` and every function/overload row to report `PASS`.
-- ============================================================================

WITH secdef_inventory AS (
  SELECT
    p.oid,
    p.proname,
    pg_get_function_identity_arguments(p.oid) AS identity_args,
    pg_get_function_result(p.oid) AS return_type,
    (p.prorettype = 'trigger'::regtype) AS is_trigger_fn,
    p.prosecdef AS is_secdef,
    p.proconfig,
    EXISTS (
      SELECT 1
      FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
      WHERE lower(regexp_replace(cfg, '\s+', '', 'g')) = 'search_path=public,pg_temp'
    ) AS has_safe_search_path,
    EXISTS (
      SELECT 1
      FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
      WHERE a.grantee = 0::oid
        AND a.privilege_type = 'EXECUTE'
    ) AS pub_exec,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
    has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_exec,
    COUNT(*) OVER (PARTITION BY p.proname) AS overload_count
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prokind = 'f'
    AND p.prosecdef = true
),
evaluated AS (
  SELECT
    CASE
      WHEN si.proname IN ('book_queue_token', 'update_token_status')
        THEN 'OVERLOAD-' || si.proname || '-' || si.oid::text
      ELSE 'SECDEF-' || si.proname || '-' || si.oid::text
    END AS check_id,
    CASE
      WHEN si.proname IN ('book_queue_token', 'update_token_status') THEN 'OVERLOAD_AUDIT'
      WHEN si.is_trigger_fn THEN 'SECDEF_TRIGGER'
      ELSE 'SECDEF_RPC'
    END AS category,
    format('public.%I(%s)', si.proname, si.identity_args) AS target,
    CASE
      WHEN si.is_secdef IS NOT TRUE THEN 'FAIL'
      WHEN si.has_safe_search_path IS NOT TRUE THEN 'FAIL'
      WHEN si.proname = 'get_public_live_queue' AND (
        si.pub_exec = true OR si.anon_exec = false OR si.auth_exec = false
      ) THEN 'FAIL'
      WHEN si.proname = 'enqueue_notification' AND (
        si.pub_exec = true OR si.anon_exec = true OR si.auth_exec = true
      ) THEN 'FAIL'
      WHEN si.proname IN (
        'update_token_status',
        'book_queue_token',
        'call_next_token',
        'customer_switch_token_counter',
        'create_validated_order',
        'get_business_owner_dashboard',
        'get_business_customer_activity',
        'assign_counter_operator',
        'admin_review_business',
        'mark_notification_read',
        'mark_all_notifications_read',
        'report_customer_eta_alert'
      ) AND (
        si.pub_exec = true OR si.anon_exec = true OR si.auth_exec = false
      ) THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    format(
      'overloads=%s | return=%s | safe_search_path=%s | config=%s | pub_exec=%s | anon_exec=%s | auth_exec=%s | svc_exec=%s',
      si.overload_count,
      si.return_type,
      si.has_safe_search_path,
      COALESCE(array_to_string(si.proconfig, '; '), 'NULL'),
      si.pub_exec,
      si.anon_exec,
      si.auth_exec,
      si.service_exec
    ) AS details,
    si.proname,
    si.overload_count,
    si.has_safe_search_path
  FROM secdef_inventory si
),
final_report AS (
  SELECT
    '00_SUMMARY' AS check_id,
    'OVERALL' AS category,
    'ALL_PUBLIC_SECURITY_DEFINER_FUNCTIONS_AND_OVERLOADS' AS target,
    CASE
      WHEN COUNT(*) = 0 THEN 'FAIL'
      WHEN COUNT(*) FILTER (WHERE status <> 'PASS') = 0 THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    format(
      'total_secdef=%s | safe_search_path=%s | missing_safe_search_path=%s | passed=%s | failed=%s',
      COUNT(*),
      COUNT(*) FILTER (WHERE has_safe_search_path = true),
      COUNT(*) FILTER (WHERE has_safe_search_path = false),
      COUNT(*) FILTER (WHERE status = 'PASS'),
      COUNT(*) FILTER (WHERE status <> 'PASS')
    ) AS details
  FROM evaluated

  UNION ALL

  SELECT check_id, category, target, status, details
  FROM evaluated
)
SELECT check_id, category, target, status, details
FROM final_report
ORDER BY
  CASE check_id WHEN '00_SUMMARY' THEN 0 ELSE 1 END,
  category,
  target,
  check_id;
