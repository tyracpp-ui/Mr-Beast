-- =============================================================================
-- SMARTQ 2.0 — BHOPAL BUSINESS ENRICHMENT & DATA GOVERNANCE SCHEMA
-- Migration: 20261203_bhopal_enrichment_and_governance_schema.sql
-- =============================================================================
-- PURPOSE:
--   1. Add backward-compatible enrichment & quality metadata columns to
--      public.businesses (non-destructive, ADD COLUMN IF NOT EXISTS).
--   2. Create normalized child & governance tables:
--        - public.business_operating_hours
--        - public.business_public_services  (informational ONLY; separate from public.services)
--        - public.business_media_assets
--        - public.business_field_evidence   (admin governance review & source audit trail)
--        - public.business_quality_audits   (per-business deterministic quality snapshot)
--   3. Enforce strict RLS, least-privilege grants, CHECK constraints, and
--      safe search_path on helper trigger functions.
--
-- SAFETY GUARANTEES:
--   - Zero DROP, TRUNCATE, DELETE, or modification of existing business records or IDs.
--   - Zero weakening of existing RLS policies, triggers, or RPCs on core tables.
--   - Zero operational rows added to public.services, counters, products, queue_tokens, or orders.
--   - Internal governance tables (business_field_evidence, business_quality_audits)
--     grant ZERO access to PUBLIC or anon; strictly admin-only via public.profiles.role = 'admin'.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Backward-compatible additive columns on public.businesses
-- -----------------------------------------------------------------------------
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS neighbourhood text,
  ADD COLUMN IF NOT EXISTS ward text,
  ADD COLUMN IF NOT EXISTS pin_code text,
  ADD COLUMN IF NOT EXISTS secondary_phone text,
  ADD COLUMN IF NOT EXISTS public_email text,
  ADD COLUMN IF NOT EXISTS whatsapp_number text,
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS data_collected_at date,
  ADD COLUMN IF NOT EXISTS map_url text,
  ADD COLUMN IF NOT EXISTS location_accuracy text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS cover_image_url text,
  ADD COLUMN IF NOT EXISTS opening_hours text,
  ADD COLUMN IF NOT EXISTS opening_hours_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS facilities text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS specializations text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS accessibility_info text,
  ADD COLUMN IF NOT EXISTS quality_status text,
  ADD COLUMN IF NOT EXISTS data_confidence_score integer,
  ADD COLUMN IF NOT EXISTS last_verified_at date;

-- Safe idempotent CHECK constraints on new enrichment columns
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'businesses_pin_code_format_chk'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_pin_code_format_chk
      CHECK (pin_code IS NULL OR pin_code ~ '^[1-9][0-9]{5}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'businesses_quality_status_chk'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_quality_status_chk
      CHECK (
        quality_status IS NULL OR quality_status IN (
          'VERIFIED',
          'PARTIALLY_VERIFIED',
          'NEEDS_REVIEW',
          'CLOSED_OR_UNTRACEABLE'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'businesses_data_confidence_score_chk'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_data_confidence_score_chk
      CHECK (
        data_confidence_score IS NULL
        OR (data_confidence_score >= 0 AND data_confidence_score <= 100)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'businesses_location_accuracy_chk'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_location_accuracy_chk
      CHECK (
        location_accuracy IS NULL OR location_accuracy IN (
          'verified_branch_pin',
          'verified_osm_poi',
          'unverified_missing'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_businesses_data_source_quality
  ON public.businesses (data_source, quality_status);

CREATE INDEX IF NOT EXISTS idx_businesses_locality_category
  ON public.businesses (locality, category);

-- -----------------------------------------------------------------------------
-- 2. Safe updated_at trigger helper (SECURITY INVOKER + fixed search_path)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.smartq_touch_enrichment_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.smartq_touch_enrichment_updated_at() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.smartq_touch_enrichment_updated_at() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Normalized Table: public.business_operating_hours
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_operating_hours (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  day_of_week  text NOT NULL CHECK (
    day_of_week IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')
  ),
  is_closed    boolean NOT NULL DEFAULT false,
  is_24_hours  boolean NOT NULL DEFAULT false,
  open_time    text CHECK (open_time IS NULL OR open_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  close_time   text CHECK (close_time IS NULL OR close_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  break_start  text CHECK (break_start IS NULL OR break_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  break_end    text CHECK (break_end IS NULL OR break_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  notes        text,
  is_verified  boolean NOT NULL DEFAULT false,
  source_url   text CHECK (source_url IS NULL OR source_url ~* '^https?://'),
  created_at   timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at   timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT business_operating_hours_unique_day UNIQUE (business_id, day_of_week)
);

CREATE INDEX IF NOT EXISTS idx_business_operating_hours_business_id
  ON public.business_operating_hours (business_id);

DROP TRIGGER IF EXISTS trg_business_operating_hours_updated_at ON public.business_operating_hours;
CREATE TRIGGER trg_business_operating_hours_updated_at
  BEFORE UPDATE ON public.business_operating_hours
  FOR EACH ROW
  EXECUTE FUNCTION public.smartq_touch_enrichment_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Normalized Table: public.business_public_services
--    STRICTLY INFORMATIONAL DIRECTORY CATALOGUE (separate from public.services)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_public_services (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id           uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name                  text NOT NULL CHECK (length(trim(name)) > 0),
  category_label        text NOT NULL CHECK (length(trim(category_label)) > 0),
  description           text,
  source_url            text NOT NULL CHECK (source_url ~* '^https?://'),
  is_informational_only boolean NOT NULL DEFAULT true CHECK (is_informational_only = true),
  created_at            timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at            timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT business_public_services_unique_name UNIQUE (business_id, name)
);

CREATE INDEX IF NOT EXISTS idx_business_public_services_business_id
  ON public.business_public_services (business_id);

DROP TRIGGER IF EXISTS trg_business_public_services_updated_at ON public.business_public_services;
CREATE TRIGGER trg_business_public_services_updated_at
  BEFORE UPDATE ON public.business_public_services
  FOR EACH ROW
  EXECUTE FUNCTION public.smartq_touch_enrichment_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Normalized Table: public.business_media_assets
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_media_assets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  media_type          text NOT NULL CHECK (media_type IN ('logo', 'exterior', 'interior', 'cover')),
  url                 text NOT NULL CHECK (url ~* '^https?://'),
  source_url          text NOT NULL CHECK (source_url ~* '^https?://'),
  usage_restrictions  text NOT NULL,
  is_verified         boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at          timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT business_media_assets_unique_url UNIQUE (business_id, media_type, url)
);

CREATE INDEX IF NOT EXISTS idx_business_media_assets_business_id
  ON public.business_media_assets (business_id);

DROP TRIGGER IF EXISTS trg_business_media_assets_updated_at ON public.business_media_assets;
CREATE TRIGGER trg_business_media_assets_updated_at
  BEFORE UPDATE ON public.business_media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.smartq_touch_enrichment_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Normalized Governance Table: public.business_field_evidence
--    Admin-only field-level audit trail and review workflow
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_field_evidence (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  field_name          text NOT NULL CHECK (length(trim(field_name)) > 0),
  existing_value      text,
  enriched_value      text,
  source_url          text NOT NULL CHECK (source_url ~* '^https?://'),
  source_type         text NOT NULL CHECK (
    source_type IN (
      'official_branch_website',
      'official_brand_locator',
      'google_maps_official_embed',
      'openstreetmap_poi',
      'public_directory'
    )
  ),
  evidence_date       date NOT NULL DEFAULT CURRENT_DATE,
  confidence_score    integer NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 100),
  verification_status text NOT NULL CHECK (
    verification_status IN (
      'VERIFIED',
      'PARTIALLY_VERIFIED',
      'NEEDS_REVIEW',
      'CLOSED_OR_UNTRACEABLE'
    )
  ),
  review_status       text NOT NULL DEFAULT 'pending' CHECK (
    review_status IN ('pending', 'accepted', 'rejected', 'needs_review')
  ),
  reviewed_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at         timestamptz,
  review_notes        text,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at          timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT business_field_evidence_unique_field UNIQUE (business_id, field_name)
);

CREATE INDEX IF NOT EXISTS idx_business_field_evidence_business_id
  ON public.business_field_evidence (business_id);

CREATE INDEX IF NOT EXISTS idx_business_field_evidence_review_status
  ON public.business_field_evidence (review_status, verification_status);

DROP TRIGGER IF EXISTS trg_business_field_evidence_updated_at ON public.business_field_evidence;
CREATE TRIGGER trg_business_field_evidence_updated_at
  BEFORE UPDATE ON public.business_field_evidence
  FOR EACH ROW
  EXECUTE FUNCTION public.smartq_touch_enrichment_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Normalized Governance Table: public.business_quality_audits
--    Deterministic quality & completeness snapshot per business
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_quality_audits (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id              uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  quality_status           text NOT NULL CHECK (
    quality_status IN (
      'VERIFIED',
      'PARTIALLY_VERIFIED',
      'NEEDS_REVIEW',
      'CLOSED_OR_UNTRACEABLE'
    )
  ),
  confidence_score         integer NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 100),
  completeness_score       integer NOT NULL CHECK (completeness_score >= 0 AND completeness_score <= 100),
  missing_fields           text[] NOT NULL DEFAULT '{}'::text[],
  conflict_fields          text[] NOT NULL DEFAULT '{}'::text[],
  has_verified_coordinates boolean NOT NULL DEFAULT false,
  has_verified_hours       boolean NOT NULL DEFAULT false,
  has_public_contact       boolean NOT NULL DEFAULT false,
  evidence_count           integer NOT NULL DEFAULT 0 CHECK (evidence_count >= 0),
  last_audited_at          timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at               timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at               timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_business_quality_audits_status
  ON public.business_quality_audits (quality_status, confidence_score);

DROP TRIGGER IF EXISTS trg_business_quality_audits_updated_at ON public.business_quality_audits;
CREATE TRIGGER trg_business_quality_audits_updated_at
  BEFORE UPDATE ON public.business_quality_audits
  FOR EACH ROW
  EXECUTE FUNCTION public.smartq_touch_enrichment_updated_at();

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) & Least-Privilege Grants
-- -----------------------------------------------------------------------------
ALTER TABLE public.business_operating_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_public_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_media_assets    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_field_evidence  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_quality_audits  ENABLE ROW LEVEL SECURITY;

-- Baseline revoke from PUBLIC, anon, authenticated
REVOKE ALL ON TABLE public.business_operating_hours FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.business_public_services FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.business_media_assets    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.business_field_evidence  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.business_quality_audits  FROM PUBLIC, anon, authenticated;

-- Service role full backend administration
GRANT ALL ON TABLE public.business_operating_hours TO service_role;
GRANT ALL ON TABLE public.business_public_services TO service_role;
GRANT ALL ON TABLE public.business_media_assets    TO service_role;
GRANT ALL ON TABLE public.business_field_evidence  TO service_role;
GRANT ALL ON TABLE public.business_quality_audits  TO service_role;

-- Public read-only SELECT for display-safe directory enrichment tables
GRANT SELECT ON TABLE public.business_operating_hours TO anon, authenticated;
GRANT SELECT ON TABLE public.business_public_services TO anon, authenticated;
GRANT SELECT ON TABLE public.business_media_assets    TO anon, authenticated;

-- Authenticated writes strictly gated by admin RLS policies below
GRANT INSERT, UPDATE, DELETE ON TABLE public.business_operating_hours TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.business_public_services TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.business_media_assets    TO authenticated;

-- Internal governance tables: ZERO anon access; authenticated admin-only via RLS
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.business_field_evidence TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.business_quality_audits TO authenticated;

-- Policies: public.business_operating_hours
DROP POLICY IF EXISTS "business_operating_hours_public_read" ON public.business_operating_hours;
CREATE POLICY "business_operating_hours_public_read"
  ON public.business_operating_hours
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_operating_hours.business_id
        AND COALESCE(b.is_active, true) = true
        AND NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND (
          lower(COALESCE(b.status::text, '')) IN ('verified', 'bookable', 'active')
          OR b.data_source = 'bhopal_public_directory_2026'
        )
    )
  );

DROP POLICY IF EXISTS "business_operating_hours_admin_write" ON public.business_operating_hours;
CREATE POLICY "business_operating_hours_admin_write"
  ON public.business_operating_hours
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  );

-- Policies: public.business_public_services
DROP POLICY IF EXISTS "business_public_services_public_read" ON public.business_public_services;
CREATE POLICY "business_public_services_public_read"
  ON public.business_public_services
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_public_services.business_id
        AND COALESCE(b.is_active, true) = true
        AND NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND (
          lower(COALESCE(b.status::text, '')) IN ('verified', 'bookable', 'active')
          OR b.data_source = 'bhopal_public_directory_2026'
        )
    )
  );

DROP POLICY IF EXISTS "business_public_services_admin_write" ON public.business_public_services;
CREATE POLICY "business_public_services_admin_write"
  ON public.business_public_services
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  );

-- Policies: public.business_media_assets
DROP POLICY IF EXISTS "business_media_assets_public_read" ON public.business_media_assets;
CREATE POLICY "business_media_assets_public_read"
  ON public.business_media_assets
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_media_assets.business_id
        AND COALESCE(b.is_active, true) = true
        AND NOT (
          lower(COALESCE(b.data_source, '') || ' ' || COALESCE(b.verification_status, ''))
          ~ '(?:^|[^a-z])osm(?:[^a-z]|$)|openstreetmap|open\s*street\s*map|overpass'
        )
        AND (
          lower(COALESCE(b.status::text, '')) IN ('verified', 'bookable', 'active')
          OR b.data_source = 'bhopal_public_directory_2026'
        )
    )
  );

DROP POLICY IF EXISTS "business_media_assets_admin_write" ON public.business_media_assets;
CREATE POLICY "business_media_assets_admin_write"
  ON public.business_media_assets
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  );

-- Policies: public.business_field_evidence (ADMIN ONLY)
DROP POLICY IF EXISTS "business_field_evidence_admin_all" ON public.business_field_evidence;
CREATE POLICY "business_field_evidence_admin_all"
  ON public.business_field_evidence
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  );

-- Policies: public.business_quality_audits (ADMIN ONLY)
DROP POLICY IF EXISTS "business_quality_audits_admin_all" ON public.business_quality_audits;
CREATE POLICY "business_quality_audits_admin_all"
  ON public.business_quality_audits
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(p.role::text) = 'admin')
  );

COMMIT;
