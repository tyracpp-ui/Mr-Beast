-- ============================================================================
-- SMARTQ — POST-APPLY VERIFICATION QUERIES FOR PUBLIC LIVE QUEUE TV DISPLAY
-- Companion to: supabase/migrations/20261129_public_live_queue_rpc_and_grants.sql
--
-- Run these read-only queries in the Supabase SQL Editor AFTER manually
-- reviewing and executing the migration.
-- ============================================================================

-- 1. Confirm RPC exists, exact argument types, owner, SECURITY DEFINER, and search_path:
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.proowner::regrole AS owner,
  p.prosecdef AS is_security_definer,
  p.proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'get_public_live_queue';

-- 2. Confirm EXECUTE grants on public.get_public_live_queue:
SELECT
  grantee,
  privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name = 'get_public_live_queue'
ORDER BY grantee, privilege_type;

-- 3. Confirm direct queue_tokens table access remains DENIED for anon/PUBLIC
--    and SELECT is granted to service_role:
SELECT
  grantee,
  privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'queue_tokens'
ORDER BY grantee, privilege_type;

-- 4. Smoke-test anonymized output for Kashvi (confirm ZERO PII keys):
SELECT public.get_public_live_queue('kashvi'::text, NULL::uuid);
