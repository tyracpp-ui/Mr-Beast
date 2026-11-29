-- ============================================================================
-- SmartQ 2.0 — Review-Ready SQL Migration for Phases 13, 14 & 15
--   Phase 13: Senior Citizen Priority Queue & Fair Server-Side Scheduling
--   Phase 14: Customer Booking & Order History Indexes
--   Phase 15: Public Live Now Serving Display (Privacy-Hardened RPC)
--
-- IMPORTANT:
--   Review this migration against your live Supabase schema before executing.
--   This file has NOT been executed automatically.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. PHASE 13 & 15: Business Configuration Columns on public.businesses
--    (public.queue_tokens.priority already exists; no new token column needed.)
-- ----------------------------------------------------------------------------
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS priority_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS priority_ratio integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS consecutive_priority_served integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS public_display_enabled boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'businesses_priority_ratio_range'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_priority_ratio_range
      CHECK (priority_ratio BETWEEN 1 AND 5);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'businesses_consecutive_priority_nonneg'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_consecutive_priority_nonneg
      CHECK (consecutive_priority_served >= 0);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. PHASE 13 & 14: Performance Indexes for Fair Scheduling & Customer History
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_queue_tokens_fair_scheduling
  ON public.queue_tokens (business_id, status, priority DESC, token_number ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_queue_tokens_customer_history
  ON public.queue_tokens (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_customer_history
  ON public.orders (customer_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. PHASE 13: Priority-Aware book_queue_token RPC
--    NOTE: Before creating the 5-argument signature with DEFAULT p_priority = 0,
--    drop any legacy 4-argument overload to prevent PostgREST RPC overload ambiguity.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.book_queue_token(uuid, uuid, uuid, text);

CREATE OR REPLACE FUNCTION public.book_queue_token(
  p_business_id uuid,
  p_service_id uuid DEFAULT NULL,
  p_counter_id uuid DEFAULT NULL,
  p_source text DEFAULT 'web',
  p_priority integer DEFAULT 0
)
RETURNS public.queue_tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_biz record;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_existing public.queue_tokens;
  v_next_number integer;
  v_effective_priority integer := 0;
  v_qr_secret text;
  v_inserted public.queue_tokens;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to book a queue token.';
  END IF;

  SELECT
    id,
    status,
    booking_enabled,
    queue_paused,
    priority_enabled
  INTO v_biz
  FROM public.businesses
  WHERE id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found.';
  END IF;

  IF lower(COALESCE(v_biz.status::text, '')) NOT IN ('verified', 'active', 'bookable') THEN
    RAISE EXCEPTION 'This business is not accepting bookings right now.';
  END IF;

  IF COALESCE(v_biz.booking_enabled, false) = false THEN
    RAISE EXCEPTION 'Digital token booking is disabled for this business.';
  END IF;

  IF COALESCE(v_biz.queue_paused, false) = true THEN
    RAISE EXCEPTION 'This business has paused its queue right now.';
  END IF;

  -- Prevent duplicate active tokens for the same customer at this business today
  SELECT *
  INTO v_existing
  FROM public.queue_tokens
  WHERE business_id = p_business_id
    AND customer_id = v_user_id
    AND status IN ('waiting', 'called', 'recalled', 'serving')
    AND (queue_date = v_today OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'You already have an active token (%) at this business today.', v_existing.display_token;
  END IF;

  -- Validate Senior Citizen Priority strictly server-side (allowed values: 0 or 1)
  IF COALESCE(v_biz.priority_enabled, true) = true AND COALESCE(p_priority, 0) = 1 THEN
    v_effective_priority := 1;
  ELSE
    v_effective_priority := 0;
  END IF;

  -- Atomic daily token sequence per business
  SELECT COALESCE(MAX(token_number), 0) + 1
  INTO v_next_number
  FROM public.queue_tokens
  WHERE business_id = p_business_id
    AND (queue_date = v_today OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today);

  v_qr_secret := upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8));

  INSERT INTO public.queue_tokens (
    business_id,
    service_id,
    counter_id,
    customer_id,
    token_number,
    display_token,
    status,
    priority,
    source,
    qr_secret,
    queue_date
  )
  VALUES (
    p_business_id,
    p_service_id,
    p_counter_id,
    v_user_id,
    v_next_number,
    CASE
      WHEN v_effective_priority = 1 THEN 'P' || lpad(v_next_number::text, 3, '0')
      ELSE 'T' || lpad(v_next_number::text, 3, '0')
    END,
    'waiting',
    v_effective_priority,
    COALESCE(NULLIF(trim(p_source), ''), 'web'),
    v_qr_secret,
    v_today
  )
  RETURNING * INTO v_inserted;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.book_queue_token(uuid, uuid, uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_queue_token(uuid, uuid, uuid, text, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. PHASE 13: Fair Atomic Server-Side call_next_token RPC
--    Enforces up to `priority_ratio` consecutive priority tokens per 1 normal
--    token whenever both queues have waiting tokens; never starves normal queue.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.call_next_token(
  p_business_id uuid,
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
  v_biz record;
  v_counter_ok boolean := false;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_priority_token public.queue_tokens;
  v_normal_token public.queue_tokens;
  v_chosen public.queue_tokens;
  v_has_priority boolean := false;
  v_has_normal boolean := false;
  v_pick_priority boolean := false;
  v_next_streak integer := 0;
  v_grace_minutes integer := 5;
  v_updated public.queue_tokens;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT role::text INTO v_caller_role
  FROM public.profiles
  WHERE id = v_caller_id;

  -- Lock business row to serialize fair scheduling decisions across counters
  SELECT
    id,
    owner_id,
    no_show_grace_minutes,
    priority_enabled,
    priority_ratio,
    consecutive_priority_served
  INTO v_biz
  FROM public.businesses
  WHERE id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found.';
  END IF;

  -- Verify authorization: admin, business owner, or active staff operator assigned to p_counter_id
  IF v_caller_role = 'admin' OR v_biz.owner_id = v_caller_id THEN
    v_counter_ok := true;
  ELSIF p_counter_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.counters c
      WHERE c.id = p_counter_id
        AND c.business_id = p_business_id
        AND c.operator_id = v_caller_id
        AND COALESCE(c.is_active, true) = true
    )
    INTO v_counter_ok;
  END IF;

  IF NOT v_counter_ok THEN
    RAISE EXCEPTION 'Unauthorized: you cannot call tokens for this business or counter.';
  END IF;

  -- Select oldest eligible waiting Senior Priority token (locked against concurrent calls)
  SELECT *
  INTO v_priority_token
  FROM public.queue_tokens qt
  WHERE qt.business_id = p_business_id
    AND qt.status = 'waiting'
    AND COALESCE(qt.priority, 0) > 0
    AND (qt.queue_date = v_today OR (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
    AND (p_counter_id IS NULL OR qt.counter_id IS NULL OR qt.counter_id = p_counter_id)
  ORDER BY qt.priority DESC, qt.token_number ASC, qt.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  v_has_priority := FOUND;

  -- Select oldest eligible waiting Normal token (locked against concurrent calls)
  SELECT *
  INTO v_normal_token
  FROM public.queue_tokens qt
  WHERE qt.business_id = p_business_id
    AND qt.status = 'waiting'
    AND COALESCE(qt.priority, 0) = 0
    AND (qt.queue_date = v_today OR (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
    AND (p_counter_id IS NULL OR qt.counter_id IS NULL OR qt.counter_id = p_counter_id)
  ORDER BY qt.token_number ASC, qt.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  v_has_normal := FOUND;

  IF NOT v_has_priority AND NOT v_has_normal THEN
    RAISE EXCEPTION 'No eligible waiting tokens in the queue.';
  END IF;

  IF COALESCE(v_biz.priority_enabled, true) = false THEN
    -- Priority disabled: serve strictly FIFO by token_number regardless of priority column
    IF v_has_priority AND v_has_normal THEN
      IF v_priority_token.token_number < v_normal_token.token_number THEN
        v_pick_priority := true;
      ELSE
        v_pick_priority := false;
      END IF;
    ELSE
      v_pick_priority := v_has_priority;
    END IF;
    v_next_streak := 0;
  ELSIF v_has_priority AND v_has_normal THEN
    -- Fair interleaving: serve up to priority_ratio consecutive priority tokens, then 1 normal
    IF COALESCE(v_biz.consecutive_priority_served, 0) >= GREATEST(1, LEAST(5, COALESCE(v_biz.priority_ratio, 2))) THEN
      v_pick_priority := false;
      v_next_streak := 0;
    ELSE
      v_pick_priority := true;
      v_next_streak := COALESCE(v_biz.consecutive_priority_served, 0) + 1;
    END IF;
  ELSIF v_has_priority THEN
    v_pick_priority := true;
    v_next_streak := LEAST(
      GREATEST(1, LEAST(5, COALESCE(v_biz.priority_ratio, 2))),
      COALESCE(v_biz.consecutive_priority_served, 0) + 1
    );
  ELSE
    v_pick_priority := false;
    v_next_streak := 0;
  END IF;

  IF v_pick_priority THEN
    v_chosen := v_priority_token;
  ELSE
    v_chosen := v_normal_token;
  END IF;

  v_grace_minutes := GREATEST(1, LEAST(120, COALESCE(v_biz.no_show_grace_minutes, 5)));

  UPDATE public.queue_tokens
  SET
    status = 'called',
    called_at = now(),
    counter_id = COALESCE(p_counter_id, counter_id),
    no_show_deadline = now() + make_interval(mins => v_grace_minutes)
  WHERE id = v_chosen.id
  RETURNING * INTO v_updated;

  UPDATE public.businesses
  SET consecutive_priority_served = v_next_streak
  WHERE id = p_business_id;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.call_next_token(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.call_next_token(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. PHASE 15: Privacy-Hardened Public Live Now Serving Display RPC
--    Returns strictly anonymized token numbers, counter status, and service
--    durations. NEVER returns customer_id, names, phones, emails, or qr_secret.
-- ----------------------------------------------------------------------------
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
BEGIN
  IF p_slug IS NULL AND p_business_id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT
    id,
    slug,
    name,
    category,
    locality,
    city,
    status,
    booking_enabled,
    queue_paused,
    priority_enabled,
    priority_ratio,
    consecutive_priority_served,
    public_display_enabled
  INTO v_biz
  FROM public.businesses
  WHERE lower(COALESCE(status::text, '')) IN ('verified', 'active', 'bookable')
    AND (
      (p_slug IS NOT NULL AND slug = trim(p_slug))
      OR (p_slug IS NULL AND id = p_business_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF COALESCE(v_biz.public_display_enabled, true) = false THEN
    RETURN jsonb_build_object(
      'status', 'disabled',
      'business', jsonb_build_object(
        'id', v_biz.id,
        'slug', v_biz.slug,
        'name', v_biz.name,
        'category', v_biz.category,
        'locality', v_biz.locality,
        'city', v_biz.city,
        'queue_paused', COALESCE(v_biz.queue_paused, false),
        'booking_enabled', COALESCE(v_biz.booking_enabled, false),
        'public_display_enabled', false,
        'priority_enabled', COALESCE(v_biz.priority_enabled, true),
        'priority_ratio', COALESCE(v_biz.priority_ratio, 2),
        'consecutive_priority_served', COALESCE(v_biz.consecutive_priority_served, 0)
      ),
      'counters', '[]'::jsonb,
      'services', '[]'::jsonb,
      'tokens', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'business_id', c.business_id,
        'name', c.name,
        'counter_number', c.counter_number,
        'status', c.status,
        'is_active', COALESCE(c.is_active, true)
      )
      ORDER BY c.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_counters
  FROM public.counters c
  WHERE c.business_id = v_biz.id;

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

  -- Strictly anonymized projection: ZERO customer_id, ZERO qr_secret, ZERO PII
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', qt.id,
        'business_id', qt.business_id,
        'service_id', qt.service_id,
        'counter_id', qt.counter_id,
        'token_number', qt.token_number,
        'display_token', qt.display_token,
        'status', qt.status,
        'priority', COALESCE(qt.priority, 0),
        'queue_date', qt.queue_date,
        'called_at', qt.called_at,
        'serving_started_at', qt.serving_started_at,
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
    AND qt.status IN ('waiting', 'called', 'recalled', 'serving', 'completed')
    AND (qt.queue_date = v_today OR (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today);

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
      'public_display_enabled', true,
      'priority_enabled', COALESCE(v_biz.priority_enabled, true),
      'priority_ratio', COALESCE(v_biz.priority_ratio, 2),
      'consecutive_priority_served', COALESCE(v_biz.consecutive_priority_served, 0)
    ),
    'counters', v_counters,
    'services', v_services,
    'tokens', v_tokens
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_live_queue(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_live_queue(text, uuid) TO anon, authenticated;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERIES (Run separately after applying migration)
-- ============================================================================
-- 1. Confirm new business columns & constraints:
--    SELECT column_name, data_type, column_default
--    FROM information_schema.columns
--    WHERE table_schema = 'public' AND table_name = 'businesses'
--      AND column_name IN ('priority_enabled', 'priority_ratio', 'consecutive_priority_served', 'public_display_enabled');
--
-- 2. Confirm RPC signatures & grants:
--    SELECT proname, pg_get_function_identity_arguments(oid) AS args, prosecdef
--    FROM pg_proc
--    WHERE pronamespace = 'public'::regnamespace
--      AND proname IN ('book_queue_token', 'call_next_token', 'get_public_live_queue');
--
-- 3. Confirm customer ownership RLS remains active on queue_tokens & orders:
--    SELECT tablename, policyname, cmd, qual
--    FROM pg_policies
--    WHERE schemaname = 'public' AND tablename IN ('queue_tokens', 'orders')
--    ORDER BY tablename, policyname;
