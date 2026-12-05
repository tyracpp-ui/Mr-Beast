-- =============================================================================
-- SMARTQ 2.0 — SAFE NON-DESTRUCTIVE ROLLBACK FOR BHOPAL 46-BUSINESS ENRICHMENT
-- File: supabase/verification/20261203_bhopal_enrichment_rollback.sql
-- =============================================================================
-- PURPOSE:
--   Safely reverses the enrichment data written by:
--     supabase/migrations/20261203_bhopal_46_businesses_enrichment_data.sql
--   WITHOUT deleting any of the 46 public.businesses rows, preserving every
--   existing UUID (id), slug, name, address, locality, ward, source_url, and
--   security invariant (status = 'unverified', booking_enabled = false,
--   owner_id IS NULL).
--
-- NOTE:
--   - By default this script resets enriched attributes and clears normalized
--     enrichment child rows ONLY for unowned, unverified, non-bookable rows
--     with data_source = 'bhopal_public_directory_2026'.
--   - It does NOT delete any row from public.businesses and does NOT drop
--     tables or columns so existing application queries remain backward-compatible.
--   - Optional commented-out DDL teardown is included at the bottom only if
--     full schema removal is explicitly desired.
-- =============================================================================

BEGIN;

-- 1. Remove normalized enrichment & governance child rows ONLY for unowned
--    unverified bhopal_public_directory_2026 directory records
DELETE FROM public.business_quality_audits
WHERE business_id IN (
  SELECT id FROM public.businesses
  WHERE data_source = 'bhopal_public_directory_2026'
    AND owner_id IS NULL
    AND booking_enabled = false
    AND status::text = 'unverified'
);

DELETE FROM public.business_field_evidence
WHERE business_id IN (
  SELECT id FROM public.businesses
  WHERE data_source = 'bhopal_public_directory_2026'
    AND owner_id IS NULL
    AND booking_enabled = false
    AND status::text = 'unverified'
);

DELETE FROM public.business_media_assets
WHERE business_id IN (
  SELECT id FROM public.businesses
  WHERE data_source = 'bhopal_public_directory_2026'
    AND owner_id IS NULL
    AND booking_enabled = false
    AND status::text = 'unverified'
);

DELETE FROM public.business_public_services
WHERE business_id IN (
  SELECT id FROM public.businesses
  WHERE data_source = 'bhopal_public_directory_2026'
    AND owner_id IS NULL
    AND booking_enabled = false
    AND status::text = 'unverified'
);

DELETE FROM public.business_operating_hours
WHERE business_id IN (
  SELECT id FROM public.businesses
  WHERE data_source = 'bhopal_public_directory_2026'
    AND owner_id IS NULL
    AND booking_enabled = false
    AND status::text = 'unverified'
);

-- 2. Reset additive enrichment columns on the 46 unverified directory records
--    (preserves original id, slug, name, address, locality, ward, original 44 phones,
--     website, source_url, and original 34 coordinate pairs)
UPDATE public.businesses
SET
  description            = NULL,
  neighbourhood          = NULL,
  pin_code               = NULL,
  secondary_phone        = NULL,
  public_email           = NULL,
  whatsapp_number        = NULL,
  map_url                = NULL,
  location_accuracy      = NULL,
  logo_url               = NULL,
  cover_image_url        = NULL,
  opening_hours          = NULL,
  opening_hours_verified = false,
  facilities             = '{}'::text[],
  specializations        = '{}'::text[],
  accessibility_info     = NULL,
  quality_status         = NULL,
  data_confidence_score  = NULL,
  last_verified_at       = NULL
WHERE data_source = 'bhopal_public_directory_2026'
  AND owner_id IS NULL
  AND status::text = 'unverified'
  AND booking_enabled = false;

-- 3. Revert the single newly added coordinate pair on Flesh Fitness Club back to NULL
--    (the other 34 pairs existed from the initial 20261202 onboarding import)
UPDATE public.businesses
SET lat = NULL, lng = NULL
WHERE data_source = 'bhopal_public_directory_2026'
  AND slug = 'flesh-fitness-club-mp-nagar-bhopal'
  AND owner_id IS NULL
  AND status::text = 'unverified'
  AND booking_enabled = false;

-- 4. Schema-adaptively revert the 2 newly added NEEDS_REVIEW primary phones
--    (which were NULL in the initial 20261202 onboarding import; preserves the other 44)
DO $$
DECLARE
  v_has_public_phone boolean;
  v_has_phone        boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'public_phone'
  ) INTO v_has_public_phone;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'phone'
  ) INTO v_has_phone;

  IF v_has_public_phone THEN
    EXECUTE $sql$
      UPDATE public.businesses
      SET public_phone = NULL
      WHERE data_source = 'bhopal_public_directory_2026'
        AND slug IN (
          'titan-eye-plus-new-market-bhopal',
          'surjeet-hyundai-service-kolar-road-bhopal'
        )
        AND owner_id IS NULL
        AND status::text = 'unverified'
        AND booking_enabled = false;
    $sql$;
  ELSIF v_has_phone THEN
    EXECUTE $sql$
      UPDATE public.businesses
      SET phone = NULL
      WHERE data_source = 'bhopal_public_directory_2026'
        AND slug IN (
          'titan-eye-plus-new-market-bhopal',
          'surjeet-hyundai-service-kolar-road-bhopal'
        )
        AND owner_id IS NULL
        AND status::text = 'unverified'
        AND booking_enabled = false;
    $sql$;
  END IF;
END $$;

COMMIT;

-- =============================================================================
-- OPTIONAL FULL SCHEMA TEARDOWN (KEEP COMMENTED UNLESS FULL REMOVAL IS NEEDED)
-- =============================================================================
-- BEGIN;
-- DROP TABLE IF EXISTS public.business_quality_audits;
-- DROP TABLE IF EXISTS public.business_field_evidence;
-- DROP TABLE IF EXISTS public.business_media_assets;
-- DROP TABLE IF EXISTS public.business_public_services;
-- DROP TABLE IF EXISTS public.business_operating_hours;
-- DROP FUNCTION IF EXISTS public.smartq_touch_enrichment_updated_at();
-- COMMIT;
