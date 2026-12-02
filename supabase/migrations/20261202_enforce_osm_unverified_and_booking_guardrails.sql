-- ============================================================================
-- SMARTQ — OPENSTREETMAP SAFETY REPAIR, DB TRIGGER & PUBLIC BOOKING GUARDRAILS
-- Migration: 20261202_enforce_osm_unverified_and_booking_guardrails.sql
--
-- ROOT CAUSE ADDRESSED:
--   Audit Query 8 identified OpenStreetMap / Overpass businesses in
--   public.businesses with status = 'bookable', booking_enabled = true, and
--   verification_status = NULL.
--
-- SOLUTION (Idempotent, non-destructive, rerunnable):
--   1. Ensures public.businesses.booking_enabled defaults to false.
--   2. Repairs all existing OpenStreetMap / Overpass records so they carry
--      booking_enabled = false, non-bookable status ('unverified' unless already
--      'pending'/'rejected'), and verification_status = 'unverified'.
--      Never modifies verified partner merchants or smartq_demo_sandbox rows.
--   3. Repairs any non-OSM rows in 'unverified', 'pending', or 'rejected' status
--      that accidentally have booking_enabled = true.
--   4. Installs a BEFORE INSERT OR UPDATE database trigger
--      (trg_guard_osm_business_safety) on public.businesses so unverified OSM
--      listings can NEVER be inserted or updated into a bookable/verified state,
--      and unverified/pending/rejected rows always keep booking_enabled = false.
--   5. Hardens public.get_public_live_queue, public.book_queue_token,
--      public.create_validated_order, and public.admin_review_business to
--      unconditionally reject OpenStreetMap listings even if flags are stale.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Safe Column Default on public.businesses
-- ----------------------------------------------------------------------------
ALTER TABLE public.businesses
  ALTER COLUMN booking_enabled SET DEFAULT false;

-- ----------------------------------------------------------------------------
-- 2. Repair Existing OpenStreetMap / Overpass Records (Including Audit Query 8)
--    Strictly scoped to OSM/Overpass records; leaves verified & demo rows intact.
-- ----------------------------------------------------------------------------
UPDATE public.businesses
SET
  status = CASE
    WHEN lower(COALESCE(status::text, '')) IN ('unverified', 'pending', 'rejected') THEN status
    ELSE 'unverified'
  END,
  booking_enabled = false,
  verification_status = CASE
    WHEN verification_status IS NULL
      OR lower(trim(verification_status)) IN ('verified', 'approved', 'bookable', 'active')
      THEN 'unverified'
    ELSE verification_status
  END
WHERE lower(COALESCE(data_source, '') || ' ' || COALESCE(verification_status, ''))
      ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
  AND (
    COALESCE(booking_enabled, false) = true
    OR lower(COALESCE(status::text, '')) NOT IN ('unverified', 'pending', 'rejected')
    OR verification_status IS NULL
    OR lower(trim(COALESCE(verification_status, ''))) IN ('verified', 'approved', 'bookable', 'active')
  );

-- Also ensure any unpublished (unverified / pending / rejected) listing cannot retain booking_enabled = true
UPDATE public.businesses
SET booking_enabled = false
WHERE COALESCE(booking_enabled, false) = true
  AND lower(COALESCE(status::text, '')) IN ('unverified', 'pending', 'rejected');

-- ----------------------------------------------------------------------------
-- 3. Database Trigger Guardrail: Prevent OSM or Unpublished Rows Going Bookable
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_osm_business_safety()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_source_text text := lower(COALESCE(NEW.data_source, '') || ' ' || COALESCE(NEW.verification_status, ''));
  v_status_text text := lower(COALESCE(NEW.status::text, ''));
BEGIN
  IF v_source_text ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass' THEN
    NEW.booking_enabled := false;

    IF v_status_text NOT IN ('unverified', 'pending', 'rejected') THEN
      NEW.status := 'unverified';
    END IF;

    IF NEW.verification_status IS NULL
       OR lower(trim(NEW.verification_status)) IN ('verified', 'approved', 'bookable', 'active') THEN
      NEW.verification_status := 'unverified';
    END IF;

    RETURN NEW;
  END IF;

  IF v_status_text IN ('unverified', 'pending', 'rejected') THEN
    NEW.booking_enabled := false;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_osm_business_safety ON public.businesses;

CREATE TRIGGER trg_guard_osm_business_safety
  BEFORE INSERT OR UPDATE OF status, booking_enabled, data_source, verification_status
  ON public.businesses
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_osm_business_safety();

-- ----------------------------------------------------------------------------
-- 4. Hardened RPC: public.get_public_live_queue
--    Excludes OpenStreetMap listings even if database status was stale.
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
  v_clean_slug text := NULLIF(trim(COALESCE(p_slug, '')), '');
BEGIN
  IF v_clean_slug IS NULL AND p_business_id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT
    b.id,
    b.slug,
    b.name,
    b.category,
    b.locality,
    b.city,
    b.status,
    b.data_source,
    b.verification_status,
    b.booking_enabled,
    b.queue_paused
  INTO v_biz
  FROM public.businesses b
  WHERE lower(COALESCE(b.status::text, '')) IN ('verified', 'active', 'bookable')
    AND COALESCE(b.is_active, true) = true
    AND NOT (
      lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
      ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
    )
    AND (
      (v_clean_slug IS NOT NULL AND lower(b.slug) = lower(v_clean_slug))
      OR (v_clean_slug IS NULL AND b.id = p_business_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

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
      'status', v_biz.status,
      'data_source', v_biz.data_source,
      'verification_status', v_biz.verification_status,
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

REVOKE ALL ON FUNCTION public.get_public_live_queue(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_live_queue(text, uuid) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Hardened RPC: public.book_queue_token
--    Rejects unverified / pending / rejected / OSM businesses even if flags
--    were accidentally true.
-- ----------------------------------------------------------------------------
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

  IF lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, ''))
     ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass' THEN
    RAISE EXCEPTION 'Unverified OpenStreetMap listings do not support SmartQ token booking.'
      USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_biz.is_active, true) = false
     OR lower(COALESCE(v_biz.status::text, '')) NOT IN ('verified', 'active', 'bookable')
     OR COALESCE(v_biz.booking_enabled, false) = false THEN
    RAISE EXCEPTION 'This listing is not verified for SmartQ token booking.'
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
-- 6. Hardened RPC: public.create_validated_order
-- ----------------------------------------------------------------------------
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

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This business does not accept SmartQ pickup orders.'
      USING ERRCODE = '42501';
  END IF;

  IF lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, ''))
     ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass' THEN
    RAISE EXCEPTION 'Unverified OpenStreetMap listings do not accept orders.'
      USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_biz.is_active, true) = false
     OR lower(COALESCE(v_biz.status::text, '')) NOT IN ('verified', 'active', 'bookable')
     OR COALESCE(v_biz.booking_enabled, false) = false THEN
    RAISE EXCEPTION 'This business does not accept SmartQ pickup orders.'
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
-- 7. Hardened RPC: public.admin_review_business
--    Reinforces full OSM regex protection alongside actor_id/target_type logs.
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
    IF lower(COALESCE(v_biz.data_source, '') || ' ' || COALESCE(v_biz.verification_status, ''))
       ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass' THEN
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

-- ============================================================================
-- POST-MIGRATION AUDIT CHECK (Run separately in Supabase SQL Editor; expect 0 rows)
-- SELECT id, name, status::text AS status, booking_enabled, data_source, verification_status
-- FROM public.businesses
-- WHERE lower(COALESCE(data_source, '') || ' ' || COALESCE(verification_status, ''))
--       ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
--   AND (
--     COALESCE(booking_enabled, false) = true
--     OR lower(COALESCE(status::text, '')) IN ('verified', 'active', 'bookable')
--     OR verification_status IS NULL
--   );
-- ============================================================================
