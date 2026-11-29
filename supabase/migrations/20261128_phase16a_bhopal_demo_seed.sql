-- =============================================================================
-- SMARTQ 2.0 — PHASE 16A: BHOPAL DEMO SANDBOX SEED (IDEMPOTENT & NON-DESTRUCTIVE)
-- =============================================================================
-- Prerequisites:
--   1. Run `20261128_phase16a_demo_and_bhopal_foundation.sql` first.
--   2. Create the 3 real Supabase Auth demo accounts first (via Supabase Dashboard
--      or `npx tsx scripts/setup-demo-accounts.ts` with server-side env vars):
--        - demo.customer@smartq.local
--        - demo.owner@smartq.local
--        - demo.admin@smartq.local
--      (No passwords appear in this SQL file.)
--
-- Guarantees:
--   - 100% NON-DESTRUCTIVE: zero DELETE, TRUNCATE, or DROP statements.
--   - 100% IDEMPOTENT: safe to re-run multiple times without creating duplicates.
--   - Clearly isolated demo records: `is_demo = true` and
--     `data_source = 'smartq_demo_sandbox'`, prefixed with `[Demo]`.
--   - Never presents invented shops as genuine Bhopal businesses.
-- =============================================================================

-- 1. Seed core Bhopal localities into public.localities (idempotent)
INSERT INTO public.localities (slug, name, ward, city, lat, lng, data_source, is_active)
VALUES
  ('mp-nagar', 'MP Nagar', '45', 'Bhopal', 23.2332, 77.4343, 'bhopal_core_reference', true),
  ('arera-colony', 'Arera Colony', '46', 'Bhopal', 23.2167, 77.4340, 'bhopal_core_reference', true),
  ('new-market', 'New Market', '31', 'Bhopal', 23.2348, 77.4017, 'bhopal_core_reference', true),
  ('kolar-road', 'Kolar Road', '80', 'Bhopal', 23.1755, 77.4184, 'bhopal_core_reference', true),
  ('rani-kamlapati-habibganj', 'Rani Kamlapati / Habibganj', '44', 'Bhopal', 23.2295, 77.4385, 'bhopal_core_reference', true),
  ('tt-nagar', 'TT Nagar', '30', 'Bhopal', 23.2371, 77.3997, 'bhopal_core_reference', true),
  ('shahpura', 'Shahpura', '49', 'Bhopal', 23.1973, 77.4256, 'bhopal_core_reference', true),
  ('saket-nagar', 'Saket Nagar', '56', 'Bhopal', 23.2089, 77.4561, 'bhopal_core_reference', true),
  ('hoshangabad-road', 'Hoshangabad Road', '52', 'Bhopal', 23.1782, 77.4547, 'bhopal_core_reference', true),
  ('ayodhya-bypass', 'Ayodhya Bypass', '68', 'Bhopal', 23.2856, 77.4659, 'bhopal_core_reference', true),
  ('bairagarh', 'Bairagarh', '4', 'Bhopal', 23.2712, 77.3358, 'bhopal_core_reference', true),
  ('indrapuri', 'Indrapuri', '62', 'Bhopal', 23.2494, 77.4622, 'bhopal_core_reference', true)
ON CONFLICT (slug) DO NOTHING;

-- 2. Bind real Auth demo accounts to profiles + seed isolated Bhopal Demo Sandbox data
DO $$
DECLARE
  v_customer_email text := 'demo.customer@smartq.local';
  v_owner_email    text := 'demo.owner@smartq.local';
  v_admin_email    text := 'demo.admin@smartq.local';

  v_customer_id uuid;
  v_owner_id    uuid;
  v_admin_id    uuid;

  v_business_id uuid := '11111111-16a0-4000-8000-000000000001';
  v_svc_opd_id  uuid := '11111111-16a0-4000-8000-000000000101';
  v_svc_lab_id  uuid := '11111111-16a0-4000-8000-000000000102';
  v_svc_rx_id   uuid := '11111111-16a0-4000-8000-000000000103';

  v_ctr_1_id    uuid := '11111111-16a0-4000-8000-000000000201';
  v_ctr_2_id    uuid := '11111111-16a0-4000-8000-000000000202';

  v_prod_1_id   uuid := '11111111-16a0-4000-8000-000000000301';
  v_prod_2_id   uuid := '11111111-16a0-4000-8000-000000000302';
  v_prod_3_id   uuid := '11111111-16a0-4000-8000-000000000303';
  v_prod_4_id   uuid := '11111111-16a0-4000-8000-000000000304';

  v_tok_1_id    uuid := '11111111-16a0-4000-8000-000000000401';
  v_tok_2_id    uuid := '11111111-16a0-4000-8000-000000000402';
  v_order_1_id  uuid := '11111111-16a0-4000-8000-000000000501';

  v_has_duration_min boolean;
  v_has_price_col    boolean;
  v_has_public_phone boolean;
BEGIN
  SELECT id INTO v_customer_id FROM auth.users WHERE lower(email) = lower(v_customer_email) LIMIT 1;
  SELECT id INTO v_owner_id    FROM auth.users WHERE lower(email) = lower(v_owner_email)    LIMIT 1;
  SELECT id INTO v_admin_id    FROM auth.users WHERE lower(email) = lower(v_admin_email)    LIMIT 1;

  IF v_customer_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, full_name, role, is_demo, locality, city)
    VALUES (
      v_customer_id,
      v_customer_email,
      '[Demo] Aarav Sharma (Customer)',
      'customer',
      true,
      'MP Nagar',
      'Bhopal'
    )
    ON CONFLICT (id) DO UPDATE
      SET full_name = EXCLUDED.full_name,
          role = 'customer',
          is_demo = true,
          locality = COALESCE(public.profiles.locality, EXCLUDED.locality),
          city = COALESCE(public.profiles.city, EXCLUDED.city);
  ELSE
    RAISE NOTICE 'Demo customer auth user (%) not found yet. Create it via scripts/setup-demo-accounts.ts or Supabase Auth Dashboard.', v_customer_email;
  END IF;

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, full_name, role, is_demo, locality, city)
    VALUES (
      v_owner_id,
      v_owner_email,
      '[Demo] Priya Verma (Shop Owner)',
      'business_owner',
      true,
      'MP Nagar',
      'Bhopal'
    )
    ON CONFLICT (id) DO UPDATE
      SET full_name = EXCLUDED.full_name,
          role = 'business_owner',
          is_demo = true,
          locality = COALESCE(public.profiles.locality, EXCLUDED.locality),
          city = COALESCE(public.profiles.city, EXCLUDED.city);
  ELSE
    RAISE NOTICE 'Demo owner auth user (%) not found yet. Create it via scripts/setup-demo-accounts.ts or Supabase Auth Dashboard.', v_owner_email;
  END IF;

  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, full_name, role, is_demo, locality, city)
    VALUES (
      v_admin_id,
      v_admin_email,
      '[Demo] SmartQ Admin Sandbox',
      'admin',
      true,
      'MP Nagar',
      'Bhopal'
    )
    ON CONFLICT (id) DO UPDATE
      SET full_name = EXCLUDED.full_name,
          role = 'admin',
          is_demo = true;
  ELSE
    RAISE NOTICE 'Demo admin auth user (%) not found yet. Create it via scripts/setup-demo-accounts.ts or Supabase Auth Dashboard.', v_admin_email;
  END IF;

  -- Seed clearly labelled demo business only when demo owner exists
  IF v_owner_id IS NULL THEN
    RAISE NOTICE 'Skipping demo business seed until demo owner Auth user exists.';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'public_phone'
  ) INTO v_has_public_phone;

  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = v_business_id OR slug = 'demo-smartq-care-clinic-mp-nagar') THEN
    IF v_has_public_phone THEN
      EXECUTE $sql$
        INSERT INTO public.businesses (
          id, owner_id, name, slug, category, subcategory, description,
          address, locality, ward, city, lat, lng, public_phone,
          opening_hours, status, verification_status, data_source,
          booking_enabled, queue_paused, no_show_grace_minutes,
          priority_enabled, priority_ratio, public_display_enabled, is_demo
        )
        VALUES (
          $1, $2,
          '[Demo] SmartQ Care Clinic & Pharmacy — MP Nagar',
          'demo-smartq-care-clinic-mp-nagar',
          'healthcare',
          'Demo Clinic & Pharmacy Sandbox',
          'Clearly labelled SmartQ Demo Sandbox business in MP Nagar, Bhopal for testing live queue tokens, Senior Priority, Live Display, and product orders. Not a real clinic.',
          'Plot 14, Zone II, MP Nagar (Demo Sandbox)',
          'MP Nagar', '45', 'Bhopal', 23.2332, 77.4343,
          '+91-00000-00000',
          'Mon–Sat 09:00–20:00 (Demo Sandbox)',
          'bookable', 'demo_sandbox', 'smartq_demo_sandbox',
          true, false, 5,
          true, 2, true, true
        )
      $sql$ USING v_business_id, v_owner_id;
    ELSE
      INSERT INTO public.businesses (
        id, owner_id, name, slug, category, subcategory, description,
        address, locality, ward, city, lat, lng, phone,
        opening_hours, status, verification_status, data_source,
        booking_enabled, queue_paused, no_show_grace_minutes,
        priority_enabled, priority_ratio, public_display_enabled, is_demo
      )
      VALUES (
        v_business_id, v_owner_id,
        '[Demo] SmartQ Care Clinic & Pharmacy — MP Nagar',
        'demo-smartq-care-clinic-mp-nagar',
        'healthcare',
        'Demo Clinic & Pharmacy Sandbox',
        'Clearly labelled SmartQ Demo Sandbox business in MP Nagar, Bhopal for testing live queue tokens, Senior Priority, Live Display, and product orders. Not a real clinic.',
        'Plot 14, Zone II, MP Nagar (Demo Sandbox)',
        'MP Nagar', '45', 'Bhopal', 23.2332, 77.4343,
        '+91-00000-00000',
        'Mon–Sat 09:00–20:00 (Demo Sandbox)',
        'bookable', 'demo_sandbox', 'smartq_demo_sandbox',
        true, false, 5,
        true, 2, true, true
      );
    END IF;
  ELSE
    SELECT id INTO v_business_id
    FROM public.businesses
    WHERE id = v_business_id OR slug = 'demo-smartq-care-clinic-mp-nagar'
    LIMIT 1;
  END IF;

  -- Seed 3 demo services (adapts to estimated_duration_min vs estimated_duration_minutes)
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'services' AND column_name = 'estimated_duration_min'
  ) INTO v_has_duration_min;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'services' AND column_name = 'price'
  ) INTO v_has_price_col;

  IF v_has_duration_min AND v_has_price_col THEN
    EXECUTE $sql$
      INSERT INTO public.services (id, business_id, name, description, estimated_duration_min, price, is_active)
      VALUES
        ($1, $4, 'General OPD Consultation (Demo)', 'Routine physician checkup in demo sandbox', 12, 300, true),
        ($2, $4, 'Blood Sample & Diagnostics (Demo)', 'Rapid diagnostic sample collection counter', 8, 250, true),
        ($3, $4, 'Pharmacy Express Pickup (Demo)', 'Prescription verification & medicine pickup', 5, 0, true)
      ON CONFLICT (id) DO NOTHING
    $sql$ USING v_svc_opd_id, v_svc_lab_id, v_svc_rx_id, v_business_id;
  ELSE
    INSERT INTO public.services (id, business_id, name, description, estimated_duration_minutes, is_active)
    VALUES
      (v_svc_opd_id, v_business_id, 'General OPD Consultation (Demo)', 'Routine physician checkup in demo sandbox', 12, true),
      (v_svc_lab_id, v_business_id, 'Blood Sample & Diagnostics (Demo)', 'Rapid diagnostic sample collection counter', 8, true),
      (v_svc_rx_id,  v_business_id, 'Pharmacy Express Pickup (Demo)', 'Prescription verification & medicine pickup', 5, true)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Seed 2 active demo counters
  INSERT INTO public.counters (id, business_id, name, counter_number, status, is_active)
  VALUES
    (v_ctr_1_id, v_business_id, 'Desk 1 — OPD & Priority', '1', 'active', true),
    (v_ctr_2_id, v_business_id, 'Desk 2 — Diagnostics & Rx', '2', 'active', true)
  ON CONFLICT (id) DO NOTHING;

  -- Seed 4 demo products strictly matching actual public.products schema:
  -- (id, business_id, name, price, in_stock)
  INSERT INTO public.products (id, business_id, name, price, in_stock)
  VALUES
    (v_prod_1_id, v_business_id, '[Demo] Digital Thermometer', 240, true),
    (v_prod_2_id, v_business_id, '[Demo] First-Aid Travel Kit', 399, true),
    (v_prod_3_id, v_business_id, '[Demo] Electrolyte Hydration Pack (10x)', 180, true),
    (v_prod_4_id, v_business_id, '[Demo] N95 Protective Masks (Pack of 5)', 295, true)
  ON CONFLICT (id) DO NOTHING;

  -- Seed sample demo queue tokens & sample demo order when demo customer exists
  IF v_customer_id IS NOT NULL THEN
    INSERT INTO public.queue_tokens (
      id, business_id, service_id, counter_id, customer_id,
      token_number, display_token, status, priority, source,
      queue_date, called_at, serving_started_at, completed_at
    )
    VALUES (
      v_tok_1_id, v_business_id, v_svc_opd_id, v_ctr_1_id, v_customer_id,
      1, 'A-01', 'completed', 0, 'web',
      CURRENT_DATE,
      now() - interval '35 minutes',
      now() - interval '32 minutes',
      now() - interval '20 minutes'
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.queue_tokens (
      id, business_id, service_id, counter_id, customer_id,
      token_number, display_token, status, priority, source,
      queue_date
    )
    VALUES (
      v_tok_2_id, v_business_id, v_svc_lab_id, v_ctr_2_id, v_customer_id,
      2, 'A-02', 'waiting', 0, 'web',
      CURRENT_DATE
    )
    ON CONFLICT (id) DO NOTHING;

    -- Strictly matching actual public.orders schema:
    -- (id, business_id, customer_id, items, total_amount, order_status, payment_method, payment_status)
    INSERT INTO public.orders (
      id, business_id, customer_id, items, total_amount,
      order_status, payment_method, payment_status
    )
    VALUES (
      v_order_1_id,
      v_business_id,
      v_customer_id,
      jsonb_build_array(
        jsonb_build_object(
          'product_id', v_prod_1_id::text,
          'name', '[Demo] Digital Thermometer',
          'price', 240,
          'quantity', 1,
          'line_total', 240
        ),
        jsonb_build_object(
          'product_id', v_prod_3_id::text,
          'name', '[Demo] Electrolyte Hydration Pack (10x)',
          'price', 180,
          'quantity', 2,
          'line_total', 360
        )
      ),
      600,
      'confirmed',
      'pay_later',
      'pending'
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- =============================================================================
-- VERIFICATION QUERIES (Run separately after seeding)
-- =============================================================================
-- SELECT count(*) AS bhopal_localities_count FROM public.localities WHERE is_active = true;
-- SELECT id, email, full_name, role, is_demo FROM public.profiles WHERE is_demo = true;
-- SELECT id, name, slug, locality, status, booking_enabled, is_demo, data_source FROM public.businesses WHERE is_demo = true;
-- SELECT id, name, price, in_stock FROM public.products WHERE business_id = '11111111-16a0-4000-8000-000000000001';
-- SELECT id, display_token, status, queue_date FROM public.queue_tokens WHERE business_id = '11111111-16a0-4000-8000-000000000001';
-- SELECT id, total_amount, order_status, payment_method, payment_status FROM public.orders WHERE business_id = '11111111-16a0-4000-8000-000000000001';
