-- ============================================================================
-- SMARTQ — CRITICAL DATABASE AUTHORIZATION FIX FOR public.update_token_status
-- Migration: 20261129_harden_update_token_status_authz.sql
--
-- IMPORTANT SAFETY NOTICE:
--   * This migration has NOT been executed automatically.
--   * Run the Phase 1 Read-Only Inspection queries at the top in Supabase SQL
--     Editor first to verify your current function body, grants, and RLS policies.
--   * Non-destructive: does NOT drop tables, delete records, or weaken RLS.
--   * Schema-verified against live SmartQ tables:
--       - public.queue_tokens (id, business_id, counter_id, customer_id, status [public.token_status],
--                              called_at, serving_at, completed_at, no_show_deadline, cancel_reason)
--       - public.businesses   (id, owner_id, no_show_grace_minutes)
--       - public.counters     (id, business_id, name, is_active, operator_id, created_at)
--       - public.profiles     (id, role)
-- ============================================================================

/* ============================================================================
   PHASE 1 — READ-ONLY PRE-APPLY INSPECTION (Run separately BEFORE applying)
   ============================================================================

-- 1. Inspect every existing overload, definition, SECURITY DEFINER flag, and search_path:
SELECT
  p.oid,
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_get_function_result(p.oid) AS return_type,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  pg_get_functiondef(p.oid) AS full_definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'update_token_status';

-- 2. Inspect existing EXECUTE grants on public.update_token_status:
SELECT
  routine_schema,
  routine_name,
  specific_name,
  grantee,
  privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name = 'update_token_status'
ORDER BY specific_name, grantee;

-- 3. Inspect active RLS policies on queue_tokens, businesses, counters, and profiles:
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('queue_tokens', 'businesses', 'counters', 'profiles')
ORDER BY tablename, cmd, policyname;

-- 4. Inspect enum values of public.token_status:
SELECT enumlabel
FROM pg_enum
WHERE enumtypid = 'public.token_status'::regtype
ORDER BY enumsortorder;

   ============================================================================ */

BEGIN;

-- Guard against any stray text-typed overload that could bypass enum overload authorization
DROP FUNCTION IF EXISTS public.update_token_status(uuid, text, text, uuid);
DROP FUNCTION IF EXISTS public.update_token_status(uuid, text);

-- Replace the live public.update_token_status RPC with strict server-side
-- identity, role, ownership, counter-assignment, and transition enforcement.
CREATE OR REPLACE FUNCTION public.update_token_status(
  p_token_id uuid,
  p_new_status public.token_status,
  p_reason text DEFAULT NULL,
  p_counter_id uuid DEFAULT NULL
)
RETURNS public.queue_tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_token public.queue_tokens%ROWTYPE;
  v_biz record;
  v_is_admin boolean := false;
  v_is_owner boolean := false;
  v_is_assigned_staff boolean := false;
  v_is_token_customer boolean := false;
  v_counter_valid boolean := false;
  v_effective_counter_id uuid := NULL;
  v_grace_minutes integer := 5;
  v_clean_reason text := NULL;
  v_updated public.queue_tokens%ROWTYPE;
BEGIN
  -- 1. Require authenticated caller from Supabase JWT context (never trust client params)
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update token status.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Validate required parameters
  IF p_token_id IS NULL OR p_new_status IS NULL THEN
    RAISE EXCEPTION 'Token ID and target status are required.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Resolve caller role strictly from trusted public.profiles table
  SELECT lower(trim(COALESCE(p.role::text, '')))
  INTO v_caller_role
  FROM public.profiles p
  WHERE p.id = v_caller_id;

  v_caller_role := COALESCE(v_caller_role, '');
  v_is_admin := (v_caller_role = 'admin');

  -- 4. Lock target token row to prevent concurrent transition races
  SELECT *
  INTO v_token
  FROM public.queue_tokens qt
  WHERE qt.id = p_token_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Token not found.'
      USING ERRCODE = 'P0001';
  END IF;

  -- 5. Resolve owning business strictly from the locked token's business_id
  SELECT b.id, b.owner_id, b.no_show_grace_minutes
  INTO v_biz
  FROM public.businesses b
  WHERE b.id = v_token.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Associated business not found.'
      USING ERRCODE = 'P0001';
  END IF;

  -- 6. Determine verified relationship between caller and token/business
  v_is_owner := (v_biz.owner_id IS NOT NULL AND v_biz.owner_id = v_caller_id);
  v_is_token_customer := (v_token.customer_id IS NOT NULL AND v_token.customer_id = v_caller_id);

  -- Staff authorization: caller must have verified 'staff' role in public.profiles
  -- AND be assigned as operator_id on an active counter of THIS token's business.
  IF NOT v_is_admin AND NOT v_is_owner AND v_caller_role = 'staff' THEN
    IF p_counter_id IS NOT NULL THEN
      -- Explicit counter must belong to this business, be active, and be assigned to caller.
      -- If the token is already bound to a different counter, reject cross-counter takeover.
      IF v_token.counter_id IS NOT NULL AND v_token.counter_id <> p_counter_id THEN
        RAISE EXCEPTION 'Unauthorized: token is already assigned to a different counter.'
          USING ERRCODE = '42501';
      END IF;

      SELECT EXISTS (
        SELECT 1
        FROM public.counters c
        WHERE c.id = p_counter_id
          AND c.business_id = v_token.business_id
          AND c.operator_id = v_caller_id
          AND COALESCE(c.is_active, true) = true
      )
      INTO v_is_assigned_staff;

      IF v_is_assigned_staff THEN
        v_effective_counter_id := p_counter_id;
      END IF;
    ELSIF v_token.counter_id IS NOT NULL THEN
      -- Token already bound to a counter: caller must be the active operator of that exact counter.
      SELECT EXISTS (
        SELECT 1
        FROM public.counters c
        WHERE c.id = v_token.counter_id
          AND c.business_id = v_token.business_id
          AND c.operator_id = v_caller_id
          AND COALESCE(c.is_active, true) = true
      )
      INTO v_is_assigned_staff;

      IF v_is_assigned_staff THEN
        v_effective_counter_id := v_token.counter_id;
      END IF;
    ELSE
      -- Token not yet bound to a counter and p_counter_id omitted:
      -- resolve caller's own active counter at this business.
      SELECT c.id
      INTO v_effective_counter_id
      FROM public.counters c
      WHERE c.business_id = v_token.business_id
        AND c.operator_id = v_caller_id
        AND COALESCE(c.is_active, true) = true
      ORDER BY c.created_at ASC
      LIMIT 1;

      v_is_assigned_staff := (v_effective_counter_id IS NOT NULL);
    END IF;
  END IF;

  -- For admins/owners, validate p_counter_id belongs to this business if supplied
  IF (v_is_admin OR v_is_owner) THEN
    IF p_counter_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.counters c
        WHERE c.id = p_counter_id
          AND c.business_id = v_token.business_id
      )
      INTO v_counter_valid;

      IF NOT v_counter_valid THEN
        RAISE EXCEPTION 'Invalid counter: counter does not belong to this business.'
          USING ERRCODE = '22023';
      END IF;

      v_effective_counter_id := p_counter_id;
    ELSE
      v_effective_counter_id := v_token.counter_id;
    END IF;
  END IF;

  -- 7. Enforce per-role action permissions
  IF v_is_admin OR v_is_owner THEN
    -- Verified admin or verified owner of v_token.business_id:
    -- permitted statuses are enforced by the transition matrix below.
    NULL;
  ELSIF v_is_assigned_staff THEN
    -- Assigned staff may only perform active queue operations (never arbitrary cancel)
    IF p_new_status NOT IN (
      'called'::public.token_status,
      'recalled'::public.token_status,
      'serving'::public.token_status,
      'completed'::public.token_status,
      'no_show'::public.token_status
    ) THEN
      RAISE EXCEPTION 'Unauthorized: assigned staff cannot set token status to %.', p_new_status
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_is_token_customer THEN
    -- Customers may ONLY cancel their own eligible waiting/called/recalled token.
    -- They cannot set called, recalled, serving, completed, or no_show, nor change counter_id.
    IF p_new_status <> 'cancelled'::public.token_status THEN
      RAISE EXCEPTION 'Unauthorized: customers may only cancel their own eligible token.'
        USING ERRCODE = '42501';
    END IF;

    IF v_token.status NOT IN (
      'waiting'::public.token_status,
      'called'::public.token_status,
      'recalled'::public.token_status
    ) THEN
      RAISE EXCEPTION 'Token cannot be cancelled once it is %.', v_token.status
        USING ERRCODE = 'P0001';
    END IF;

    v_effective_counter_id := v_token.counter_id;
  ELSE
    -- Any other caller (other customer, unrelated business owner, unassigned staff, etc.)
    RAISE EXCEPTION 'Unauthorized: you do not have permission to modify this token.'
      USING ERRCODE = '42501';
  END IF;

  -- 8. Enforce strict status transition state machine for ALL roles
  IF v_token.status IN (
    'completed'::public.token_status,
    'cancelled'::public.token_status,
    'no_show'::public.token_status
  ) THEN
    RAISE EXCEPTION 'Cannot change status of a finalized token (%).', v_token.status
      USING ERRCODE = 'P0001';
  END IF;

  IF p_new_status = 'waiting'::public.token_status THEN
    RAISE EXCEPTION 'Cannot transition a token back to waiting.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_token.status = 'waiting'::public.token_status
     AND p_new_status NOT IN (
       'called'::public.token_status,
       'serving'::public.token_status,
       'cancelled'::public.token_status
     ) THEN
    RAISE EXCEPTION 'Invalid token status transition from waiting to %.', p_new_status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_token.status IN ('called'::public.token_status, 'recalled'::public.token_status)
     AND p_new_status NOT IN (
       'recalled'::public.token_status,
       'serving'::public.token_status,
       'no_show'::public.token_status,
       'cancelled'::public.token_status
     ) THEN
    RAISE EXCEPTION 'Invalid token status transition from % to %.', v_token.status, p_new_status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_token.status = 'serving'::public.token_status
     AND p_new_status NOT IN (
       'completed'::public.token_status,
       'cancelled'::public.token_status
     ) THEN
    RAISE EXCEPTION 'Invalid token status transition from serving to %.', p_new_status
      USING ERRCODE = 'P0001';
  END IF;

  -- 9. Sanitize optional reason and compute grace period
  v_clean_reason := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
  v_grace_minutes := GREATEST(1, LEAST(120, COALESCE(v_biz.no_show_grace_minutes, 5)));

  -- 10. Perform atomic, schema-accurate update on public.queue_tokens
  UPDATE public.queue_tokens
  SET
    status = p_new_status,
    counter_id = COALESCE(v_effective_counter_id, counter_id),
    called_at = CASE
      WHEN p_new_status IN ('called'::public.token_status, 'recalled'::public.token_status)
        THEN now()
      ELSE called_at
    END,
    serving_at = CASE
      WHEN p_new_status = 'serving'::public.token_status
        THEN COALESCE(serving_at, now())
      ELSE serving_at
    END,
    completed_at = CASE
      WHEN p_new_status IN (
        'completed'::public.token_status,
        'cancelled'::public.token_status,
        'no_show'::public.token_status
      )
        THEN now()
      ELSE completed_at
    END,
    no_show_deadline = CASE
      WHEN p_new_status IN ('called'::public.token_status, 'recalled'::public.token_status)
        THEN now() + make_interval(mins => v_grace_minutes)
      WHEN p_new_status IN (
        'serving'::public.token_status,
        'completed'::public.token_status,
        'cancelled'::public.token_status,
        'no_show'::public.token_status
      )
        THEN NULL
      ELSE no_show_deadline
    END,
    cancel_reason = CASE
      WHEN p_new_status IN ('cancelled'::public.token_status, 'no_show'::public.token_status)
        THEN COALESCE(v_clean_reason, cancel_reason)
      ELSE cancel_reason
    END
  WHERE id = v_token.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- Enforce least-privilege EXECUTE grants (never PUBLIC or anon)
REVOKE ALL ON FUNCTION public.update_token_status(uuid, public.token_status, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_token_status(uuid, public.token_status, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_token_status(uuid, public.token_status, text, uuid) TO authenticated;

COMMIT;

/* ============================================================================
   POST-APPLY VERIFICATION QUERIES (Run separately AFTER executing migration)
   ============================================================================

-- 1. Confirm single hardened overload, SECURITY DEFINER, and safe search_path:
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'update_token_status';

-- 2. Confirm EXECUTE is granted ONLY to authenticated (plus postgres/service_role) — NOT public/anon:
SELECT grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name = 'update_token_status'
ORDER BY grantee;

   ============================================================================ */
