-- =============================================================================
-- SMARTQ 2.0 — BHOPAL REAL BUSINESS ONBOARDING: PRE-IMPORT PREVIEW & POST-IMPORT VERIFICATION
-- File: supabase/verification/20261202_bhopal_onboarding_preview_and_verification.sql
-- =============================================================================
-- READ-ONLY SQL ONLY (zero INSERT / UPDATE / DELETE / ALTER).
--
-- Usage in Supabase SQL Editor:
--   - QUERY 1 (Run BEFORE 20261202_bhopal_real_businesses_onboarding.sql):
--     Previews all 50 Bhopal candidates against existing live `public.businesses`
--     rows (1,244 OSM rows, verified businesses, and demo sandbox listings) and
--     flags exact/normalized duplicates that the migration will skip.
--   - QUERY 2 (Run AFTER 20261202_bhopal_real_businesses_onboarding.sql):
--     Verifies category distribution, strict unverified/non-bookable security
--     defaults, zero owner_id assignments, zero fake services/counters/tokens,
--     and zero duplicate entries.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- QUERY 1: PRE-IMPORT LIVE DUPLICATE PREVIEW (50 Bhopal Candidates vs Live DB)
-- -----------------------------------------------------------------------------
WITH candidates (name, slug, category, subcategory, address, locality, public_phone, website, source_url) AS (
  VALUES
    ('Bansal Hospital', 'bansal-hospital-shahpura-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'C-Sector, Shahpura (Near Shahpura Lake), Bhopal, Madhya Pradesh 462016', 'Shahpura', '+91-755-4086000', 'https://bansalhospital.com', 'https://bansalhospital.com'),
    ('Asha Niketan Hospital', 'asha-niketan-hospital-arera-colony-bhopal', 'healthcare', 'General Hospital', 'E-6, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '0755-2995586', 'https://ashaniketanhospital.in', 'https://ashaniketanhospital.in'),
    ('Narmada Health Group (Narmada Trauma Centre)', 'narmada-trauma-centre-arera-colony-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'E-3/23, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '+91-755-4040000', 'https://www.narmadahealthgroup.com', 'https://www.narmadahealthgroup.com'),
    ('Bhopal Multispeciality Hospital', 'bhopal-multispeciality-hospital-lalghati-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'Airport Road, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', '+91-74708-98928', 'https://bhopalmultispecialityhospital.com', 'https://bhopalmultispecialityhospital.com'),
    ('Suditi Hospital', 'suditi-hospital-lalghati-bhopal', 'healthcare', 'Multi-Specialty Hospital', '6-C, Vijay Nagar, Airport Road, Near Railway Crossing, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', '0755-4009548', 'https://suditihospital.com', 'https://suditihospital.com'),
    ('Chahak General Hospital', 'chahak-general-hospital-kohefiza-bhopal', 'healthcare', 'General Hospital', 'A-197, C Sector, Kohefiza, Opposite Kohefiza Police Chowki, Bhopal, Madhya Pradesh 462001', 'Kohefiza', '+91-70897-57874', 'https://chahakhospital.org', 'https://chahakhospital.org'),
    ('Rudraksha Multispeciality Hospital', 'rudraksha-multispeciality-hospital-kolar-road-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'Plot No. 344-345, 80 Ft Road, Mandakini Housing Society, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', '0755-4848724', 'https://rudrakshahospitals.com', 'https://rudrakshahospitals.com'),
    ('Smile Avenue Dental Clinic', 'smile-avenue-dental-clinic-mp-nagar-bhopal', 'healthcare', 'Dental Clinic', 'Plot No. 16, Zone-I, Near Chetak Bridge, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', NULL, 'https://smileavenues.com', 'https://smileavenues.com'),
    ('Smile Gallery Dental Wellness Centre', 'smile-gallery-dental-wellness-centre-arera-colony-bhopal', 'healthcare', 'Dental Clinic', 'E-4/205, Main Road 3, Near Flower Market, E-4, Arera Colony, Bhopal, Madhya Pradesh', 'Arera Colony', '+91-92007-00750', 'https://smile-gallery.com', 'https://smile-gallery.com'),
    ('Dr. Jain''s Advance Dental Care', 'dr-jains-advance-dental-care-shahpura-bhopal', 'healthcare', 'Dental Clinic', 'C-214, Near Bansal Hospital, Shahpura, Bhopal, Madhya Pradesh', 'Shahpura', '+91-94074-43022', 'https://drjainsdental.com', 'https://drjainsdental.com'),
    ('Prasad Dental Clinic', 'prasad-dental-clinic-new-market-bhopal', 'healthcare', 'Dental Clinic', '1, New Market, TT Nagar, Bhopal, Madhya Pradesh', 'New Market', '+91-94250-07478', 'https://prasaddentalclinic.com', 'https://prasaddentalclinic.com'),
    ('Dr. Lal PathLabs — Patient Service Centre (Arera Colony)', 'dr-lal-pathlabs-arera-colony-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', 'No. E7/MX/159, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '+91-8037117842', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/'),
    ('Redcliffe Labs (Kolar Road)', 'redcliffe-labs-kolar-road-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', 'Shop No. 22-23, Lower Ground Floor, CI Square Mall, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', '+91-89889-80606', 'https://redcliffelabs.com', 'https://redcliffelabs.com'),
    ('Crystal Pathology Lab', 'crystal-pathology-lab-tt-nagar-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', '39, Near Apex Bank, T.T. Nagar, Bhopal, Madhya Pradesh 462003', 'TT Nagar', NULL, NULL, 'https://medifee.com'),
    ('Lakme Salon (10 Number Market)', 'lakme-salon-10-number-market-arera-colony-bhopal', 'personal_care', 'Beauty Salon', 'No. E/3/53, 1st Floor, 10 No. Market, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '+91-84012-19944', 'https://salons.lakmesalon.in/', 'https://salons.lakmesalon.in/'),
    ('Naturals Salon (Arera Colony)', 'naturals-salon-arera-colony-bhopal', 'personal_care', 'Beauty Salon', 'No. E/2/71, 1st Floor, Above IndusInd Bank, Arera Colony, Bhopal, Madhya Pradesh', 'Arera Colony', NULL, 'https://www.naturalsincare.com', 'https://www.naturalsincare.com'),
    ('Toni & Guy (Arera Colony)', 'toni-and-guy-arera-colony-bhopal', 'personal_care', 'Hair & Beauty Salon', 'First Floor, Manjeet Collection Building, E-4/30, 10 No. Stop, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '+91-755-4233355', 'https://toniandguy.com/', 'https://toniandguy.com/'),
    ('Jawed Habib Hair & Beauty (Kolar Road)', 'jawed-habib-kolar-road-bhopal', 'personal_care', 'Hair & Beauty Salon', 'Shop No. 10, Earning Point, Mandakini Chouraha, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', '+91-755-3178075', 'https://jawedhabib.com/', 'https://jawedhabib.com/'),
    ('Jawed Habib Hair & Beauty (MP Nagar)', 'jawed-habib-mp-nagar-bhopal', 'personal_care', 'Hair & Beauty Salon', 'Plot No. 190, First Floor, Hansa Complex, Zone 1, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', '+91-97137-44888', 'https://jawedhabib.com/', 'https://jawedhabib.com/'),
    ('Nikky Bawa Medi Salon (Lalghati)', 'nikky-bawa-medi-salon-lalghati-bhopal', 'personal_care', 'Beauty Salon & Medi Spa', '2nd Floor, Alark Square, Airport Road, Lalghati, Bhopal, Madhya Pradesh', 'Lalghati', '+91-98935-44778', 'https://nikkybawamedisalon.in', 'https://nikkybawamedisalon.in'),
    ('Flesh Fitness Club (MP Nagar)', 'flesh-fitness-club-mp-nagar-bhopal', 'personal_care', 'Gym & Fitness Centre', '62-B, Kasturba Nagar, Chetak Bridge, Sector B, MP Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', '+91-76976-54911', 'https://ffcbhopal.fit/', 'https://ffcbhopal.fit/'),
    ('Anytime Fitness (Bittan Market)', 'anytime-fitness-bittan-market-bhopal', 'personal_care', 'Gym & Fitness Centre', 'Plot Number M-10, Seventh Floor, Commercial Complex, Shyam Nagar, Bittan Market, Bhopal, Madhya Pradesh 462022', 'Bittan Market', '+91-79740-50069', 'https://www.anytimefitness.co.in', 'https://www.anytimefitness.co.in'),
    ('Gold''s Gym (Shivaji Nagar)', 'golds-gym-shivaji-nagar-bhopal', 'personal_care', 'Gym & Fitness Centre', '2nd and Top Floor, Mahadev Commercial Complex, Link Road 1 (Opposite Board Office), Shivaji Nagar, Bhopal, Madhya Pradesh 462016', 'Shivaji Nagar', '+91-91091-12355', 'https://goldsgym.in/', 'https://goldsgym.in/'),
    ('Gold''s Gym (Rohit Nagar)', 'golds-gym-rohit-nagar-bhopal', 'personal_care', 'Gym & Fitness Centre', 'Level-5, Virasha STC, Above Barbeque Nation, Bawadiya Kalan Main Road, Opposite Mahindra Petrol Pump, Rohit Nagar, Bhopal, Madhya Pradesh 462026', 'Rohit Nagar', '0755-4909164', 'https://goldsgym.in/', 'https://goldsgym.in/'),
    ('The Arera Club (Gymnasium)', 'the-arera-club-gymnasium-arera-colony-bhopal', 'personal_care', 'Fitness Club & Gymnasium', 'Arera Club, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '0755-2557294', 'https://www.areraclub.org/', 'https://www.areraclub.org/'),
    ('The Max Fitness (Kohefiza)', 'the-max-fitness-kohefiza-bhopal', 'personal_care', 'Gym & Fitness Centre', 'Kohefiza, Bhopal, Madhya Pradesh', 'Kohefiza', '+91-79879-22293', NULL, 'https://cgwebs.com'),
    ('Lenskart — MP Nagar Zone 2', 'lenskart-mp-nagar-zone-2-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Plot No. 75, Zone 2, Raymond Showroom Lane, In Front of Domino''s Pizza, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', '+91-74288-90206', 'https://www.lenskart.com', 'https://www.lenskart.com'),
    ('Lenskart — DB Mall (MP Nagar)', 'lenskart-db-mall-mp-nagar-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. S1 C, Second Floor, DB Mall, Arera Hills, Maharana Pratap Nagar, Besides Crossword and Hamleys, Bhopal, Madhya Pradesh 462011', 'MP Nagar', '+91-74288-91307', 'https://www.lenskart.com', 'https://www.lenskart.com'),
    ('Lenskart — Bittan Market', 'lenskart-bittan-market-arera-colony-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. E5/3, Bittan Market, Arera Colony, Habib Gunj Chowk, In Front of Habib Gunj Police Station, Bhopal, Madhya Pradesh 462016', 'Bittan Market', '+91-80423-00935', 'https://www.lenskart.com', 'https://www.lenskart.com'),
    ('Lenskart — Kohefiza', 'lenskart-kohefiza-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. 3 & 4, Sai Mehandi Apartment, Kohefiza Main Road, Adjacent to Reliance Smart, Bhopal, Madhya Pradesh 462001', 'Kohefiza', '+91-89294-40490', 'https://www.lenskart.com', 'https://www.lenskart.com'),
    ('Titan Eye+ — New Market', 'titan-eye-plus-new-market-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. 6, Malviya Nagar, Near World of Titan, Rajbhawan Road, New Market, Bhopal, Madhya Pradesh 462003', 'New Market', '+91-755-4262356', 'https://www.titaneyeplus.com', 'https://www.titaneyeplus.com'),
    ('The Optical Planet — Bittan Market', 'the-optical-planet-bittan-market-bhopal', 'personal_care', 'Optical Store & Eye Care', 'E/5, 16 Raksha Towers, Opposite Habibganj Police Station & HP Petrol Pump, Next to Bata Showroom, Bittan Market, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Bittan Market', '+91-88786-22343', 'https://theopticalplanet.com', 'https://theopticalplanet.com'),
    ('My Computers', 'my-computers-mp-nagar-zone-1-bhopal', 'home_services', 'Computer & Laptop Repair', '13A, Ground Floor, Corner Shoppe, In front of Ceat Tyre, Near Jyoti Cinema Square, Zone-I, MP Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', NULL, 'http://mycomputers.in/', 'http://mycomputers.in/'),
    ('Webinmaker Softtech Pvt. Ltd.', 'webinmaker-softtech-mp-nagar-zone-1-bhopal', 'home_services', 'Computer & Laptop Repair', '6/4, MP Nagar Zone-1, Bhopal, Madhya Pradesh 462011', 'MP Nagar', '+91-99811-10377', 'https://webinmaker.com', 'https://webinmaker.com'),
    ('Repair Junction', 'repair-junction-new-market-bhopal', 'home_services', 'Computer & Laptop Repair', 'Plot No. 10, In front of TT Nagar Thana, New Market, Bhopal, Madhya Pradesh 462003', 'New Market', '+91-92000-50500', 'https://repairjunction.in', 'https://repairjunction.in'),
    ('S A Venture — Samsung Authorized Service Center', 'sa-venture-samsung-authorized-service-arera-colony-bhopal', 'home_services', 'Mobile & Device Repair', 'Shop No. E-4/178, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '+91-90090-08146', 'https://www.samsung.com/in/support/service-centre/', 'https://www.samsung.com/in/support/service-centre/'),
    ('Samsung Experience Store (Bittan Market)', 'samsung-experience-store-bittan-market-bhopal', 'home_services', 'Mobile & Electronics Service', 'Shop No. 15, Tawa Complex, Bittan Market, Opposite Axis Bank, Bhopal, Madhya Pradesh 462016', 'Bittan Market', '+91-82911-48816', 'https://www.samsung.com/in/support/service-centre/', 'https://www.samsung.com/in/support/service-centre/'),
    ('iVenus — Apple Authorised Service Provider', 'ivenus-apple-authorised-service-vidya-nagar-bhopal', 'home_services', 'Mobile & Laptop Authorized Service', 'First Floor, 121 & 129, Narmadapuram Rd, Sector - B, Vidya Nagar, Bhopal, Madhya Pradesh 462026', 'Vidya Nagar', '+91-92255-83898', 'https://www.ivenus.in', 'https://www.ivenus.in'),
    ('Jeewan Motors — Maruti Suzuki Service (MP Nagar)', 'jeewan-motors-maruti-suzuki-mp-nagar-bhopal', 'automotive', 'Car Service Centre', '157, M.P. Nagar Zone-II, Near Punjab Sindh Bank, Bhopal, Madhya Pradesh 462023', 'MP Nagar', '+91-98264-29514', 'https://www.marutisuzuki.com', 'https://www.marutisuzuki.com'),
    ('Daga Motors — Maruti Suzuki Service (Kolar Road)', 'daga-motors-maruti-suzuki-kolar-road-bhopal', 'automotive', 'Car Service Centre', '4/1, Daga Heights, Near Budhna Mandir, Main Road Kolar Road, Chunabhatti, Bhopal, Madhya Pradesh', 'Kolar Road', '+91-91099-00303', 'https://www.marutisuzuki.com', 'https://www.marutisuzuki.com'),
    ('C I Hyundai Service (Lalghati)', 'ci-hyundai-service-lalghati-bhopal', 'automotive', 'Car Service Centre', 'B-1, Lalghati Road, Opposite Collectorate Office, Koh-e-Fiza BDA Colony, Bhopal, Madhya Pradesh 462016', 'Lalghati', '+91-94253-01409', 'https://www.hyundai.com', 'https://www.hyundai.com'),
    ('Surjeet Hyundai Service (Kolar Road)', 'surjeet-hyundai-service-kolar-road-bhopal', 'automotive', 'Car Service Centre', '30-31, Kolar Road, Chunabhatti Square, Amaltas Colony, Bhopal, Madhya Pradesh 462001', 'Kolar Road', '+91-92008-81313', 'https://www.hyundai.com', 'https://www.hyundai.com'),
    ('Varenyam Motor Car — Tata Motors Service (Lalghati)', 'varenyam-motor-car-tata-service-lalghati-bhopal', 'automotive', 'Car Service Centre', 'Ward No. 4, Indore Road, Halalpura, Huzur, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', '+91-91672-52886', 'https://cars.tatamotors.com', 'https://cars.tatamotors.com'),
    ('BGS Honda — Two-Wheeler Service (Kolar Road)', 'bgs-honda-kolar-road-bhopal', 'automotive', 'Two-Wheeler Service Centre', 'Plot No. 44, Banjari Housing Society, Main Kolar Road, Opposite Rose Marry School, Banjari Square, Bhopal, Madhya Pradesh 462042', 'Kolar Road', '0755-4038111', 'https://www.bgshonda.com', 'https://www.bgshonda.com'),
    ('The Raymond Shop & Made to Measure (Arera Colony)', 'the-raymond-shop-arera-colony-bhopal', 'home_services', 'Bespoke Tailor & Menswear', 'No. 105, Ground Floor, Vandematram Square, Near ICICI Bank, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', '080-44939248', 'https://www.myraymond.com', 'https://www.myraymond.com'),
    ('The Raymond Shop (Kolar Road)', 'the-raymond-shop-kolar-road-bhopal', 'home_services', 'Bespoke Tailor & Menswear', 'Drishti Plaza, Ground Floor, Mandakini, Kolar Road, Sarvdharm Colony, Opposite Vishal Mega Mart, Bhopal, Madhya Pradesh 462042', 'Kolar Road', NULL, 'https://www.myraymond.com', 'https://www.myraymond.com'),
    ('UClean Laundry & Dry Cleaning (MP Nagar)', 'uclean-laundry-mp-nagar-bhopal', 'home_services', 'Dry Cleaning & Laundry Service', 'Shop No. 1, Plot Number 162, Modi Heights, Zone-2, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462023', 'MP Nagar', '+91-92385-76717', 'https://ucleanlaundry.com', 'https://ucleanlaundry.com'),
    ('UClean Laundry & Dry Cleaning (Kolar Road)', 'uclean-laundry-kolar-road-bhopal', 'home_services', 'Dry Cleaning & Laundry Service', 'Shop No. 4, Lower Ground, Windsor Madhya Building, Near Mandakini Chauraha, Below Indian Overseas Bank, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', '+91-77010-18877', 'https://ucleanlaundry.com', 'https://ucleanlaundry.com'),
    ('Cleanzit Dry Cleaning & Laundry (Gulmohar)', 'cleanzit-dry-cleaning-gulmohar-bhopal', 'home_services', 'Dry Cleaning & Laundry Service', '108, Doorsanchar Nagar, Near Hotel Radisson, Gulmohar, Bhopal, Madhya Pradesh 462039', 'Gulmohar', '+91-77778-18187', 'https://www.cleanzit.co.in', 'https://www.cleanzit.co.in'),
    ('IFB Point (MP Nagar)', 'ifb-point-mp-nagar-bhopal', 'home_services', 'Home Appliance Sales & Service', '132-B, Ground Floor, Zone-1, MP Nagar, Bhopal, Madhya Pradesh', 'MP Nagar', NULL, 'https://www.ifbappliances.com', 'https://www.ifbappliances.com')
)
SELECT
  c.name,
  c.slug,
  c.category,
  c.subcategory,
  c.locality,
  CASE WHEN existing.id IS NULL THEN 'WOULD_INSERT' ELSE 'SKIP_DUPLICATE' END AS preview_action,
  existing.id AS matched_existing_id,
  existing.name AS matched_existing_name,
  existing.status::text AS matched_existing_status,
  existing.data_source AS matched_existing_source
FROM candidates c
LEFT JOIN LATERAL (
  SELECT b.id, b.name, b.status, b.data_source
  FROM public.businesses b
  WHERE
    lower(trim(COALESCE(b.slug, ''))) = lower(trim(c.slug))
    OR (
      regexp_replace(lower(regexp_replace(trim(COALESCE(b.name, '')), '&', ' and ', 'g')), '[^a-z0-9]+', '', 'g')
        = regexp_replace(lower(regexp_replace(trim(c.name), '&', ' and ', 'g')), '[^a-z0-9]+', '', 'g')
      AND (
        COALESCE(trim(b.locality), '') = ''
        OR regexp_replace(lower(trim(b.locality)), '[^a-z0-9]+', '', 'g')
             = regexp_replace(lower(trim(c.locality)), '[^a-z0-9]+', '', 'g')
        OR lower(COALESCE(b.address, '')) LIKE '%' || lower(trim(c.locality)) || '%'
      )
    )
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
        OR lower(COALESCE(b.address, '')) LIKE '%' || lower(trim(c.locality)) || '%'
      )
      AND (
        b.address IS NULL
        OR length(trim(b.address)) < 8
        OR regexp_replace(lower(trim(b.address)), '[^a-z0-9]+', '', 'g')
             = regexp_replace(lower(trim(c.address)), '[^a-z0-9]+', '', 'g')
        OR (
          NOT (lower(COALESCE(b.address, '')) LIKE '%db mall%' AND lower(c.address) NOT LIKE '%db mall%')
          AND NOT (lower(c.address) LIKE '%db mall%' AND lower(COALESCE(b.address, '')) NOT LIKE '%db mall%')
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
    OR (
      length(regexp_replace(lower(trim(COALESCE(b.address, ''))), '[^a-z0-9]+', '', 'g')) >= 18
      AND regexp_replace(lower(trim(b.address)), '[^a-z0-9]+', '', 'g')
            = regexp_replace(lower(trim(c.address)), '[^a-z0-9]+', '', 'g')
      AND regexp_replace(lower(trim(COALESCE(b.name, ''))), '[^a-z0-9]+', '', 'g')
            = regexp_replace(lower(trim(c.name)), '[^a-z0-9]+', '', 'g')
    )
  ORDER BY b.created_at ASC NULLS LAST
  LIMIT 1
) existing ON true
ORDER BY preview_action DESC, c.category, c.subcategory, c.name;

-- -----------------------------------------------------------------------------
-- QUERY 2: POST-IMPORT SECURITY, CATEGORY & DUPLICATE INTEGRITY VERIFICATION
-- -----------------------------------------------------------------------------
WITH imported AS (
  SELECT *
  FROM public.businesses
  WHERE data_source = 'bhopal_public_directory_2026'
),
child_counts AS (
  SELECT
    (SELECT count(*) FROM public.services s JOIN imported i ON i.id = s.business_id) AS fake_services,
    (SELECT count(*) FROM public.counters c JOIN imported i ON i.id = c.business_id) AS fake_counters,
    (SELECT count(*) FROM public.products p JOIN imported i ON i.id = p.business_id) AS fake_products,
    (SELECT count(*) FROM public.queue_tokens qt JOIN imported i ON i.id = qt.business_id) AS fake_tokens,
    (SELECT count(*) FROM public.orders o JOIN imported i ON i.id = o.business_id) AS fake_orders
),
dup_check AS (
  SELECT count(*) AS duplicate_name_locality_groups
  FROM (
    SELECT
      regexp_replace(lower(trim(name)), '[^a-z0-9]+', '', 'g') AS norm_name,
      regexp_replace(lower(trim(COALESCE(locality, ''))), '[^a-z0-9]+', '', 'g') AS norm_loc
    FROM public.businesses
    GROUP BY 1, 2
    HAVING count(*) FILTER (WHERE data_source = 'bhopal_public_directory_2026') >= 1
       AND count(*) > 1
  ) d
),
report_rows AS (
  SELECT
    0 AS sort_group,
    'SUMMARY' AS section,
    count(*)::text AS metric_label,
    format(
      'total_imported=%s | unverified=%s | non_bookable=%s | owner_null=%s | non_demo=%s | has_source_url=%s | with_phone=%s | with_website=%s | with_coords=%s | fake_children=%s | dup_groups=%s',
      count(*),
      count(*) FILTER (WHERE status::text = 'unverified' AND COALESCE(verification_status, '') = 'unverified'),
      count(*) FILTER (WHERE booking_enabled = false),
      count(*) FILTER (WHERE owner_id IS NULL),
      count(*) FILTER (WHERE COALESCE(is_demo, false) = false),
      count(*) FILTER (WHERE source_url IS NOT NULL AND source_url ~ '^https?://'),
      count(*) FILTER (WHERE COALESCE(to_jsonb(imported) ->> 'public_phone', to_jsonb(imported) ->> 'phone', '') <> ''),
      count(*) FILTER (WHERE COALESCE(website, '') <> ''),
      count(*) FILTER (WHERE lat IS NOT NULL AND lng IS NOT NULL),
      (cc.fake_services + cc.fake_counters + cc.fake_products + cc.fake_tokens + cc.fake_orders),
      dc.duplicate_name_locality_groups
    ) AS details,
    CASE
      WHEN count(*) FILTER (WHERE status::text <> 'unverified' OR COALESCE(verification_status, '') <> 'unverified' OR booking_enabled = true OR owner_id IS NOT NULL OR COALESCE(is_demo, false) = true) = 0
       AND (cc.fake_services + cc.fake_counters + cc.fake_products + cc.fake_tokens + cc.fake_orders) = 0
       AND dc.duplicate_name_locality_groups = 0
      THEN 'PASS'
      ELSE 'FAIL'
    END AS audit_result
  FROM imported
  CROSS JOIN child_counts cc
  CROSS JOIN dup_check dc
  GROUP BY cc.fake_services, cc.fake_counters, cc.fake_products, cc.fake_tokens, cc.fake_orders, dc.duplicate_name_locality_groups

  UNION ALL

  SELECT
    1 AS sort_group,
    'CATEGORY_BREAKDOWN' AS section,
    format('%s / %s', category, COALESCE(subcategory, 'N/A')) AS metric_label,
    format(
      'count=%s | with_phone=%s | with_website=%s',
      count(*),
      count(*) FILTER (WHERE COALESCE(to_jsonb(imported) ->> 'public_phone', to_jsonb(imported) ->> 'phone', '') <> ''),
      count(*) FILTER (WHERE COALESCE(website, '') <> '')
    ) AS details,
    'INFO' AS audit_result
  FROM imported
  GROUP BY category, subcategory
)
SELECT section, metric_label, details, audit_result
FROM report_rows
ORDER BY sort_group ASC, metric_label ASC;
