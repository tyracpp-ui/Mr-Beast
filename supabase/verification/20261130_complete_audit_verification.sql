-- ============================================================================
-- SMARTQ 2.0 — COMPLETE AUDIT VERIFICATION SQL
-- Run separately AFTER applying 20261130_smartq_schema_sync_grants_and_security.sql
-- ============================================================================

-- 1. Verify synced columns exist on businesses and services
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'businesses' AND column_name IN (
      'priority_enabled', 'priority_ratio', 'consecutive_priority_served',
      'public_display_enabled', 'verification_notes'
    ))
    OR
    (table_name = 'services' AND column_name IN ('description', 'price', 'currency'))
  )
ORDER BY table_name, column_name;

-- 2. Verify indexes exist
SELECT tablename, indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname LIKE 'idx_%'
ORDER BY tablename, indexname;

-- 3. Verify SECURITY DEFINER RPCs have safe search_path and least-privilege grants
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'update_token_status',
    'get_public_live_queue',
    'book_queue_token',
    'call_next_token',
    'customer_switch_token_counter',
    'create_validated_order',
    'get_business_owner_dashboard',
    'get_business_customer_activity',
    'assign_counter_operator',
    'admin_review_business'
  )
ORDER BY p.proname;

-- 4. Verify NO public/anon EXECUTE grants exist on private/mutating RPCs
SELECT routine_name, grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name IN (
    'update_token_status',
    'book_queue_token',
    'call_next_token',
    'customer_switch_token_counter',
    'create_validated_order',
    'get_business_owner_dashboard',
    'get_business_customer_activity',
    'assign_counter_operator',
    'admin_review_business'
  )
  AND grantee IN ('PUBLIC', 'anon')
ORDER BY routine_name, grantee;

-- 5. Verify anon & PUBLIC have ZERO direct privileges on private operational tables
SELECT table_name, grantee, privilege_type
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND table_name IN ('queue_tokens', 'orders', 'profiles', 'admin_logs')
  AND grantee IN ('PUBLIC', 'anon')
ORDER BY table_name, grantee, privilege_type;

-- 6. Verify strict RLS policies on admin_logs
SELECT policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'admin_logs'
ORDER BY policyname;

-- 7. Verify service_role retains required table privileges on core tables
SELECT table_name, grantee, privilege_type
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND table_name IN ('businesses', 'services', 'counters', 'products', 'queue_tokens', 'orders', 'profiles', 'admin_logs')
  AND grantee = 'service_role'
ORDER BY table_name, privilege_type;

-- 8. Verify ZERO OpenStreetMap listings are marked bookable/verified/active
SELECT id, name, status::text AS status, booking_enabled, data_source, verification_status
FROM public.businesses
WHERE lower(COALESCE(data_source, '') || ' ' || COALESCE(verification_status, '')) ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|overpass'
  AND (
    COALESCE(booking_enabled, false) = true
    OR lower(COALESCE(status::text, '')) IN ('verified', 'active', 'bookable')
  );
