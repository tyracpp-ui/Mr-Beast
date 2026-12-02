-- ============================================================================
-- SMARTQ 2.0 — FIX REMAINING SECURITY DEFINER SEARCH_PATH CONFIGURATIONS
-- Migration: 20261202_fix_secdef_search_path_configurations.sql
--
-- ROOT CAUSE ADDRESSED:
--   Live Supabase audit reported:
--     1. S-SECDEF-SEARCH-PATH: total_secdef=14 | missing_safe_search_path=4
--     2. R-book_queue_token:   overloads=2 | secdef=2 | safe_search_path=1
--     3. R-update_token_status: overloads=2 | secdef=2 | safe_search_path=1
--
--   The earlier consolidation loop checked `cfg LIKE 'search_path=%'`, which
--   skipped SECURITY DEFINER functions (including the extra legacy overloads
--   of book_queue_token and update_token_status plus 2 other public SECURITY
--   DEFINER functions) that already had a partial search_path (e.g. `public`
--   without `, pg_temp`) or omitted pg_temp.
--
-- SOLUTION (Idempotent, non-destructive, zero body/signature/grant mutations):
--   * Inspects all SECURITY DEFINER functions in schema `public` (including
--     every overload of book_queue_token and update_token_status).
--   * For any function whose proconfig does NOT explicitly set
--     `search_path=public,pg_temp`, applies:
--       ALTER FUNCTION public.<name>(<identity_args>) SET search_path = public, pg_temp;
--   * Preserves all function bodies, parameter signatures, return types,
--     authorization checks, RLS policies, and EXECUTE grants (including
--     intentionally public get_public_live_queue).
--   * Does NOT execute against the live database automatically.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_proc record;
  v_sig text;
  v_updated_count integer := 0;
BEGIN
  FOR v_proc IN
    SELECT
      p.oid,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS identity_args,
      p.proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.prosecdef = true
      AND NOT EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
        WHERE lower(regexp_replace(cfg, '\s+', '', 'g')) = 'search_path=public,pg_temp'
      )
    ORDER BY p.proname, p.oid
  LOOP
    v_sig := format('public.%I(%s)', v_proc.proname, v_proc.identity_args);
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', v_sig);
    v_updated_count := v_updated_count + 1;
    RAISE NOTICE 'Set search_path = public, pg_temp on % (prior proconfig: %)',
      v_sig,
      COALESCE(array_to_string(v_proc.proconfig, ', '), 'NULL');
  END LOOP;

  RAISE NOTICE 'Finished SECURITY DEFINER search_path remediation. Functions updated: %', v_updated_count;
END $$;

COMMIT;
