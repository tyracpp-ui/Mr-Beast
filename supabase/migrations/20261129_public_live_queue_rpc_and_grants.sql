-- ============================================================================
-- SMARTQ — ANONYMOUS PUBLIC LIVE QUEUE TV DISPLAY FIX
-- Migration: 20261129_public_live_queue_rpc_and_grants.sql
--
-- ROOT CAUSE ADDRESSED:
--   1. `public.get_public_live_queue` RPC is not installed in the live database
--      (`PGRST202`), and the older Phase 13-15 draft referenced non-existent
--      columns (`display_token`, `priority`, `serving_started_at`,
--      `counter_number`, `counters.status`, `businesses.public_display_enabled`).
--   2. On `public.queue_tokens`, both `anon` AND `service_role` currently
--      receive `42501 permission denied for table queue_tokens`.
--      (In PostgreSQL, `service_role` bypasses RLS, NOT missing table-level
--      `GRANT SELECT` privileges.)
--
-- SOLUTION (Non-destructive, schema-verified against live SmartQ tables):
--   1. Creates the narrowly scoped `SECURITY DEFINER` RPC
--      `public.get_public_live_queue(p_slug text, p_business_id uuid)` returning
--      ONLY anonymized public business display metadata, active counter names,
--      service durations, and today's anonymized token numbers/statuses.
--      NEVER selects or returns customer_id, customer_name, customer_phone,
--      qr_secret, cancel_reason, owner_id, or private contact fields.
--   2. Grants table-level `SELECT` on `businesses`, `counters`, `services`,
--      and `queue_tokens` to `service_role` ONLY (minimum required for the
--      sanitized live-queue fallback), while explicitly keeping `queue_tokens`
--      REVOKED from `anon` and `PUBLIC`.
-- ============================================================================

BEGIN;

-- 1. Narrowly scoped SECURITY DEFINER RPC for Anonymous Public Live Queue TV Display
CREATE OR REPLACE FUNCTION public.get_public_live_queue(
  p_slug text DEFAULT NULL,
  p_business_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_biz record;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_counters jsonb := '[]'::jsonb;
  v_services jsonb := '[]'::jsonb;
  v_tokens jsonb := '[]'::jsonb;
  v_clean_slug text := NULLIF(trim(COALESCE(p_slug, '')), '');
BEGIN
  IF v_clean_slug IS NULL AND p_business_id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  -- Strictly restrict to verified/published/bookable/active businesses
  -- (never exposes unverified OSM Map Listings, pending, or rejected businesses,
  --  and never selects owner_id, phone, email, or verification_notes).
  SELECT
    b.id,
    b.slug,
    b.name,
    b.category,
    b.locality,
    b.city,
    b.booking_enabled,
    b.queue_paused
  INTO v_biz
  FROM public.businesses b
  WHERE lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
    AND COALESCE(b.is_active, true) = true
    AND (
      (v_clean_slug IS NOT NULL AND lower(b.slug) = lower(v_clean_slug))
      OR (v_clean_slug IS NULL AND b.id = p_business_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  -- Public counter names & active status only (NEVER exposes operator_id)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'business_id', c.business_id,
        'name', c.name,
        'is_active', COALESCE(c.is_active, true)
      )
      ORDER BY c.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_counters
  FROM public.counters c
  WHERE c.business_id = v_biz.id;

  -- Active service duration estimates for ETA calculation (minimal fields only)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'estimated_duration_min', s.estimated_duration_min
      )
    ),
    '[]'::jsonb
  )
  INTO v_services
  FROM public.services s
  WHERE s.business_id = v_biz.id
    AND COALESCE(s.is_active, true) = true;

  -- Strictly anonymized projection of today's approved live-queue tokens:
  -- ZERO customer_id, ZERO customer_name, ZERO customer_phone, ZERO qr_secret, ZERO cancel_reason.
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', qt.id,
        'business_id', qt.business_id,
        'service_id', qt.service_id,
        'counter_id', qt.counter_id,
        'token_number', qt.token_number,
        'display_token', CASE
          WHEN qt.token_number IS NOT NULL AND qt.token_number > 0
            THEN '#' || qt.token_number::text
          ELSE '#—'
        END,
        'status', qt.status,
        'priority', CASE WHEN COALESCE(qt.is_priority, false) THEN 1 ELSE 0 END,
        'queue_date', qt.queue_date,
        'called_at', qt.called_at,
        'serving_started_at', qt.serving_at,
        'completed_at', qt.completed_at,
        'no_show_deadline', qt.no_show_deadline,
        'created_at', qt.created_at
      )
      ORDER BY qt.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_tokens
  FROM public.queue_tokens qt
  WHERE qt.business_id = v_biz.id
    AND qt.status IN (
      'waiting'::public.token_status,
      'called'::public.token_status,
      'recalled'::public.token_status,
      'serving'::public.token_status,
      'completed'::public.token_status
    )
    AND (
      qt.queue_date = v_today
      OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
    );

  RETURN jsonb_build_object(
    'status', 'ok',
    'business', jsonb_build_object(
      'id', v_biz.id,
      'slug', v_biz.slug,
      'name', v_biz.name,
      'category', v_biz.category,
      'locality', v_biz.locality,
      'city', v_biz.city,
      'queue_paused', COALESCE(v_biz.queue_paused, false),
      'booking_enabled', COALESCE(v_biz.booking_enabled, false),
      'public_display_enabled', true
    ),
    'counters', v_counters,
    'services', v_services,
    'tokens', v_tokens
  );
END;
$$;

-- Least-privilege function grants: anon & authenticated may invoke ONLY this anonymized RPC
REVOKE ALL ON FUNCTION public.get_public_live_queue(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_live_queue(text, uuid) TO anon, authenticated, service_role;

-- 2. Minimum required table-level SELECT grants for server-side live-queue fallback
--    while keeping direct table access to public.queue_tokens strictly DENIED for anon/PUBLIC.
REVOKE ALL ON TABLE public.queue_tokens FROM PUBLIC;
REVOKE ALL ON TABLE public.queue_tokens FROM anon;
GRANT SELECT ON TABLE public.businesses TO service_role;
GRANT SELECT ON TABLE public.counters TO service_role;
GRANT SELECT ON TABLE public.services TO service_role;
GRANT SELECT ON TABLE public.queue_tokens TO service_role;

COMMIT;
