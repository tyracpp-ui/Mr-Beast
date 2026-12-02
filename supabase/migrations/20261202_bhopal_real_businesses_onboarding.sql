-- =============================================================================
-- SMARTQ 2.0 — BHOPAL REAL BUSINESS DATA ONBOARDING (50 PUBLICLY LISTED SHOPS)
-- Migration: 20261202_bhopal_real_businesses_onboarding.sql
-- =============================================================================
-- PURPOSE:
--   Safely onboard 50 genuine, publicly listed Bhopal businesses collected from
--   verifiable public directories and official business websites on 2026-12-02.
--
-- GUARANTEES & SAFETY GUARDRAILS:
--   1. 100% NON-DESTRUCTIVE: Zero DELETE, TRUNCATE, DROP, or UPDATE on existing
--      businesses, owner_id assignments, IDs, services, counters, or queues.
--   2. 100% IDEMPOTENT: Re-running never creates duplicate businesses.
--   3. DUPLICATE PROTECTION: Checks slug, normalized name + locality, normalized
--      base brand name + locality (when branches do not conflict), and normalized
--      full street address against ALL existing rows in public.businesses
--      (including the existing 1,244 OSM listings, verified partners, and demos).
--   4. SECURITY BY DEFAULT: Every imported row is inserted strictly as:
--        - status = 'unverified'
--        - verification_status = 'unverified'
--        - booking_enabled = false
--        - owner_id = NULL
--        - is_demo = false
--        - data_source = 'bhopal_public_directory_2026'
--   5. ZERO FABRICATED DATA: Unavailable phone numbers, websites, wards, or
--      street-level lat/lng remain NULL. Zero fake services, counters, staff,
--      products, reviews, or queue tokens are created.
--   6. COMPATIBLE WITH RLS & TRIGGERS: Preserves all existing RLS policies and
--      complies with public.guard_osm_business_safety().
-- =============================================================================

BEGIN;

-- 1. Non-destructive additive attribution columns (only if missing)
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS data_collected_at date;

-- 2. Stage the 50 verified public Bhopal business candidates in a transaction-scoped
--    temporary table so duplicate filtering and schema adaptation execute cleanly.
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
  data_collected_at  date NOT NULL DEFAULT DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-755-4086000',
    'https://bansalhospital.com',
    'https://bansalhospital.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '0755-2995586',
    'https://ashaniketanhospital.in',
    'https://ashaniketanhospital.in',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-755-4040000',
    'https://www.narmadahealthgroup.com',
    'https://www.narmadahealthgroup.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-74708-98928',
    'https://bhopalmultispecialityhospital.com',
    'https://bhopalmultispecialityhospital.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '0755-4009548',
    'https://suditihospital.com',
    'https://suditihospital.com',
    DATE '2026-12-02',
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
    'https://chahakhospital.org',
    'https://chahakhospital.org',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '0755-4848724',
    'https://rudrakshahospitals.com',
    'https://rudrakshahospitals.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 2: DENTAL CLINICS & DIAGNOSTICS (7) -> category = 'healthcare'
  -- ---------------------------------------------------------------------------
  (
    'Smile Avenue Dental Clinic',
    'smile-avenue-dental-clinic-mp-nagar-bhopal',
    'healthcare',
    'Dental Clinic',
    'Plot No. 16, Zone-I, Near Chetak Bridge, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    'https://smileavenues.com',
    'https://smileavenues.com',
    DATE '2026-12-02',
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
    'E-4/205, Main Road 3, Near Flower Market, E-4, Arera Colony, Bhopal, Madhya Pradesh',
    'Arera Colony',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-92007-00750',
    'https://smile-gallery.com',
    'https://smile-gallery.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-94074-43022',
    'https://drjainsdental.com',
    'https://drjainsdental.com',
    DATE '2026-12-02',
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
    '1, New Market, TT Nagar, Bhopal, Madhya Pradesh',
    'New Market',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-94250-07478',
    'https://prasaddentalclinic.com',
    'https://prasaddentalclinic.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-8037117842',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/',
    'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-89889-80606',
    'https://redcliffelabs.com',
    'https://redcliffelabs.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Crystal Pathology Lab',
    'crystal-pathology-lab-tt-nagar-bhopal',
    'healthcare',
    'Diagnostic Centre & Pathology Lab',
    '39, Near Apex Bank, T.T. Nagar, Bhopal, Madhya Pradesh 462003',
    'TT Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    NULL,
    'https://medifee.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-84012-19944',
    'https://salons.lakmesalon.in/',
    'https://salons.lakmesalon.in/',
    DATE '2026-12-02',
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
    'No. E/2/71, 1st Floor, Above IndusInd Bank, Arera Colony, Bhopal, Madhya Pradesh',
    'Arera Colony',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    'https://www.naturalsincare.com',
    'https://www.naturalsincare.com',
    DATE '2026-12-02',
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
    'First Floor, Manjeet Collection Building, E-4/30, 10 No. Stop, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-755-4233355',
    'https://toniandguy.com/',
    'https://toniandguy.com/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Jawed Habib Hair & Beauty (Kolar Road)',
    'jawed-habib-kolar-road-bhopal',
    'personal_care',
    'Hair & Beauty Salon',
    'Shop No. 10, Earning Point, Mandakini Chouraha, Kolar Road, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-755-3178075',
    'https://jawedhabib.com/',
    'https://jawedhabib.com/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Jawed Habib Hair & Beauty (MP Nagar)',
    'jawed-habib-mp-nagar-bhopal',
    'personal_care',
    'Hair & Beauty Salon',
    'Plot No. 190, First Floor, Hansa Complex, Zone 1, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-97137-44888',
    'https://jawedhabib.com/',
    'https://jawedhabib.com/',
    DATE '2026-12-02',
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
    '2nd Floor, Alark Square, Airport Road, Lalghati, Bhopal, Madhya Pradesh',
    'Lalghati',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-98935-44778',
    'https://nikkybawamedisalon.in',
    'https://nikkybawamedisalon.in',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 4: GYMS & FITNESS CENTRES (6) -> category = 'personal_care'
  -- ---------------------------------------------------------------------------
  (
    'Flesh Fitness Club (MP Nagar)',
    'flesh-fitness-club-mp-nagar-bhopal',
    'personal_care',
    'Gym & Fitness Centre',
    '62-B, Kasturba Nagar, Chetak Bridge, Sector B, MP Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-76976-54911',
    'https://ffcbhopal.fit/',
    'https://ffcbhopal.fit/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Anytime Fitness (Bittan Market)',
    'anytime-fitness-bittan-market-bhopal',
    'personal_care',
    'Gym & Fitness Centre',
    'Plot Number M-10, Seventh Floor, Commercial Complex, Shyam Nagar, Bittan Market, Bhopal, Madhya Pradesh 462022',
    'Bittan Market',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-79740-50069',
    'https://www.anytimefitness.co.in',
    'https://www.anytimefitness.co.in',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Gold''s Gym (Shivaji Nagar)',
    'golds-gym-shivaji-nagar-bhopal',
    'personal_care',
    'Gym & Fitness Centre',
    '2nd and Top Floor, Mahadev Commercial Complex, Link Road 1 (Opposite Board Office), Shivaji Nagar, Bhopal, Madhya Pradesh 462016',
    'Shivaji Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-91091-12355',
    'https://goldsgym.in/',
    'https://goldsgym.in/',
    DATE '2026-12-02',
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
    'https://goldsgym.in/',
    'https://goldsgym.in/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'The Arera Club (Gymnasium)',
    'the-arera-club-gymnasium-arera-colony-bhopal',
    'personal_care',
    'Fitness Club & Gymnasium',
    'Arera Club, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Arera Colony',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '0755-2557294',
    'https://www.areraclub.org/',
    'https://www.areraclub.org/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'The Max Fitness (Kohefiza)',
    'the-max-fitness-kohefiza-bhopal',
    'personal_care',
    'Gym & Fitness Centre',
    'Kohefiza, Bhopal, Madhya Pradesh',
    'Kohefiza',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-79879-22293',
    NULL,
    'https://cgwebs.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-74288-90206',
    'https://www.lenskart.com',
    'https://www.lenskart.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-74288-91307',
    'https://www.lenskart.com',
    'https://www.lenskart.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-80423-00935',
    'https://www.lenskart.com',
    'https://www.lenskart.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-89294-40490',
    'https://www.lenskart.com',
    'https://www.lenskart.com',
    DATE '2026-12-02',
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
    '+91-755-4262356',
    'https://www.titaneyeplus.com',
    'https://www.titaneyeplus.com',
    DATE '2026-12-02',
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
    'E/5, 16 Raksha Towers, Opposite Habibganj Police Station & HP Petrol Pump, Next to Bata Showroom, Bittan Market, Arera Colony, Bhopal, Madhya Pradesh 462016',
    'Bittan Market',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-88786-22343',
    'https://theopticalplanet.com',
    'https://theopticalplanet.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 6: COMPUTER & MOBILE REPAIR (6) -> category = 'home_services'
  -- ---------------------------------------------------------------------------
  (
    'My Computers',
    'my-computers-mp-nagar-zone-1-bhopal',
    'home_services',
    'Computer & Laptop Repair',
    '13A, Ground Floor, Corner Shoppe, In front of Ceat Tyre, Near Jyoti Cinema Square, Zone-I, MP Nagar, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    'http://mycomputers.in/',
    'http://mycomputers.in/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Webinmaker Softtech Pvt. Ltd.',
    'webinmaker-softtech-mp-nagar-zone-1-bhopal',
    'home_services',
    'Computer & Laptop Repair',
    '6/4, MP Nagar Zone-1, Bhopal, Madhya Pradesh 462011',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-99811-10377',
    'https://webinmaker.com',
    'https://webinmaker.com',
    DATE '2026-12-02',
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
    'Plot No. 10, In front of TT Nagar Thana, New Market, Bhopal, Madhya Pradesh 462003',
    'New Market',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-92000-50500',
    'https://repairjunction.in',
    'https://repairjunction.in',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-90090-08146',
    'https://www.samsung.com/in/support/service-centre/',
    'https://www.samsung.com/in/support/service-centre/',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '+91-82911-48816',
    'https://www.samsung.com/in/support/service-centre/',
    'https://www.samsung.com/in/support/service-centre/',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'iVenus — Apple Authorised Service Provider',
    'ivenus-apple-authorised-service-vidya-nagar-bhopal',
    'home_services',
    'Mobile & Laptop Authorized Service',
    'First Floor, 121 & 129, Narmadapuram Rd, Sector - B, Vidya Nagar, Bhopal, Madhya Pradesh 462026',
    'Vidya Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-92255-83898',
    'https://www.ivenus.in',
    'https://www.ivenus.in',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),

  -- ---------------------------------------------------------------------------
  -- GROUP 7: AUTOMOBILE SERVICE CENTRES (6) -> category = 'automotive'
  -- ---------------------------------------------------------------------------
  (
    'Jeewan Motors — Maruti Suzuki Service (MP Nagar)',
    'jeewan-motors-maruti-suzuki-mp-nagar-bhopal',
    'automotive',
    'Car Service Centre',
    '157, M.P. Nagar Zone-II, Near Punjab Sindh Bank, Bhopal, Madhya Pradesh 462023',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-98264-29514',
    'https://www.marutisuzuki.com',
    'https://www.marutisuzuki.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Daga Motors — Maruti Suzuki Service (Kolar Road)',
    'daga-motors-maruti-suzuki-kolar-road-bhopal',
    'automotive',
    'Car Service Centre',
    '4/1, Daga Heights, Near Budhna Mandir, Main Road Kolar Road, Chunabhatti, Bhopal, Madhya Pradesh',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-91099-00303',
    'https://www.marutisuzuki.com',
    'https://www.marutisuzuki.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'C I Hyundai Service (Lalghati)',
    'ci-hyundai-service-lalghati-bhopal',
    'automotive',
    'Car Service Centre',
    'B-1, Lalghati Road, Opposite Collectorate Office, Koh-e-Fiza BDA Colony, Bhopal, Madhya Pradesh 462016',
    'Lalghati',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-94253-01409',
    'https://www.hyundai.com',
    'https://www.hyundai.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Surjeet Hyundai Service (Kolar Road)',
    'surjeet-hyundai-service-kolar-road-bhopal',
    'automotive',
    'Car Service Centre',
    '30-31, Kolar Road, Chunabhatti Square, Amaltas Colony, Bhopal, Madhya Pradesh 462001',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-92008-81313',
    'https://www.hyundai.com',
    'https://www.hyundai.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'Varenyam Motor Car — Tata Motors Service (Lalghati)',
    'varenyam-motor-car-tata-service-lalghati-bhopal',
    'automotive',
    'Car Service Centre',
    'Ward No. 4, Indore Road, Halalpura, Huzur, Lalghati, Bhopal, Madhya Pradesh 462030',
    'Lalghati',
    '4',
    'Bhopal',
    NULL,
    NULL,
    '+91-91672-52886',
    'https://cars.tatamotors.com',
    'https://cars.tatamotors.com',
    DATE '2026-12-02',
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
    'Plot No. 44, Banjari Housing Society, Main Kolar Road, Opposite Rose Marry School, Banjari Square, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '0755-4038111',
    'https://www.bgshonda.com',
    'https://www.bgshonda.com',
    DATE '2026-12-02',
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
    NULL,
    NULL,
    '080-44939248',
    'https://www.myraymond.com',
    'https://www.myraymond.com',
    DATE '2026-12-02',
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
    'Drishti Plaza, Ground Floor, Mandakini, Kolar Road, Sarvdharm Colony, Opposite Vishal Mega Mart, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    'https://www.myraymond.com',
    'https://www.myraymond.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'UClean Laundry & Dry Cleaning (MP Nagar)',
    'uclean-laundry-mp-nagar-bhopal',
    'home_services',
    'Dry Cleaning & Laundry Service',
    'Shop No. 1, Plot Number 162, Modi Heights, Zone-2, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462023',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-92385-76717',
    'https://ucleanlaundry.com',
    'https://ucleanlaundry.com',
    DATE '2026-12-02',
    'bhopal_public_directory_2026',
    'unverified',
    'unverified',
    false,
    false
  ),
  (
    'UClean Laundry & Dry Cleaning (Kolar Road)',
    'uclean-laundry-kolar-road-bhopal',
    'home_services',
    'Dry Cleaning & Laundry Service',
    'Shop No. 4, Lower Ground, Windsor Madhya Building, Near Mandakini Chauraha, Below Indian Overseas Bank, Kolar Road, Bhopal, Madhya Pradesh 462042',
    'Kolar Road',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    '+91-77010-18877',
    'https://ucleanlaundry.com',
    'https://ucleanlaundry.com',
    DATE '2026-12-02',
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
    'https://www.cleanzit.co.in',
    'https://www.cleanzit.co.in',
    DATE '2026-12-02',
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
    '132-B, Ground Floor, Zone-1, MP Nagar, Bhopal, Madhya Pradesh',
    'MP Nagar',
    NULL,
    'Bhopal',
    NULL,
    NULL,
    NULL,
    'https://www.ifbappliances.com',
    'https://www.ifbappliances.com',
    DATE '2026-12-02',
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
