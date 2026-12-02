-- ============================================================================
-- SMARTQ 2.0 — PHASE 3 & 4 MASTER SCHEMA SYNC, GRANTS & SECURITY HARDENING
-- Migration: 20261130_smartq_schema_sync_grants_and_security.sql
--
-- IMPORTANT SAFETY NOTICE:
--   * Idempotent and non-destructive: uses ADD COLUMN IF NOT EXISTS,
--     CREATE INDEX IF NOT EXISTS, CREATE OR REPLACE FUNCTION, and policy checks.
--   * Does NOT drop tables, truncate data, or fabricate production transactions.
--   * Schema-verified against live SmartQ tables:
--       - public.businesses (id, owner_id, name, slug, category, status, booking_enabled,
--                            queue_paused, no_show_grace_minutes, data_source, is_active, ...)
--       - public.services   (id, business_id, name, estimated_duration_min, price, is_active)
--       - public.counters   (id, business_id, name, is_active, operator_id, created_at)
--       - public.products   (id, business_id, name, price, in_stock, created_at)
--       - public.queue_tokens (id, business_id, service_id, counter_id, customer_id,
--                              token_number, status, is_priority, source, qr_secret,
--                              no_show_deadline, cancel_reason, queue_date,
--                              called_at, serving_at, completed_at, created_at)
--       - public.orders     (id, business_id, customer_id, items, total_amount,
--                            order_status, payment_method, payment_status, created_at)
--       - public.profiles   (id, email, full_name, role, created_at)
--       - public.admin_logs (id, actor_id, action, target_type, target_id, details, created_at)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Idempotent Schema Sync (Non-destructive column additions)
-- ----------------------------------------------------------------------------
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS priority_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS priority_ratio integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS consecutive_priority_served integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS public_display_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS verification_notes text;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'INR';

-- ----------------------------------------------------------------------------
-- 2. Performance & Query Integrity Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_queue_tokens_biz_date_status
  ON public.queue_tokens (business_id, queue_date, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_queue_tokens_biz_cust_created
  ON public.queue_tokens (business_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_queue_tokens_cust_created
  ON public.queue_tokens (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_biz_created
  ON public.orders (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_cust_created
  ON public.orders (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_counters_operator_active
  ON public.counters (operator_id, is_active);

-- ----------------------------------------------------------------------------
-- 3. Least-Privilege Table Grants (Fix authenticated access while keeping
--    anon & PUBLIC strictly denied on private operational tables)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.queue_tokens FROM PUBLIC;
REVOKE ALL ON TABLE public.queue_tokens FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.queue_tokens TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.queue_tokens TO service_role;

REVOKE ALL ON TABLE public.orders FROM PUBLIC;
REVOKE ALL ON TABLE public.orders FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.orders TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.orders TO service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC;
REVOKE ALL ON TABLE public.profiles FROM anon;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO service_role;

REVOKE ALL ON TABLE public.admin_logs FROM PUBLIC;
REVOKE ALL ON TABLE public.admin_logs FROM anon;
GRANT SELECT, INSERT ON TABLE public.admin_logs TO authenticated;
GRANT SELECT, INSERT ON TABLE public.admin_logs TO service_role;

-- Ensure server-side service_role maintains required operational grants on core
-- business/catalogue tables (RLS remains enabled; anon/PUBLIC are unchanged).
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.businesses TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.services TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.counters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Ensure Strict Admin-Only RLS on public.admin_logs
-- ----------------------------------------------------------------------------
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_logs' AND policyname = 'admin_logs_admin_select'
  ) THEN
    CREATE POLICY admin_logs_admin_select
      ON public.admin_logs
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_logs' AND policyname = 'admin_logs_admin_insert'
  ) THEN
    CREATE POLICY admin_logs_admin_insert
      ON public.admin_logs
      FOR INSERT
      TO authenticated
      WITH CHECK (
        actor_id = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin'
        )
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Hardened RPC: public.book_queue_token
--    Enforces verified/bookable business check (never unverified OSM),
--    ownership of service/counter IDs, IST queue_date, duplicate prevention,
--    and safe server-generated qr_secret.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.book_queue_token(uuid, uuid, uuid, text, boolean);
DROP FUNCTION IF EXISTS public.book_queue_token(uuid, uuid, uuid, text, integer);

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
  v_caller_id uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_biz record;
  v_existing public.queue_tokens%ROWTYPE;
  v_next_num integer;
  v_priority boolean := false;
  v_clean_source text;
  v_secret text;
  v_inserted public.queue_tokens%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to book a queue token.'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL THEN
    RAISE EXCEPTION 'Business ID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    b.id,
    b.status,
    b.booking_enabled,
    b.queue_paused,
    b.is_active,
    b.data_source,
    b.verification_status,
    COALESCE(b.priority_enabled, true) AS priority_enabled
  INTO v_biz
  FROM public.businesses b
  WHERE b.id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business listing not found.' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(v_biz.is_active, true) = false
     OR lower(COALESCE(v_biz.status::text, '')) NOT IN ('verified', 'active', 'bookable')
     OR COALESCE(v_biz.booking_enabled, false) = false THEN
    RAISE EXCEPTION 'This listing is not verified for SmartQ token booking.'
      USING ERRCODE = '42501';
  END IF;

  IF lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, '')) ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|overpass' THEN
    RAISE EXCEPTION 'Unverified OpenStreetMap listings do not support SmartQ token booking.'
      USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_biz.queue_paused, false) = true THEN
    RAISE EXCEPTION 'Queue is currently paused by the business.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_service_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.services s
    WHERE s.id = p_service_id
      AND s.business_id = p_business_id
      AND COALESCE(s.is_active, true) = true
  ) THEN
    RAISE EXCEPTION 'Selected service is unavailable for this business.'
      USING ERRCODE = '22023';
  END IF;

  IF p_counter_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.counters c
    WHERE c.id = p_counter_id
      AND c.business_id = p_business_id
      AND COALESCE(c.is_active, true) = true
  ) THEN
    RAISE EXCEPTION 'Selected counter is unavailable for this business.'
      USING ERRCODE = '22023';
  END IF;

  -- Prevent duplicate active tokens for the same customer at the same business on the same IST day
  SELECT *
  INTO v_existing
  FROM public.queue_tokens qt
  WHERE qt.business_id = p_business_id
    AND qt.customer_id = v_caller_id
    AND (qt.queue_date = v_today OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today))
    AND qt.status IN ('waiting'::public.token_status, 'called'::public.token_status, 'recalled'::public.token_status, 'serving'::public.token_status)
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'You already have an active token (#%) at this business today.', v_existing.token_number
      USING ERRCODE = '23505';
  END IF;

  SELECT COALESCE(MAX(qt.token_number), 0) + 1
  INTO v_next_num
  FROM public.queue_tokens qt
  WHERE qt.business_id = p_business_id
    AND (qt.queue_date = v_today OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today));

  v_priority := (COALESCE(p_priority, 0) > 0) AND v_biz.priority_enabled;
  v_clean_source := COALESCE(NULLIF(left(trim(COALESCE(p_source, '')), 40), ''), 'web');
  v_secret := upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text || v_caller_id::text), 1, 12));

  INSERT INTO public.queue_tokens (
    business_id,
    service_id,
    counter_id,
    customer_id,
    token_number,
    status,
    is_priority,
    source,
    qr_secret,
    queue_date
  ) VALUES (
    p_business_id,
    p_service_id,
    p_counter_id,
    v_caller_id,
    v_next_num,
    'waiting'::public.token_status,
    v_priority,
    v_clean_source,
    v_secret,
    v_today
  )
  RETURNING * INTO v_inserted;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.book_queue_token(uuid, uuid, uuid, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.book_queue_token(uuid, uuid, uuid, text, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.book_queue_token(uuid, uuid, uuid, text, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Hardened RPC: public.call_next_token
--    Fair priority scheduling + strict owner/admin/assigned-staff authz.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.call_next_token(uuid, uuid);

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
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_biz record;
  v_is_admin boolean := false;
  v_is_owner boolean := false;
  v_is_staff boolean := false;
  v_effective_counter_id uuid := p_counter_id;
  v_grace integer := 5;
  v_ratio integer := 2;
  v_consecutive integer := 0;
  v_priority_waiting integer := 0;
  v_normal_waiting integer := 0;
  v_pick_priority boolean := false;
  v_next public.queue_tokens%ROWTYPE;
  v_updated public.queue_tokens%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to call next token.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(trim(COALESCE(p.role::text, ''))) INTO v_caller_role
  FROM public.profiles p WHERE p.id = v_caller_id;

  v_is_admin := (COALESCE(v_caller_role, '') = 'admin');

  SELECT
    b.id,
    b.owner_id,
    b.no_show_grace_minutes,
    COALESCE(b.priority_enabled, true) AS priority_enabled,
    GREATEST(1, LEAST(5, COALESCE(b.priority_ratio, 2))) AS priority_ratio,
    GREATEST(0, COALESCE(b.consecutive_priority_served, 0)) AS consecutive_priority_served
  INTO v_biz
  FROM public.businesses b
  WHERE b.id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found.' USING ERRCODE = 'P0001';
  END IF;

  v_is_owner := (v_biz.owner_id IS NOT NULL AND v_biz.owner_id = v_caller_id);

  IF NOT v_is_admin AND NOT v_is_owner THEN
    IF COALESCE(v_caller_role, '') = 'staff' THEN
      IF p_counter_id IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM public.counters c
          WHERE c.id = p_counter_id
            AND c.business_id = p_business_id
            AND c.operator_id = v_caller_id
            AND COALESCE(c.is_active, true) = true
        ) INTO v_is_staff;
      ELSE
        SELECT c.id INTO v_effective_counter_id
        FROM public.counters c
        WHERE c.business_id = p_business_id
          AND c.operator_id = v_caller_id
          AND COALESCE(c.is_active, true) = true
        ORDER BY c.created_at ASC
        LIMIT 1;
        v_is_staff := (v_effective_counter_id IS NOT NULL);
      END IF;
    END IF;

    IF NOT v_is_staff THEN
      RAISE EXCEPTION 'Unauthorized: only the business owner, assigned counter staff, or admin may call tokens.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF p_counter_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.counters c
      WHERE c.id = p_counter_id AND c.business_id = p_business_id
    ) THEN
      RAISE EXCEPTION 'Invalid counter for this business.' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Count waiting tokens eligible for this business/counter
  SELECT
    COUNT(*) FILTER (WHERE COALESCE(qt.is_priority, false) = true),
    COUNT(*) FILTER (WHERE COALESCE(qt.is_priority, false) = false)
  INTO v_priority_waiting, v_normal_waiting
  FROM public.queue_tokens qt
  WHERE qt.business_id = p_business_id
    AND qt.status = 'waiting'::public.token_status
    AND (
      qt.queue_date = v_today
      OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
    )
    AND (
      v_effective_counter_id IS NULL
      OR qt.counter_id IS NULL
      OR qt.counter_id = v_effective_counter_id
    );

  IF v_priority_waiting = 0 AND v_normal_waiting = 0 THEN
    RAISE EXCEPTION 'No waiting tokens available to call.' USING ERRCODE = 'P0001';
  END IF;

  v_ratio := v_biz.priority_ratio;
  v_consecutive := v_biz.consecutive_priority_served;

  IF NOT v_biz.priority_enabled THEN
    v_pick_priority := false;
  ELSIF v_priority_waiting > 0 AND v_normal_waiting = 0 THEN
    v_pick_priority := true;
  ELSIF v_priority_waiting = 0 AND v_normal_waiting > 0 THEN
    v_pick_priority := false;
  ELSIF v_consecutive >= v_ratio THEN
    v_pick_priority := false;
  ELSE
    v_pick_priority := true;
  END IF;

  IF v_biz.priority_enabled THEN
    SELECT * INTO v_next
    FROM public.queue_tokens qt
    WHERE qt.business_id = p_business_id
      AND qt.status = 'waiting'::public.token_status
      AND COALESCE(qt.is_priority, false) = v_pick_priority
      AND (
        qt.queue_date = v_today
        OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
      )
      AND (
        v_effective_counter_id IS NULL
        OR qt.counter_id IS NULL
        OR qt.counter_id = v_effective_counter_id
      )
    ORDER BY qt.token_number ASC, qt.created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;
  ELSE
    SELECT * INTO v_next
    FROM public.queue_tokens qt
    WHERE qt.business_id = p_business_id
      AND qt.status = 'waiting'::public.token_status
      AND (
        qt.queue_date = v_today
        OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
      )
      AND (
        v_effective_counter_id IS NULL
        OR qt.counter_id IS NULL
        OR qt.counter_id = v_effective_counter_id
      )
    ORDER BY qt.token_number ASC, qt.created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No waiting tokens available to call.' USING ERRCODE = 'P0001';
  END IF;

  v_grace := GREATEST(1, LEAST(120, COALESCE(v_biz.no_show_grace_minutes, 5)));

  UPDATE public.queue_tokens
  SET
    status = 'called'::public.token_status,
    counter_id = COALESCE(v_effective_counter_id, counter_id),
    called_at = now(),
    no_show_deadline = now() + make_interval(mins => v_grace)
  WHERE id = v_next.id
  RETURNING * INTO v_updated;

  UPDATE public.businesses
  SET consecutive_priority_served = CASE
    WHEN COALESCE(v_next.is_priority, false) THEN v_consecutive + 1
    ELSE 0
  END
  WHERE id = p_business_id;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.call_next_token(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.call_next_token(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.call_next_token(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Hardened RPC: public.customer_switch_token_counter
--    Allows a customer to switch counter preference ONLY on their own waiting
--    token to NULL (Any Counter) or an active counter of the same business.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.customer_switch_token_counter(uuid, uuid);

CREATE OR REPLACE FUNCTION public.customer_switch_token_counter(
  p_token_id uuid,
  p_counter_id uuid DEFAULT NULL
)
RETURNS public.queue_tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_token public.queue_tokens%ROWTYPE;
  v_updated public.queue_tokens%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_token
  FROM public.queue_tokens qt
  WHERE qt.id = p_token_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Token not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_token.customer_id IS NULL OR v_token.customer_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: you may only update your own token counter.'
      USING ERRCODE = '42501';
  END IF;

  IF v_token.status <> 'waiting'::public.token_status THEN
    RAISE EXCEPTION 'Counter preference can only be changed while waiting.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_counter_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.counters c
    WHERE c.id = p_counter_id
      AND c.business_id = v_token.business_id
      AND COALESCE(c.is_active, true) = true
  ) THEN
    RAISE EXCEPTION 'Selected counter is not active at this business.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.queue_tokens
  SET counter_id = p_counter_id
  WHERE id = v_token.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.customer_switch_token_counter(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customer_switch_token_counter(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.customer_switch_token_counter(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Hardened RPC: public.create_validated_order
--    Computes authoritative product prices & total_amount strictly in Postgres
--    and blocks unverified / OSM businesses.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_validated_order(uuid, jsonb, text);

CREATE OR REPLACE FUNCTION public.create_validated_order(
  p_business_id uuid,
  p_items jsonb,
  p_payment_method text DEFAULT 'pay_later'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_biz record;
  v_entry jsonb;
  v_prod record;
  v_qty integer;
  v_line_total numeric(12, 2);
  v_items jsonb := '[]'::jsonb;
  v_total numeric(12, 2) := 0;
  v_method text := COALESCE(NULLIF(trim(p_payment_method), ''), 'pay_later');
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to place an order.' USING ERRCODE = '42501';
  END IF;

  IF v_method NOT IN ('pay_later', 'pay_now_sandbox') THEN
    RAISE EXCEPTION 'Invalid payment method.' USING ERRCODE = '22023';
  END IF;

  SELECT id, status, booking_enabled, is_active, data_source, verification_status
  INTO v_biz
  FROM public.businesses
  WHERE id = p_business_id;

  IF NOT FOUND
     OR COALESCE(v_biz.is_active, true) = false
     OR lower(COALESCE(v_biz.status::text, '')) NOT IN ('verified', 'active', 'bookable')
     OR COALESCE(v_biz.booking_enabled, false) = false THEN
    RAISE EXCEPTION 'This business does not accept SmartQ pickup orders.'
      USING ERRCODE = '42501';
  END IF;

  IF lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, '')) ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|overpass' THEN
    RAISE EXCEPTION 'Unverified OpenStreetMap listings do not accept orders.'
      USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item.' USING ERRCODE = '22023';
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_entry->>'quantity')::integer, 0);
    IF v_qty < 1 OR v_qty > 99 THEN
      RAISE EXCEPTION 'Item quantity must be between 1 and 99.' USING ERRCODE = '22023';
    END IF;

    SELECT id, name, price, in_stock
    INTO v_prod
    FROM public.products
    WHERE id = (v_entry->>'product_id')::uuid
      AND business_id = p_business_id
      AND COALESCE(in_stock, true) = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more products are unavailable or out of stock.'
        USING ERRCODE = 'P0001';
    END IF;

    v_line_total := round(GREATEST(0, COALESCE(v_prod.price, 0)) * v_qty, 2);
    v_total := round(v_total + v_line_total, 2);
    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_prod.id,
        'name', v_prod.name,
        'price', round(GREATEST(0, COALESCE(v_prod.price, 0)), 2),
        'quantity', v_qty,
        'line_total', v_line_total
      )
    );
  END LOOP;

  INSERT INTO public.orders (
    business_id,
    customer_id,
    items,
    total_amount,
    order_status,
    payment_method,
    payment_status
  ) VALUES (
    p_business_id,
    v_caller_id,
    v_items,
    v_total,
    'pending',
    v_method,
    'pending'
  )
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.create_validated_order(uuid, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_validated_order(uuid, jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_validated_order(uuid, jsonb, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Owner Dashboard & Customer Directory RPCs
--    Strictly restricted to verified business owner or admin.
--    Resolves customer full_name & masked contact without exposing PII across businesses.
--    Revenue sums ONLY orders with payment_status = 'paid' AND order_status <> 'cancelled'.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_business_owner_dashboard(
  p_business_id uuid,
  p_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_biz record;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_days integer := GREATEST(1, LEAST(365, COALESCE(p_days, 30)));
  v_since timestamptz := now() - make_interval(days => GREATEST(1, LEAST(365, COALESCE(p_days, 30))));
  v_metrics jsonb;
  v_recent_tokens jsonb;
  v_recent_orders jsonb;
  v_service_breakdown jsonb;
  v_counter_breakdown jsonb;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(trim(COALESCE(p.role::text, ''))) INTO v_caller_role
  FROM public.profiles p WHERE p.id = v_caller_id;

  SELECT * INTO v_biz FROM public.businesses b WHERE b.id = p_business_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found.' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(v_caller_role, '') <> 'admin' AND (v_biz.owner_id IS NULL OR v_biz.owner_id <> v_caller_id) THEN
    RAISE EXCEPTION 'Unauthorized: you do not own this business.' USING ERRCODE = '42501';
  END IF;

  WITH scoped_tokens AS (
    SELECT qt.*
    FROM public.queue_tokens qt
    WHERE qt.business_id = p_business_id
      AND qt.created_at >= v_since
  ),
  scoped_orders AS (
    SELECT o.*
    FROM public.orders o
    WHERE o.business_id = p_business_id
      AND o.created_at >= v_since
  ),
  distinct_cust AS (
    SELECT customer_id FROM scoped_tokens WHERE customer_id IS NOT NULL
    UNION
    SELECT customer_id FROM scoped_orders WHERE customer_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'windowDays', v_days,
    'totalCustomers', (SELECT COUNT(*) FROM distinct_cust),
    'todayBookings', (
      SELECT COUNT(*) FROM public.queue_tokens qt
      WHERE qt.business_id = p_business_id
        AND (qt.queue_date = v_today OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today))
    ),
    'activeQueueTokens', (
      SELECT COUNT(*) FROM public.queue_tokens qt
      WHERE qt.business_id = p_business_id
        AND qt.status IN ('waiting'::public.token_status, 'called'::public.token_status, 'recalled'::public.token_status, 'serving'::public.token_status)
        AND (qt.queue_date = v_today OR (qt.queue_date IS NULL AND (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today))
    ),
    'completedVisits', (SELECT COUNT(*) FROM scoped_tokens WHERE status = 'completed'::public.token_status),
    'cancelledBookings', (SELECT COUNT(*) FROM scoped_tokens WHERE status = 'cancelled'::public.token_status),
    'noShows', (SELECT COUNT(*) FROM scoped_tokens WHERE status = 'no_show'::public.token_status),
    'totalOrders', (SELECT COUNT(*) FROM scoped_orders),
    'paidOrderCount', (SELECT COUNT(*) FROM scoped_orders WHERE payment_status = 'paid' AND order_status <> 'cancelled'),
    'paidRevenue', COALESCE((SELECT SUM(total_amount) FROM scoped_orders WHERE payment_status = 'paid' AND order_status <> 'cancelled'), 0)
  )
  INTO v_metrics;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', qt.id,
        'business_id', qt.business_id,
        'service_id', qt.service_id,
        'counter_id', qt.counter_id,
        'customer_id', qt.customer_id,
        'customer_name', COALESCE(NULLIF(trim(p.full_name), ''), CASE WHEN qt.customer_id IS NOT NULL THEN 'SmartQ Customer' ELSE 'Walk-In Guest' END),
        'customer_email_masked', CASE
          WHEN p.email IS NOT NULL AND position('@' IN p.email) > 1
            THEN left(split_part(p.email, '@', 1), LEAST(2, length(split_part(p.email, '@', 1)))) || '***@' || split_part(p.email, '@', 2)
          ELSE NULL
        END,
        'token_number', qt.token_number,
        'display_token', '#' || qt.token_number::text,
        'status', qt.status,
        'priority', CASE WHEN COALESCE(qt.is_priority, false) THEN 1 ELSE 0 END,
        'is_priority', COALESCE(qt.is_priority, false),
        'source', qt.source,
        'no_show_deadline', qt.no_show_deadline,
        'service_name', s.name,
        'service_duration_minutes', s.estimated_duration_min,
        'counter_name', c.name,
        'queue_date', qt.queue_date,
        'called_at', qt.called_at,
        'serving_started_at', qt.serving_at,
        'completed_at', qt.completed_at,
        'status_reason', qt.cancel_reason,
        'created_at', qt.created_at
      )
      ORDER BY qt.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_tokens
  FROM (
    SELECT * FROM public.queue_tokens
    WHERE business_id = p_business_id
    ORDER BY created_at DESC
    LIMIT 50
  ) qt
  LEFT JOIN public.profiles p ON p.id = qt.customer_id
  LEFT JOIN public.services s ON s.id = qt.service_id
  LEFT JOIN public.counters c ON c.id = qt.counter_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'business_id', o.business_id,
        'customer_id', o.customer_id,
        'customer_name', COALESCE(NULLIF(trim(p.full_name), ''), CASE WHEN o.customer_id IS NOT NULL THEN 'SmartQ Customer' ELSE 'Customer' END),
        'customer_email_masked', CASE
          WHEN p.email IS NOT NULL AND position('@' IN p.email) > 1
            THEN left(split_part(p.email, '@', 1), LEAST(2, length(split_part(p.email, '@', 1)))) || '***@' || split_part(p.email, '@', 2)
          ELSE NULL
        END,
        'items', o.items,
        'total_amount', o.total_amount,
        'order_status', o.order_status,
        'payment_method', o.payment_method,
        'payment_status', o.payment_status,
        'created_at', o.created_at
      )
      ORDER BY o.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_orders
  FROM (
    SELECT * FROM public.orders
    WHERE business_id = p_business_id
    ORDER BY created_at DESC
    LIMIT 30
  ) o
  LEFT JOIN public.profiles p ON p.id = o.customer_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'service_id', s.id,
        'service_name', s.name,
        'total_tokens', COUNT(qt.id),
        'completed_tokens', COUNT(qt.id) FILTER (WHERE qt.status = 'completed'::public.token_status),
        'active_tokens', COUNT(qt.id) FILTER (WHERE qt.status IN ('waiting'::public.token_status, 'called'::public.token_status, 'recalled'::public.token_status, 'serving'::public.token_status))
      )
      ORDER BY COUNT(qt.id) DESC, s.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_service_breakdown
  FROM public.services s
  LEFT JOIN public.queue_tokens qt
    ON qt.service_id = s.id AND qt.business_id = p_business_id AND qt.created_at >= v_since
  WHERE s.business_id = p_business_id
  GROUP BY s.id, s.name;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'counter_id', c.id,
        'counter_name', c.name,
        'is_active', COALESCE(c.is_active, true),
        'operator_id', c.operator_id,
        'total_tokens', COUNT(qt.id),
        'completed_tokens', COUNT(qt.id) FILTER (WHERE qt.status = 'completed'::public.token_status),
        'active_tokens', COUNT(qt.id) FILTER (WHERE qt.status IN ('waiting'::public.token_status, 'called'::public.token_status, 'recalled'::public.token_status, 'serving'::public.token_status))
      )
      ORDER BY c.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_counter_breakdown
  FROM public.counters c
  LEFT JOIN public.queue_tokens qt
    ON qt.counter_id = c.id AND qt.business_id = p_business_id AND qt.created_at >= v_since
  WHERE c.business_id = p_business_id
  GROUP BY c.id, c.name, c.is_active, c.operator_id, c.created_at;

  RETURN jsonb_build_object(
    'metrics', v_metrics,
    'isOsmUnverified', (lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, '')) ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|overpass'),
    'recentTokens', v_recent_tokens,
    'recentOrders', v_recent_orders,
    'serviceBreakdown', v_service_breakdown,
    'counterBreakdown', v_counter_breakdown
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_business_owner_dashboard(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_business_owner_dashboard(uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_business_owner_dashboard(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_business_customer_activity(
  p_business_id uuid,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_biz record;
  v_limit integer := GREATEST(1, LEAST(500, COALESCE(p_limit, 100)));
  v_result jsonb;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(trim(COALESCE(p.role::text, ''))) INTO v_caller_role
  FROM public.profiles p WHERE p.id = v_caller_id;

  SELECT id, owner_id INTO v_biz FROM public.businesses WHERE id = p_business_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found.' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(v_caller_role, '') <> 'admin' AND (v_biz.owner_id IS NULL OR v_biz.owner_id <> v_caller_id) THEN
    RAISE EXCEPTION 'Unauthorized: you do not own this business.' USING ERRCODE = '42501';
  END IF;

  WITH token_agg AS (
    SELECT
      qt.customer_id,
      COUNT(*) AS total_tokens,
      COUNT(*) FILTER (WHERE qt.status = 'completed'::public.token_status) AS completed_visits,
      COUNT(*) FILTER (WHERE qt.status = 'cancelled'::public.token_status) AS cancelled_tokens,
      COUNT(*) FILTER (WHERE qt.status = 'no_show'::public.token_status) AS no_shows,
      MAX(qt.created_at) AS last_token_at
    FROM public.queue_tokens qt
    WHERE qt.business_id = p_business_id AND qt.customer_id IS NOT NULL
    GROUP BY qt.customer_id
  ),
  order_agg AS (
    SELECT
      o.customer_id,
      COUNT(*) AS total_orders,
      COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_status = 'paid' AND o.order_status <> 'cancelled'), 0) AS total_paid_spend,
      MAX(o.created_at) AS last_order_at
    FROM public.orders o
    WHERE o.business_id = p_business_id AND o.customer_id IS NOT NULL
    GROUP BY o.customer_id
  ),
  all_customers AS (
    SELECT customer_id FROM token_agg
    UNION
    SELECT customer_id FROM order_agg
  ),
  ranked_customers AS (
    SELECT
      ac.customer_id,
      COALESCE(ta.total_tokens, 0) AS total_tokens,
      COALESCE(ta.completed_visits, 0) AS completed_visits,
      COALESCE(ta.cancelled_tokens, 0) AS cancelled_tokens,
      COALESCE(ta.no_shows, 0) AS no_shows,
      COALESCE(oa.total_orders, 0) AS total_orders,
      COALESCE(oa.total_paid_spend, 0) AS total_paid_spend,
      GREATEST(ta.last_token_at, oa.last_order_at) AS last_activity_at
    FROM all_customers ac
    LEFT JOIN token_agg ta ON ta.customer_id = ac.customer_id
    LEFT JOIN order_agg oa ON oa.customer_id = ac.customer_id
    ORDER BY GREATEST(ta.last_token_at, oa.last_order_at) DESC NULLS LAST
    LIMIT v_limit
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_id', rc.customer_id,
        'full_name', COALESCE(NULLIF(trim(p.full_name), ''), 'SmartQ Customer'),
        'masked_email', CASE
          WHEN p.email IS NOT NULL AND position('@' IN p.email) > 1
            THEN left(split_part(p.email, '@', 1), LEAST(2, length(split_part(p.email, '@', 1)))) || '***@' || split_part(p.email, '@', 2)
          ELSE NULL
        END,
        'total_tokens', rc.total_tokens,
        'completed_visits', rc.completed_visits,
        'cancelled_tokens', rc.cancelled_tokens,
        'no_shows', rc.no_shows,
        'total_orders', rc.total_orders,
        'total_paid_spend', rc.total_paid_spend,
        'last_activity_at', rc.last_activity_at
      )
      ORDER BY rc.last_activity_at DESC NULLS LAST
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM ranked_customers rc
  LEFT JOIN public.profiles p ON p.id = rc.customer_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_business_customer_activity(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_business_customer_activity(uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_business_customer_activity(uuid, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Counter Staff Assignment RPC (Owner/Admin only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_counter_operator(
  p_counter_id uuid,
  p_operator_email text DEFAULT NULL
)
RETURNS public.counters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_counter public.counters%ROWTYPE;
  v_biz record;
  v_target_user_id uuid := NULL;
  v_target_role text := NULL;
  v_clean_email text := NULLIF(lower(trim(COALESCE(p_operator_email, ''))), '');
  v_updated public.counters%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(trim(COALESCE(p.role::text, ''))) INTO v_caller_role
  FROM public.profiles p WHERE p.id = v_caller_id;

  SELECT * INTO v_counter FROM public.counters WHERE id = p_counter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Counter not found.' USING ERRCODE = 'P0001';
  END IF;

  SELECT id, owner_id INTO v_biz FROM public.businesses WHERE id = v_counter.business_id;
  IF COALESCE(v_caller_role, '') <> 'admin' AND (v_biz.owner_id IS NULL OR v_biz.owner_id <> v_caller_id) THEN
    RAISE EXCEPTION 'Unauthorized: only the business owner or admin may assign counter staff.'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean_email IS NOT NULL THEN
    SELECT p.id, lower(trim(COALESCE(p.role::text, '')))
    INTO v_target_user_id, v_target_role
    FROM public.profiles p
    WHERE lower(trim(p.email)) = v_clean_email
    LIMIT 1;

    IF v_target_user_id IS NULL THEN
      RAISE EXCEPTION 'No SmartQ profile found for email %.', v_clean_email USING ERRCODE = 'P0001';
    END IF;

    IF v_target_role <> 'staff' THEN
      RAISE EXCEPTION 'Selected account must have the staff role before assignment.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.counters
  SET operator_id = v_target_user_id
  WHERE id = v_counter.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_counter_operator(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assign_counter_operator(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.assign_counter_operator(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. Admin Business Review RPC (Enforces OSM & Operational Readiness Guardrails)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_business(
  p_business_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS public.businesses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_biz public.businesses%ROWTYPE;
  v_active_services integer := 0;
  v_active_counters integer := 0;
  v_clean_decision text := lower(trim(COALESCE(p_decision, '')));
  v_clean_note text := NULLIF(left(trim(COALESCE(p_note, '')), 500), '');
  v_updated public.businesses%ROWTYPE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(trim(COALESCE(p.role::text, ''))) INTO v_caller_role
  FROM public.profiles p WHERE p.id = v_caller_id;

  IF COALESCE(v_caller_role, '') <> 'admin' THEN
    RAISE EXCEPTION 'Forbidden: admin access required.' USING ERRCODE = '42501';
  END IF;

  IF v_clean_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decision must be approve or reject.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_biz FROM public.businesses WHERE id = p_business_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_decision = 'approve' THEN
    IF lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, '')) ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|overpass' THEN
      RAISE EXCEPTION 'Unverified OpenStreetMap listings cannot be approved for live SmartQ booking.'
        USING ERRCODE = '42501';
    END IF;

    IF v_biz.owner_id IS NULL THEN
      RAISE EXCEPTION 'Assign a verified business owner before approving this listing.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(*) INTO v_active_services
    FROM public.services s
    WHERE s.business_id = p_business_id AND COALESCE(s.is_active, true) = true;

    SELECT COUNT(*) INTO v_active_counters
    FROM public.counters c
    WHERE c.business_id = p_business_id AND COALESCE(c.is_active, true) = true;

    IF v_active_services < 1 OR v_active_counters < 1 THEN
      RAISE EXCEPTION 'Business must have at least 1 active service and 1 active counter before approval.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.businesses
    SET
      status = 'bookable',
      booking_enabled = true,
      verification_status = 'verified',
      verification_notes = COALESCE(v_clean_note, verification_notes)
    WHERE id = p_business_id
    RETURNING * INTO v_updated;
  ELSE
    UPDATE public.businesses
    SET
      status = 'rejected',
      booking_enabled = false,
      verification_status = 'rejected',
      verification_notes = COALESCE(v_clean_note, verification_notes)
    WHERE id = p_business_id
    RETURNING * INTO v_updated;
  END IF;

  INSERT INTO public.admin_logs (
    actor_id,
    action,
    target_type,
    target_id,
    details
  ) VALUES (
    v_caller_id,
    CASE WHEN v_clean_decision = 'approve' THEN 'approve_business' ELSE 'reject_business' END,
    'businesses',
    p_business_id::text,
    jsonb_build_object(
      'business_name', v_biz.name,
      'previous_status', v_biz.status,
      'new_status', v_updated.status,
      'booking_enabled', v_updated.booking_enabled,
      'note', v_clean_note
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_business(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_review_business(uuid, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_review_business(uuid, text, text) TO authenticated;

COMMIT;
