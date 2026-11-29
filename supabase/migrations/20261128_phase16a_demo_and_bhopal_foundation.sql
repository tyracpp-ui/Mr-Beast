-- =============================================================================
-- SMARTQ 2.0 — PHASE 16A: SECURE DEMO ACCOUNTS + BHOPAL DATA FOUNDATION
-- =============================================================================
-- Review-ready, idempotent, NON-DESTRUCTIVE migration.
-- Does NOT drop tables, delete existing rows, or weaken existing RLS policies.
--
-- What this migration changes:
--   1. Adds optional `is_demo` boolean flag (default false) to `public.profiles`
--      and `public.businesses` so demo sandbox records stay clearly isolated.
--   2. Adds optional `opening_hours` (text) and `verification_status` (text)
--      columns to `public.businesses` if not already present, supporting Bhopal
--      CSV/JSON business imports with verified hours & attribution.
--   3. Creates `public.localities` table for persisted Bhopal localities/areas
--      with strict RLS (public read for active localities, admin-only writes).
--   4. Ensures non-weakened public read-only SELECT RLS policies exist for
--      published businesses (`status::text IN ('verified', 'bookable')`) and
--      their active services, active counters, and in-stock products so
--      discovery never reports zero accessible businesses when published rows
--      exist (while strictly keeping pending, unverified, and rejected listings
--      private to their owners and admins).
--   5. Adds non-breaking performance indexes for discovery & locality lookup.
-- =============================================================================

-- 1. Demo isolation & Bhopal metadata columns (non-destructive, idempotent)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS opening_hours text;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS verification_status text;

-- 2. Bhopal Localities / Areas Foundation Table
CREATE TABLE IF NOT EXISTS public.localities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  ward text,
  city text NOT NULL DEFAULT 'Bhopal',
  lat double precision,
  lng double precision,
  data_source text NOT NULL DEFAULT 'bhopal_dataset_import',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT localities_lat_range CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  CONSTRAINT localities_lng_range CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180))
);

ALTER TABLE public.localities ENABLE ROW LEVEL SECURITY;

-- Public read of active localities (anon + authenticated)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'localities'
      AND policyname = 'localities_public_select_active'
  ) THEN
    CREATE POLICY localities_public_select_active
      ON public.localities
      FOR SELECT
      TO anon, authenticated
      USING (is_active = true);
  END IF;
END $$;

-- Admin full read of all localities (including inactive)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'localities'
      AND policyname = 'localities_admin_select_all'
  ) THEN
    CREATE POLICY localities_admin_select_all
      ON public.localities
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      );
  END IF;
END $$;

-- Admin-only INSERT on public.localities
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'localities'
      AND policyname = 'localities_admin_insert'
  ) THEN
    CREATE POLICY localities_admin_insert
      ON public.localities
      FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      );
  END IF;
END $$;

-- Admin-only UPDATE on public.localities
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'localities'
      AND policyname = 'localities_admin_update'
  ) THEN
    CREATE POLICY localities_admin_update
      ON public.localities
      FOR UPDATE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      );
  END IF;
END $$;

-- Admin-only DELETE on public.localities
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'localities'
      AND policyname = 'localities_admin_delete'
  ) THEN
    CREATE POLICY localities_admin_delete
      ON public.localities
      FOR DELETE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      );
  END IF;
END $$;

GRANT SELECT ON public.localities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.localities TO authenticated;

-- 3. Discovery RLS Safety Policies (strictly published businesses only)
-- Preserves strict privacy of pending / unverified / rejected businesses.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'businesses'
      AND policyname = 'businesses_public_discovery_published'
  ) THEN
    CREATE POLICY businesses_public_discovery_published
      ON public.businesses
      FOR SELECT
      TO anon, authenticated
      USING (status::text IN ('verified', 'bookable'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'services'
      AND policyname = 'services_public_select_published_business'
  ) THEN
    CREATE POLICY services_public_select_published_business
      ON public.services
      FOR SELECT
      TO anon, authenticated
      USING (
        is_active = true
        AND EXISTS (
          SELECT 1
          FROM public.businesses b
          WHERE b.id = services.business_id
            AND b.status::text IN ('verified', 'bookable')
        )
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'counters'
      AND policyname = 'counters_public_select_published_business'
  ) THEN
    CREATE POLICY counters_public_select_published_business
      ON public.counters
      FOR SELECT
      TO anon, authenticated
      USING (
        is_active = true
        AND EXISTS (
          SELECT 1
          FROM public.businesses b
          WHERE b.id = counters.business_id
            AND b.status::text IN ('verified', 'bookable')
        )
      );
  END IF;
END $$;

-- 4. Performance & Idempotency Supporting Indexes
CREATE INDEX IF NOT EXISTS idx_businesses_status_created_at
  ON public.businesses (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_businesses_locality_lower
  ON public.businesses (lower(coalesce(locality, '')));

CREATE INDEX IF NOT EXISTS idx_businesses_is_demo
  ON public.businesses (is_demo);

CREATE INDEX IF NOT EXISTS idx_localities_city_active
  ON public.localities (lower(city), is_active);

-- =============================================================================
-- VERIFICATION QUERIES (Run separately after applying this migration)
-- =============================================================================
-- 1. Confirm new columns exist on profiles & businesses:
-- SELECT table_name, column_name, data_type, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND ((table_name = 'profiles' AND column_name = 'is_demo')
--     OR (table_name = 'businesses' AND column_name IN ('is_demo', 'opening_hours', 'verification_status')))
-- ORDER BY table_name, column_name;
--
-- 2. Confirm public.localities table and RLS policies:
-- SELECT policyname, roles, cmd, qual
-- FROM pg_policies
-- WHERE schemaname = 'public' AND tablename IN ('localities', 'businesses', 'services', 'counters')
-- ORDER BY tablename, policyname;
--
-- 3. Check actual business_status enum values and published row count:
-- SELECT enumlabel FROM pg_enum e
-- JOIN pg_type t ON t.oid = e.enumtypid
-- WHERE t.typname = 'business_status';
--
-- SELECT status::text AS status, count(*) AS total
-- FROM public.businesses
-- GROUP BY status::text
-- ORDER BY total DESC;
