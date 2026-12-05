-- =============================================================================
-- SMARTQ 2.0 — BHOPAL REAL BUSINESS DATA ONBOARDING (48 EVIDENCE-VERIFIED LISTINGS)
-- Migration: 20261202_bhopal_real_businesses_onboarding.sql
-- =============================================================================
-- PURPOSE:
--   Safely onboard 48 genuine, individually audited Bhopal businesses verified
--   against branch-specific official store locators, clinic/hospital contact
--   pages, and OpenStreetMap POIs on 2026-12-03.
--   (From the initial 50-business draft: 39 passed individual branch verification
--   with corrected addresses/localities/phones/branch URLs/coordinates, 11 were
--   rejected for closed/pre-opening/misclassified/untraceable/brand-mismatch
--   issues, and 9 strictly verified replacements with branch-specific evidence
--   were added.)
--
-- GUARANTEES & SAFETY GUARDRAILS:
--   1. 100% NON-DESTRUCTIVE: Zero DELETE, TRUNCATE, DROP, or UPDATE on existing
--      businesses, owner_id assignments, IDs, services, counters, or queues.
--   2. 100% IDEMPOTENT: Re-running never creates duplicate businesses.
--   3. DUPLICATE PROTECTION: Checks slug, normalized name + locality, normalized
--      base brand name + locality (when branches do not conflict), and normalized
--      full street address against ALL existing rows in public.businesses
--      (including existing OSM listings, verified partners, and demos).
--   4. SECURITY BY DEFAULT: Every imported row is inserted strictly as:
--        - status = 'unverified'
--        - verification_status = 'unverified'
--        - booking_enabled = false
--        - owner_id = NULL
--        - is_demo = false
--        - data_source = 'bhopal_public_directory_2026'
--   5. ZERO FABRICATED DATA: Unavailable phone numbers, websites, wards, or
--      branch coordinates remain NULL (36/48 rows carry verified branch-level
--      lat/lng from official JSON-LD GeoCoordinates, official Google Maps branch
--      pins, or exact OpenStreetMap Bhopal POIs; 12/48 remain NULL). Zero fake
--      services, counters, staff, products, reviews, or queue tokens are created.
--   6. COMPATIBLE WITH RLS & TRIGGERS: Preserves all existing RLS policies and
--      complies with public.guard_osm_business_safety().
-- =============================================================================

BEGIN;

-- 1. Non-destructive additive attribution columns (only if missing)
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS data_collected_at date;

-- 2. Stage the 48 evidence-verified public Bhopal business candidates in a
--    transaction-scoped temporary table so duplicate filtering executes cleanly.
CREATE TEMP TABLE _smartq_bhopal_onboarding_candidates (
  name               text NOT NULL,
  slug               text NOT NULL,
  category           text NOT NULL,
  subcategory        text NOT NULL,
  address            text NOT NULL,
  locality           text NOT NULL,
  ward               text,
  city               text NOT NULL DEFAULT 'Bhopal',
  lat                double precision,
  lng                double precision,
  public_phone       text,
  website            text,
  source_url         text NOT NULL,
  data_collected_at  date NOT NULL DEFAULT DATE '2026-12-03',
  data_source        text NOT NULL DEFAULT 'bhopal_public_directory_2026',
  status             text NOT NULL DEFAULT 'unverified',
  verification_status text NOT NULL DEFAULT 'unverified',
  booking_enabled    boolean NOT NULL DEFAULT false,
  is_demo            boolean NOT NULL DEFAULT false
) ON COMMIT DROP;

INSERT INTO _smartq_bhopal_onboarding_candidates (
  name, slug, category, subcategory, address, locality, ward, city,
  lat, lng, public_phone, website, source_url, data_collected_at,
  data_source, status, verification_status, booking_enabled, is_demo
)
VALUES
  -- ---------------------------------------------------------------------------
  -- GROUP 1: HOSPITALS & CLINICS (7) -> category = 'healthcare'
  -- ---------------------------------------------------------------------------
  (
    'Bansal Hospital',
    'bansal-hospital-shahpura-bhopal',
    'healthcare',
    'Multi-Specialty Hospital',
    'C-Sector, Shahpura (Near Shahpura Lake), Bhopal, Madhya Pradesh 462016',
    'Shahpura',
    NULL,
    'Bhopal',
    23.1996039,
    77.419916,
    '+91-755-4086000',
    'https://bansalhospital.com',
    'https://bansalhospital.com/contact',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Asha Niketan Hospital',
    'asha-niketan-hospital-arera-colony-bhopal',
    'healthcare',
    'General Hospital',
    'E-6, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.2102929,
    77.4396715,
    '0755-2995586',
    'https://ashaniketanhospital.in/',
    'https://ashaniketanhospital.in/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Narmada Health Group (Narmada Trauma Centre)',
    'narmada-trauma-centre-arera-colony-bhopal',
    'healthcare',
    'Multi-Specialty Hospital',
    'E-3/23, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.2176951,
    77.439246,
    '0755-4040000',
    'https://www.narmadahealthgroup.com/',
    'https://www.narmadahealthgroup.com/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Bhopal Multispeciality Hospital',
    'bhopal-multispeciality-hospital-lalghati-bhopal',
    'healthcare',
    'Multi-Specialty Hospital',
    'Airport Road, Lalghati, Bhopal, Madhya Pradesh 462030',
    'Lalghati',
    NULL,
    'Bhopal',
    23.2791349,
    77.3643114,
    '+91-74708-98928',
    'https://bhopalmultispecialityhospital.com/',
    'https://bhopalmultispecialityhospital.com/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Suditi Hospital',
    'suditi-hospital-lalghati-bhopal',
    'healthcare',
    'Multi-Specialty Hospital',
    '6-C, Vijay Nagar, Airport Road, Near Railway Crossing, Lalghati, Bhopal, Madhya Pradesh 462030',
    'Lalghati',
    NULL,
    'Bhopal',
    23.2766683,
    77.3657897,
    '0755-4009548',
    'https://suditihospital.com/',
    'https://suditihospital.com/contact.php',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Chahak General Hospital',
    'chahak-general-hospital-kohefiza-bhopal',
    'healthcare',
    'General Hospital',
    'A-197, C Sector, Kohefiza, Opposite Kohefiza Police Chowki, Bhopal, Madhya Pradesh 462001',
    'Kohefiza',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-70897-57874',
    'https://chahakhospital.org/',
    'https://chahakhospital.org/contactus',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Rudraksha Multispeciality Hospital',
    'rudraksha-multispeciality-hospital-kolar-road-bhopal',
    'healthcare',
    'Multi-Specialty Hospital',
    'Plot No. 344-345, 80 Ft Road, Mandakini Housing Society, Kolar Road, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    23.1847383,
    77.4174755,
    '0755-4848724',
    'https://rudrakshahospitals.com/',
    'https://rudrakshahospitals.com/contact/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 2: DENTAL CLINICS & DIAGNOSTICS (8) -> category = 'healthcare'
  -- ---------------------------------------------------------------------------
  (
    'Smile Avenue Dental Clinic',
    'smile-avenue-dental-clinic-mp-nagar-bhopal',
    'healthcare',
    'Dental Clinic',
    'Plot No. 16, Chetak Bridge, Zone-I, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    23.2339485,
    77.4346367,
    '+91-99811-98016',
    'https://smileavenues.com/',
    'https://smileavenues.com/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Smile Gallery Dental Wellness Centre',
    'smile-gallery-dental-wellness-centre-arera-colony-bhopal',
    'healthcare',
    'Dental Clinic',
    'E-4/205, Main Road 3, Near Flower Market, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.2141142,
    77.4343889,
    '+91-92007-00750',
    'https://smile-gallery.com/',
    'https://smile-gallery.com/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Dr. Jain''s Advance Dental Care',
    'dr-jains-advance-dental-care-shahpura-bhopal',
    'healthcare',
    'Dental Clinic',
    'C-214, Near Bansal Hospital, Shahpura, Bhopal, Madhya Pradesh',
    'Shahpura',
    NULL,
    'Bhopal',
    23.1988202,
    77.417997,
    '+91-94074-43022',
    'https://drjainsdental.com/',
    'https://drjainsdental.com/contact-us/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Prasad Dental Clinic',
    'prasad-dental-clinic-new-market-bhopal',
    'healthcare',
    'Dental Clinic',
    '1, New Market, T.T. Nagar, Bhopal, Madhya Pradesh 462003',
    'New Market',
    NULL,
    'Bhopal',
    23.2341682,
    77.4013682,
    '0755-2554239',
    'https://www.prasaddentalclinic.com/',
    'https://www.prasaddentalclinic.com/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Dr. Lal PathLabs — Patient Service Centre (Arera Colony)',
    'dr-lal-pathlabs-arera-colony-bhopal',
    'healthcare',
    'Diagnostic Centre & Pathology Lab',
    'No. E7/MX/159, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.206735,
    77.433755,
    '+91-8037117842',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/Home',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Dr. Lal PathLabs — Patient Service Centre (Kolar Road)',
    'dr-lal-pathlabs-kolar-road-bhopal',
    'healthcare',
    'Diagnostic Centre & Pathology Lab',
    'Plot No. 6 & 7, Ground and 3rd Floor, Mandakini Housing Society, Kolar Road, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    23.182971,
    77.4174101,
    '+91-8071891611',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-kolar-road-bhopal-289011/Home',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-kolar-road-bhopal-289011/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Dr. Lal PathLabs — Patient Service Centre (Bittan Market)',
    'dr-lal-pathlabs-bittan-market-bhopal',
    'healthcare',
    'Diagnostic Centre & Pathology Lab',
    'Shop 2, Bittan Market, Bhopal, Madhya Pradesh 462001',
    'Bittan Market',
    NULL,
    'Bhopal',
    23.218044,
    77.428338,
    '+91-8071372093',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-bittan-market-bhopal-290376/Home',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-bittan-market-bhopal-290376/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Redcliffe Labs (Kolar Road)',
    'redcliffe-labs-kolar-road-bhopal',
    'healthcare',
    'Diagnostic Centre & Pathology Lab',
    'Shop No. 22-23, Lower Ground Floor, CI Square Mall, Kolar Road, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    23.172179,
    77.41741,
    '079-69285776',
    'https://redcliffelabs.com/centre/redcliffe-labs-in-madhya-pradesh-bhopal-kolar-road-19169/Home',
    'https://redcliffelabs.com/centre/redcliffe-labs-in-madhya-pradesh-bhopal-kolar-road-19169/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 3: BEAUTY SALONS & SPAS (6) -> category = 'personal_care'
  -- ---------------------------------------------------------------------------
  (
    'Lakme Salon (10 Number Market)',
    'lakme-salon-10-number-market-arera-colony-bhopal',
    'personal_care',
    'Beauty Salon',
    'No. E/3/53, 1st Floor, 10 No. Market, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.2159119,
    77.4361385,
    '+91-84012-19944',
    'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-road-no-10-arera-colony-bhopal-beauty-parlour-arera-colony-bhopal-447944/Home',
    'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-road-no-10-arera-colony-bhopal-beauty-parlour-arera-colony-bhopal-447944/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Lakme Salon (DB City Mall, MP Nagar)',
    'lakme-salon-db-city-mall-mp-nagar-bhopal',
    'personal_care',
    'Beauty Salon',
    'No. 27, Lower Ground, DB Mall, Zone-I, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    23.232615,
    77.429836,
    '+91-88792-47705',
    'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-db-city-mall-mp-nagar-bhopal-db-city-mall-mp-nagar-bhopal-beauty-parlour-maharana-pratap-nagar-bhopal-349829/Home',
    'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-db-city-mall-mp-nagar-bhopal-db-city-mall-mp-nagar-bhopal-beauty-parlour-maharana-pratap-nagar-bhopal-349829/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Lakme Salon (Vidya Nagar)',
    'lakme-salon-vidya-nagar-bhopal',
    'personal_care',
    'Beauty Salon',
    '5 & 1/B, 1st Floor, Near Barkatullah University, Narmadapuram Road, Sector A, Vidya Nagar, Bhopal, Madhya Pradesh 462026',
    'Vidya Nagar',
    NULL,
    'Bhopal',
    23.1970187,
    77.4482012,
    '+91-88795-33634',
    'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-vidya-nagar-bhopal-vidya-nagar-bhopal-beauty-parlour-sector-a-vidya-nagar-bhopal-349805/Home',
    'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-vidya-nagar-bhopal-vidya-nagar-bhopal-beauty-parlour-sector-a-vidya-nagar-bhopal-349805/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Naturals Salon (Arera Colony)',
    'naturals-salon-arera-colony-bhopal',
    'personal_care',
    'Beauty Salon',
    'No. E/2/71, 1st Floor, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.2189381,
    77.4346748,
    '+91-755-2466271',
    'https://salons.naturals.in/naturals-salon-beauty-salons-arera-colony-bhopal-323956/Home',
    'https://salons.naturals.in/naturals-salon-beauty-salons-arera-colony-bhopal-323956/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Toni & Guy (Arera Colony)',
    'toni-and-guy-arera-colony-bhopal',
    'personal_care',
    'Hair & Beauty Salon',
    'First Floor, E-4/30, Manjeet Collection Building, 10 No. Stop, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.214432,
    77.432557,
    '+91-755-4233355',
    'https://toniandguy.com/pages/bhopal',
    'https://toniandguy.com/pages/bhopal',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Nikky Bawa Medi Salon (Lalghati)',
    'nikky-bawa-medi-salon-lalghati-bhopal',
    'personal_care',
    'Beauty Salon & Medi Spa',
    '2nd Floor, Alark Square, Airport Road, Lalghati, Bhopal, Madhya Pradesh 462030',
    'Lalghati',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-98935-44778',
    'https://nikkybawamedisalon.in/',
    'https://nikkybawamedisalon.in/contact-us/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 4: GYMS & FITNESS CENTRES (3) -> category = 'personal_care'
  -- ---------------------------------------------------------------------------
  (
    'Flesh Fitness Club (MP Nagar)',
    'flesh-fitness-club-mp-nagar-bhopal',
    'personal_care',
    'Gym & Fitness Centre',
    'B63B, Sector B, Kasturba Nagar, Habibganj (Near Chetak Bridge, MP Nagar), Bhopal, Madhya Pradesh 462023',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-76976-54911',
    'https://ffcbhopal.fit/',
    'https://ffcbhopal.fit/#mpnagar',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Gold''s Gym (Rohit Nagar)',
    'golds-gym-rohit-nagar-bhopal',
    'personal_care',
    'Gym & Fitness Centre',
    'Level-5, Virasha STC, Above Barbeque Nation, Bawadiya Kalan Main Road, Opposite Mahindra Petrol Pump, Rohit Nagar, Bhopal, Madhya Pradesh 462026',
    'Rohit Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '0755-4909164',
    'https://goldsgym.in/our-gyms/gold-s-gym-bhopal-virasha-stc/',
    'https://goldsgym.in/our-gyms/gold-s-gym-bhopal-virasha-stc/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'The Arera Club (Gymnasium)',
    'the-arera-club-tulsi-nagar-bhopal',
    'personal_care',
    'Fitness Club & Gymnasium',
    'Opposite Mayur Park, Tulsi Nagar, Link Road No. 1, Bhopal, Madhya Pradesh 462003',
    'Tulsi Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '0755-2557294',
    'https://www.areraclub.org/',
    'https://www.areraclub.org/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 5: OPTICAL STORES (6) -> category = 'personal_care'
  -- ---------------------------------------------------------------------------
  (
    'Lenskart — MP Nagar Zone 2',
    'lenskart-mp-nagar-zone-2-bhopal',
    'personal_care',
    'Optical Store & Eye Care',
    'Plot No. 75, Zone 2, Raymond Showroom Lane, In Front of Domino''s Pizza, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    23.2319476,
    77.4355671,
    '+91-74288-90206',
    'https://www.lenskart.com/stores/optometrist-sunglasses-mp-nagar-bhopal-61188/home',
    'https://www.lenskart.com/stores/optometrist-sunglasses-mp-nagar-bhopal-61188/home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Lenskart — DB Mall (MP Nagar)',
    'lenskart-db-mall-mp-nagar-bhopal',
    'personal_care',
    'Optical Store & Eye Care',
    'Shop No. S1 C, Second Floor, DB Mall, Arera Hills, Maharana Pratap Nagar, Besides Crossword and Hamleys, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    23.23256,
    77.43019,
    '+91-74288-91307',
    'https://www.lenskart.com/stores/optometrist-sunglasses-maharana-pratap-nagar-bhopal-61031/home',
    'https://www.lenskart.com/stores/optometrist-sunglasses-maharana-pratap-nagar-bhopal-61031/home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Lenskart — Bittan Market',
    'lenskart-bittan-market-arera-colony-bhopal',
    'personal_care',
    'Optical Store & Eye Care',
    'Shop No. E5/3, Bittan Market, Arera Colony, Habib Gunj Chowk, In Front of Habib Gunj Police Station, Bhopal, Madhya Pradesh 462016',
    'Bittan Market',
    NULL,
    'Bhopal',
    23.216163,
    77.426853,
    '+91-80423-00935',
    'https://www.lenskart.com/stores/lenskart-com-bittan-market-bhopal-optometrists-arera-colony-bhopal-74121/home',
    'https://www.lenskart.com/stores/lenskart-com-bittan-market-bhopal-optometrists-arera-colony-bhopal-74121/home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Lenskart — Kohefiza',
    'lenskart-kohefiza-bhopal',
    'personal_care',
    'Optical Store & Eye Care',
    'Shop No. 3 & 4, Sai Mehandi Apartment, Kohefiza Main Road, Adjacent to Reliance Smart, Bhopal, Madhya Pradesh 462001',
    'Kohefiza',
    NULL,
    'Bhopal',
    23.266224,
    77.379553,
    '+91-89294-40490',
    'https://www.lenskart.com/stores/lenskart-com-kohefiza-kohefiza-bhopal-466778/home',
    'https://www.lenskart.com/stores/lenskart-com-kohefiza-kohefiza-bhopal-466778/home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Titan Eye+ — New Market',
    'titan-eye-plus-new-market-bhopal',
    'personal_care',
    'Optical Store & Eye Care',
    'Shop No. 6, Malviya Nagar, Near World of Titan, Rajbhawan Road, New Market, Bhopal, Madhya Pradesh 462003',
    'New Market',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    'https://www.titaneyeplus.com/stores/india/madhya-pradesh/bhopal/titan-eye-malviya-nagar',
    'https://www.titaneyeplus.com/stores/india/madhya-pradesh/bhopal/titan-eye-malviya-nagar',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'The Optical Planet — Bittan Market',
    'the-optical-planet-bittan-market-bhopal',
    'personal_care',
    'Optical Store & Eye Care',
    'E-5/16, Raksha Tower, Opposite Habibganj Police Station, Bittan Market, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Bittan Market',
    NULL,
    'Bhopal',
    23.2173241,
    77.4250418,
    '+91-88786-22343',
    'https://theopticalplanet.com/',
    'https://theopticalplanet.com/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 6: COMPUTER & MOBILE REPAIR / AUTHORIZED SERVICE (7) -> category = 'home_services'
  -- ---------------------------------------------------------------------------
  (
    'My Computers',
    'my-computers-mp-nagar-zone-1-bhopal',
    'home_services',
    'Computer & Laptop Repair',
    '13A, Ground Floor, Corner Shoppe, In Front of Ceat Tyre, Near Jyoti Cinema Square, Zone-I, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462023',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-99774-48806',
    'https://mycomputers.in/',
    'https://mycomputers.in/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Repair Junction',
    'repair-junction-new-market-bhopal',
    'home_services',
    'Computer & Laptop Repair',
    'Plot No. 10, In Front of TT Nagar Thana, New Market, Bhopal, Madhya Pradesh 462003',
    'New Market',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-92000-50500',
    'https://repairjunction.in/',
    'https://repairjunction.in/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'S A Venture — Samsung Authorized Service Center',
    'sa-venture-samsung-authorized-service-arera-colony-bhopal',
    'home_services',
    'Mobile & Device Repair',
    'Shop No. E-4/178, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.215275,
    77.4348566,
    '+91-90090-08146',
    'https://servicecenter.samsungdigitalservicecenter.com/authorised-samsung-service-center-s-a-venture-mobile-phone-repair-shop-arera-colony-bhopal-237623/Home',
    'https://servicecenter.samsungdigitalservicecenter.com/authorised-samsung-service-center-s-a-venture-mobile-phone-repair-shop-arera-colony-bhopal-237623/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Samsung Experience Store (Bittan Market)',
    'samsung-experience-store-bittan-market-bhopal',
    'home_services',
    'Mobile & Electronics Service',
    'Shop No. 15, Tawa Complex, Bittan Market, Opposite Axis Bank, Bhopal, Madhya Pradesh 462016',
    'Bittan Market',
    NULL,
    'Bhopal',
    23.2156101,
    77.4312501,
    '+91-82911-48816',
    'https://www.samsungexclusivestores.in/samsung-experience-store-bittan-market-mobile-phone-shop-bittan-market-bhopal-79094/Home',
    'https://www.samsungexclusivestores.in/samsung-experience-store-bittan-market-mobile-phone-shop-bittan-market-bhopal-79094/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Samsung Experience Store (MP Nagar)',
    'samsung-experience-store-mp-nagar-bhopal',
    'home_services',
    'Mobile & Electronics Service',
    'Plot No. 162, G/1, Ashirwad Complex, Zone-I, MP Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    23.2358601,
    77.433801,
    '+91-82919-00683',
    'https://www.samsungexclusivestores.in/samsung-experience-store-mp-nagar-mobile-phone-shop-mp-nagar-bhopal-79402/Home',
    'https://www.samsungexclusivestores.in/samsung-experience-store-mp-nagar-mobile-phone-shop-mp-nagar-bhopal-79402/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'iVenus — Apple Authorised Reseller (Vidya Nagar)',
    'ivenus-apple-authorised-service-vidya-nagar-bhopal',
    'home_services',
    'Mobile & Laptop Authorized Service',
    '121 & 129, Sector-B, Vidya Nagar, Opposite Barkatullah University, Hoshangabad Road, Bhopal, Madhya Pradesh 462026',
    'Vidya Nagar',
    NULL,
    'Bhopal',
    23.1958042,
    77.4491073,
    '+91-70660-44464',
    'https://ivenus.in/stores/apple-authorised-reseller-vidyanagar-bhopal',
    'https://ivenus.in/stores/apple-authorised-reseller-vidyanagar-bhopal',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'iVenus — Apple Authorised Reseller (TT Nagar / New Market)',
    'ivenus-apple-authorised-reseller-tt-nagar-bhopal',
    'home_services',
    'Mobile & Laptop Authorized Service',
    'Shop No. C-18, Ground Floor, Block C, Srishti CBD, Gammon Mall, Building No. 3, South T.T. Nagar, New Market, Bhopal, Madhya Pradesh 462003',
    'TT Nagar',
    NULL,
    'Bhopal',
    23.2330188,
    77.4042863,
    '+91-92230-05280',
    'https://ivenus.in/stores/apple-authorised-reseller-new-market-bhopal',
    'https://ivenus.in/stores/apple-authorised-reseller-new-market-bhopal',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 7: AUTOMOBILE SERVICE CENTRES (5) -> category = 'automotive'
  -- ---------------------------------------------------------------------------
  (
    'C I Hyundai (Koh-e-Fiza / Lalghati)',
    'ci-hyundai-service-lalghati-bhopal',
    'automotive',
    'Car Service Centre',
    'B-1, Koh-e-Fiza, Main Road BDA Colony, Near Sanghi Bajaj, Lalghati, Bhopal, Madhya Pradesh 462030',
    'Kohefiza',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-77250-18705',
    'https://cihyundai.in/',
    'https://cigroupindia.com/contact-us.html',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Surjeet Hyundai (Chunabhatti / Kolar Road)',
    'surjeet-hyundai-service-kolar-road-bhopal',
    'automotive',
    'Car Service Centre',
    '26-27, Amaltas Colony, Chunabhatti Square, Near Shahpura, Kolar Road, Bhopal, Madhya Pradesh 462016',
    'Kolar Road',
    NULL,
    'Bhopal',
    23.199619,
    77.4167674,
    NULL,
    NULL,
    'https://www.cardekho.com/hyundai/bhopal/cardealers/surjeet-hyundaichuna-bhatti-188772.htm',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Varenyam Motor Car — Tata Motors (Lalghati)',
    'varenyam-motor-car-tata-service-lalghati-bhopal',
    'automotive',
    'Car Service Centre',
    'Ward No. 04, Indore Road, Halalpura, Huzur, Lalghati, Bhopal, Madhya Pradesh 462030',
    'Lalghati',
    '4',
    'Bhopal',
    23.273279,
    77.3650785,
    '+91-91672-52886',
    'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-lalghati-car-dealer-lalghati-bhopal-423415/Home',
    'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-lalghati-car-dealer-lalghati-bhopal-423415/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Varenyam Motor Car — Tata Motors (JK Road)',
    'varenyam-motor-car-tata-jk-road-bhopal',
    'automotive',
    'Car Service Centre',
    'No. 56/57, Govindpura Industrial Area, JK Road, Bhopal, Madhya Pradesh 462023',
    'JK Road',
    NULL,
    'Bhopal',
    23.2590401,
    77.4568801,
    '+91-75060-06519',
    'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-jk-road-car-dealer-jk-road-bhopal-78371/Home',
    'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-jk-road-car-dealer-jk-road-bhopal-78371/Home',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'BGS Honda — Two-Wheeler Service (Kolar Road)',
    'bgs-honda-kolar-road-bhopal',
    'automotive',
    'Two-Wheeler Service Centre',
    'Opposite Rose Marry School, Banjari Square, Kolar Road, Bhopal, Madhya Pradesh',
    'Kolar Road',
    NULL,
    'Bhopal',
    23.1781697,
    77.4006004,
    '0755-4038111',
    'https://www.bgshonda.com/',
    'https://www.bgshonda.com/contact-us/',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 8: TAILORS & LOCAL SERVICES (6) -> category = 'home_services'
  -- ---------------------------------------------------------------------------
  (
    'The Raymond Shop & Made to Measure (Arera Colony)',
    'the-raymond-shop-arera-colony-bhopal',
    'home_services',
    'Bespoke Tailor & Menswear',
    'No. 105, Ground Floor, Vandematram Square, Near ICICI Bank, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    23.2143768,
    77.4317844,
    '080-44939248',
    'https://www.promanage.biz/raymond-limited/clothing-shop-in-arera-colony-bhopal-11739999-profile',
    'https://www.promanage.biz/raymond-limited/clothing-shop-in-arera-colony-bhopal-11739999-profile',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'The Raymond Shop (Kolar Road)',
    'the-raymond-shop-kolar-road-bhopal',
    'home_services',
    'Bespoke Tailor & Menswear',
    'Drishti Plaza, Ground Floor, Mandakini, Kolar Road, Sarvdharm Colony, Opposite Ultimate Arcade, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    23.1854927,
    77.4175607,
    '080-44939067',
    'https://www.promanage.biz/raymond-limited/clothing-shop-in-kolar-rd-bhopal-11498320-profile',
    'https://www.promanage.biz/raymond-limited/clothing-shop-in-kolar-rd-bhopal-11498320-profile',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Cleanzit Dry Cleaning & Laundry (Gulmohar)',
    'cleanzit-dry-cleaning-gulmohar-bhopal',
    'home_services',
    'Dry Cleaning & Laundry Service',
    '108, Doorsanchar Nagar, Near Hotel Radisson, Gulmohar, Bhopal, Madhya Pradesh 462039',
    'Gulmohar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-77778-18187',
    'https://www.cleanzit.co.in/',
    'https://www.cleanzit.co.in/stores.html#outlet-gulmohar',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Cleanzit Dry Cleaning & Laundry (Kolar Road)',
    'cleanzit-dry-cleaning-kolar-road-bhopal',
    'home_services',
    'Dry Cleaning & Laundry Service',
    'Shop No. GF-04, Shiv Sai Plaza, Danish Square, Kolar Road, Bhopal, Madhya Pradesh',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-77778-18187',
    'https://www.cleanzit.co.in/',
    'https://www.cleanzit.co.in/stores.html#outlet-kolar',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Cleanzit Dry Cleaning & Laundry (Shahpura)',
    'cleanzit-dry-cleaning-shahpura-bhopal',
    'home_services',
    'Dry Cleaning & Laundry Service',
    'Shop No. 5, Aashiyana Aangan, Thana Road, Near Shahpura, Bhopal, Madhya Pradesh',
    'Shahpura',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-77778-18187',
    'https://www.cleanzit.co.in/',
    'https://www.cleanzit.co.in/stores.html#outlet-shahpura',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'IFB Point (MP Nagar)',
    'ifb-point-mp-nagar-bhopal',
    'home_services',
    'Home Appliance Sales & Service',
    '132-B, Ground Floor, Zone-1, MP Nagar, Bhopal, Madhya Pradesh 462023',
    'MP Nagar',
    NULL,
    'Bhopal',
    23.23416,
    77.43417,
    '+91-93408-56440',
    'https://www.ifbappliances.com/storelocator/madhya-pradesh/bhopal/ifb-point-1011756',
    'https://www.ifbappliances.com/storelocator/madhya-pradesh/bhopal/ifb-point-1011756',
    DATE '2026-12-03',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  );

-- 3. Schema-adaptive duplicate-safe insert (never updates or overwrites existing rows)
DO $$
DECLARE
  v_has_public_phone        boolean;
  v_has_phone               boolean;
  v_has_verification_status boolean;
  v_has_is_demo             boolean;
  v_has_is_active           boolean;
  v_phone_col               text;
  v_cols                    text := 'name, slug, category, subcategory, address, locality, ward, city, lat, lng, website, source_url, data_collected_at, data_source, status, booking_enabled';
  v_selects                 text := 'c.name, c.slug, c.category, c.subcategory, c.address, c.locality, c.ward, c.city, c.lat, c.lng, c.website, c.source_url, c.data_collected_at, c.data_source, ''unverified'', false';
  v_inserted_count          integer := 0;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'public_phone'
  ) INTO v_has_public_phone;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'phone'
  ) INTO v_has_phone;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'verification_status'
  ) INTO v_has_verification_status;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'is_demo'
  ) INTO v_has_is_demo;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'is_active'
  ) INTO v_has_is_active;

  IF v_has_public_phone THEN
    v_phone_col := 'public_phone';
  ELSIF v_has_phone THEN
    v_phone_col := 'phone';
  ELSE
    v_phone_col := NULL;
  END IF;

  IF v_phone_col IS NOT NULL THEN
    v_cols := v_cols || ', ' || quote_ident(v_phone_col);
    v_selects := v_selects || ', c.public_phone';
  END IF;

  IF v_has_verification_status THEN
    v_cols := v_cols || ', verification_status';
    v_selects := v_selects || ', ''unverified''';
  END IF;

  IF v_has_is_demo THEN
    v_cols := v_cols || ', is_demo';
    v_selects := v_selects || ', false';
  END IF;

  IF v_has_is_active THEN
    v_cols := v_cols || ', is_active';
    v_selects := v_selects || ', true';
  END IF;

  EXECUTE format(
    $sql$
      INSERT INTO public.businesses (%s)
      SELECT %s
      FROM _smartq_bhopal_onboarding_candidates c
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.businesses b
        WHERE
          -- 1. Exact slug match
          lower(trim(COALESCE(b.slug, ''))) = lower(trim(c.slug))
          -- 2. Exact normalized business name + matching/compatible locality
          OR (
            regexp_replace(lower(regexp_replace(trim(COALESCE(b.name, '')), '&', ' and ', 'g')), '[^a-z0-9]+', '', 'g')
              = regexp_replace(lower(regexp_replace(trim(c.name), '&', ' and ', 'g')), '[^a-z0-9]+', '', 'g')
            AND (
              COALESCE(trim(b.locality), '') = ''
              OR regexp_replace(lower(trim(b.locality)), '[^a-z0-9]+', '', 'g')
                   = regexp_replace(lower(trim(c.locality)), '[^a-z0-9]+', '', 'g')
              OR lower(COALESCE(b.address, '')) LIKE '%%' || lower(trim(c.locality)) || '%%'
            )
          )
          -- 3. Normalized brand base name (stripping trailing "(Locality)" or "— Locality" labels) + same locality
          --    (catches existing OSM rows like "Bansal Hospital" or "Toni & Guy" in the same locality
          --     without collapsing distinct multi-branch entries like Zone 2 vs DB Mall)
          OR (
            length(
              regexp_replace(
                lower(regexp_replace(regexp_replace(trim(COALESCE(b.name, '')), '[[:space:]]*(?:\([^)]*\)|—.*|- .*)$', ''), '&', ' and ', 'g')),
                '[^a-z0-9]+', '', 'g'
              )
            ) >= 5
            AND regexp_replace(
              lower(regexp_replace(regexp_replace(trim(COALESCE(b.name, '')), '[[:space:]]*(?:\([^)]*\)|—.*|- .*)$', ''), '&', ' and ', 'g')),
              '[^a-z0-9]+', '', 'g'
            ) = regexp_replace(
              lower(regexp_replace(regexp_replace(trim(c.name), '[[:space:]]*(?:\([^)]*\)|—.*|- .*)$', ''), '&', ' and ', 'g')),
              '[^a-z0-9]+', '', 'g'
            )
            AND (
              regexp_replace(lower(trim(COALESCE(b.locality, ''))), '[^a-z0-9]+', '', 'g')
                = regexp_replace(lower(trim(c.locality)), '[^a-z0-9]+', '', 'g')
              OR lower(COALESCE(b.address, '')) LIKE '%%' || lower(trim(c.locality)) || '%%'
            )
            AND (
              b.address IS NULL
              OR length(trim(b.address)) < 8
              OR regexp_replace(lower(trim(b.address)), '[^a-z0-9]+', '', 'g')
                   = regexp_replace(lower(trim(c.address)), '[^a-z0-9]+', '', 'g')
              OR (
                NOT (lower(COALESCE(b.address, '')) LIKE '%%db mall%%' AND lower(c.address) NOT LIKE '%%db mall%%')
                AND NOT (lower(c.address) LIKE '%%db mall%%' AND lower(COALESCE(b.address, '')) NOT LIKE '%%db mall%%')
                AND NOT (
                  lower(COALESCE(b.address, '')) ~ 'zone[- ]*(?:1|i)(?:[^a-z0-9]|$)'
                  AND lower(c.address) ~ 'zone[- ]*(?:2|ii)(?:[^a-z0-9]|$)'
                )
                AND NOT (
                  lower(COALESCE(b.address, '')) ~ 'zone[- ]*(?:2|ii)(?:[^a-z0-9]|$)'
                  AND lower(c.address) ~ 'zone[- ]*(?:1|i)(?:[^a-z0-9]|$)'
                )
              )
            )
          )
          -- 4. Exact normalized street address + matching base name
          OR (
            length(regexp_replace(lower(trim(COALESCE(b.address, ''))), '[^a-z0-9]+', '', 'g')) >= 18
            AND regexp_replace(lower(trim(b.address)), '[^a-z0-9]+', '', 'g')
                  = regexp_replace(lower(trim(c.address)), '[^a-z0-9]+', '', 'g')
            AND regexp_replace(lower(trim(COALESCE(b.name, ''))), '[^a-z0-9]+', '', 'g')
                  = regexp_replace(lower(trim(c.name)), '[^a-z0-9]+', '', 'g')
          )
      )
      ON CONFLICT (slug) DO NOTHING
    $sql$,
    v_cols,
    v_selects
  );

  GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
  RAISE NOTICE 'SmartQ Bhopal Real Business Onboarding complete: inserted % new unverified directory listings (duplicates automatically skipped).', v_inserted_count;
END $$;

COMMIT;
