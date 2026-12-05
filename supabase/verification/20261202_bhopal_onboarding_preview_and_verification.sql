-- =============================================================================
-- SMARTQ 2.0 — BHOPAL REAL BUSINESS ONBOARDING: PRE-IMPORT PREVIEW & POST-IMPORT VERIFICATION
-- File: supabase/verification/20261202_bhopal_onboarding_preview_and_verification.sql
-- =============================================================================
-- READ-ONLY SQL ONLY (zero INSERT / UPDATE / DELETE / ALTER).
--
-- Usage in Supabase SQL Editor (copy & run ONE query at a time):
--   - STEP 1 — QUERY 1 (Run BEFORE 20261202_bhopal_real_businesses_onboarding.sql):
--     Independently runnable against the existing `public.businesses` schema
--     (references ONLY guaranteed base columns: id, name, slug, locality,
--     address, status, data_source, created_at). Compares all 48 audited Bhopal
--     candidates against live rows (including existing OSM listings, verified
--     businesses, and demo sandbox records) and preserves branch-specific
--     `source_url` and verified `lat`/`lng` from the candidate staging CTE.
--   - STEP 2 — Run `supabase/migrations/20261202_bhopal_real_businesses_onboarding.sql`.
--   - STEP 3 — QUERY 2 (Run AFTER the onboarding migration):
--     Safely reads optional/newly added columns (`source_url`, `website`,
--     `public_phone`/`phone`, `verification_status`, `is_demo`) via
--     `to_jsonb(imported)` so it never fails with "column does not exist" even
--     if parsed before the migration runs.
-- =============================================================================

-- =============================================================================
-- QUERY 1 (RUN FIRST — BEFORE MIGRATION): PRE-IMPORT LIVE DUPLICATE PREVIEW
-- =============================================================================
WITH candidates (name, slug, category, subcategory, address, locality, lat, lng, public_phone, website, source_url) AS (
  VALUES
    ('Bansal Hospital', 'bansal-hospital-shahpura-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'C-Sector, Shahpura (Near Shahpura Lake), Bhopal, Madhya Pradesh 462016', 'Shahpura', 23.1996039, 77.419916, '+91-755-4086000', 'https://bansalhospital.com', 'https://bansalhospital.com/contact'),
    ('Asha Niketan Hospital', 'asha-niketan-hospital-arera-colony-bhopal', 'healthcare', 'General Hospital', 'E-6, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.2102929, 77.4396715, '0755-2995586', 'https://ashaniketanhospital.in/', 'https://ashaniketanhospital.in/'),
    ('Narmada Health Group (Narmada Trauma Centre)', 'narmada-trauma-centre-arera-colony-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'E-3/23, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.2176951, 77.439246, '0755-4040000', 'https://www.narmadahealthgroup.com/', 'https://www.narmadahealthgroup.com/'),
    ('Bhopal Multispeciality Hospital', 'bhopal-multispeciality-hospital-lalghati-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'Airport Road, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', 23.2791349, 77.3643114, '+91-74708-98928', 'https://bhopalmultispecialityhospital.com/', 'https://bhopalmultispecialityhospital.com/'),
    ('Suditi Hospital', 'suditi-hospital-lalghati-bhopal', 'healthcare', 'Multi-Specialty Hospital', '6-C, Vijay Nagar, Airport Road, Near Railway Crossing, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', 23.2766683, 77.3657897, '0755-4009548', 'https://suditihospital.com/', 'https://suditihospital.com/contact.php'),
    ('Chahak General Hospital', 'chahak-general-hospital-kohefiza-bhopal', 'healthcare', 'General Hospital', 'A-197, C Sector, Kohefiza, Opposite Kohefiza Police Chowki, Bhopal, Madhya Pradesh 462001', 'Kohefiza', NULL, NULL, '+91-70897-57874', 'https://chahakhospital.org/', 'https://chahakhospital.org/contactus'),
    ('Rudraksha Multispeciality Hospital', 'rudraksha-multispeciality-hospital-kolar-road-bhopal', 'healthcare', 'Multi-Specialty Hospital', 'Plot No. 344-345, 80 Ft Road, Mandakini Housing Society, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', 23.1847383, 77.4174755, '0755-4848724', 'https://rudrakshahospitals.com/', 'https://rudrakshahospitals.com/contact/'),
    ('Smile Avenue Dental Clinic', 'smile-avenue-dental-clinic-mp-nagar-bhopal', 'healthcare', 'Dental Clinic', 'Plot No. 16, Chetak Bridge, Zone-I, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', 23.2339485, 77.4346367, '+91-99811-98016', 'https://smileavenues.com/', 'https://smileavenues.com/'),
    ('Smile Gallery Dental Wellness Centre', 'smile-gallery-dental-wellness-centre-arera-colony-bhopal', 'healthcare', 'Dental Clinic', 'E-4/205, Main Road 3, Near Flower Market, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.2141142, 77.4343889, '+91-92007-00750', 'https://smile-gallery.com/', 'https://smile-gallery.com/'),
    ('Dr. Jain''s Advance Dental Care', 'dr-jains-advance-dental-care-shahpura-bhopal', 'healthcare', 'Dental Clinic', 'C-214, Near Bansal Hospital, Shahpura, Bhopal, Madhya Pradesh', 'Shahpura', 23.1988202, 77.417997, '+91-94074-43022', 'https://drjainsdental.com/', 'https://drjainsdental.com/contact-us/'),
    ('Prasad Dental Clinic', 'prasad-dental-clinic-new-market-bhopal', 'healthcare', 'Dental Clinic', '1, New Market, T.T. Nagar, Bhopal, Madhya Pradesh 462003', 'New Market', 23.2341682, 77.4013682, '0755-2554239', 'https://www.prasaddentalclinic.com/', 'https://www.prasaddentalclinic.com/'),
    ('Dr. Lal PathLabs — Patient Service Centre (Arera Colony)', 'dr-lal-pathlabs-arera-colony-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', 'No. E7/MX/159, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.206735, 77.433755, '+91-8037117842', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/Home', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-arera-colony-bhopal-530738/Home'),
    ('Dr. Lal PathLabs — Patient Service Centre (Kolar Road)', 'dr-lal-pathlabs-kolar-road-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', 'Plot No. 6 & 7, Ground and 3rd Floor, Mandakini Housing Society, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', 23.182971, 77.4174101, '+91-8071891611', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-kolar-road-bhopal-289011/Home', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-kolar-road-bhopal-289011/Home'),
    ('Dr. Lal PathLabs — Patient Service Centre (Bittan Market)', 'dr-lal-pathlabs-bittan-market-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', 'Shop 2, Bittan Market, Bhopal, Madhya Pradesh 462001', 'Bittan Market', 23.218044, 77.428338, '+91-8071372093', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-bittan-market-bhopal-290376/Home', 'https://labs.lalpathlabs.com/dr-lal-pathlabs-patient-service-centre-diagnostic-centre-bittan-market-bhopal-290376/Home'),
    ('Redcliffe Labs (Kolar Road)', 'redcliffe-labs-kolar-road-bhopal', 'healthcare', 'Diagnostic Centre & Pathology Lab', 'Shop No. 22-23, Lower Ground Floor, CI Square Mall, Kolar Road, Bhopal, Madhya Pradesh 462042', 'Kolar Road', 23.172179, 77.41741, '079-69285776', 'https://redcliffelabs.com/centre/redcliffe-labs-in-madhya-pradesh-bhopal-kolar-road-19169/Home', 'https://redcliffelabs.com/centre/redcliffe-labs-in-madhya-pradesh-bhopal-kolar-road-19169/Home'),
    ('Lakme Salon (10 Number Market)', 'lakme-salon-10-number-market-arera-colony-bhopal', 'personal_care', 'Beauty Salon', 'No. E/3/53, 1st Floor, 10 No. Market, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.2159119, 77.4361385, '+91-84012-19944', 'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-road-no-10-arera-colony-bhopal-beauty-parlour-arera-colony-bhopal-447944/Home', 'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-road-no-10-arera-colony-bhopal-beauty-parlour-arera-colony-bhopal-447944/Home'),
    ('Lakme Salon (DB City Mall, MP Nagar)', 'lakme-salon-db-city-mall-mp-nagar-bhopal', 'personal_care', 'Beauty Salon', 'No. 27, Lower Ground, DB Mall, Zone-I, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', 23.232615, 77.429836, '+91-88792-47705', 'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-db-city-mall-mp-nagar-bhopal-db-city-mall-mp-nagar-bhopal-beauty-parlour-maharana-pratap-nagar-bhopal-349829/Home', 'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-db-city-mall-mp-nagar-bhopal-db-city-mall-mp-nagar-bhopal-beauty-parlour-maharana-pratap-nagar-bhopal-349829/Home'),
    ('Lakme Salon (Vidya Nagar)', 'lakme-salon-vidya-nagar-bhopal', 'personal_care', 'Beauty Salon', '5 & 1/B, 1st Floor, Near Barkatullah University, Narmadapuram Road, Sector A, Vidya Nagar, Bhopal, Madhya Pradesh 462026', 'Vidya Nagar', 23.1970187, 77.4482012, '+91-88795-33634', 'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-vidya-nagar-bhopal-vidya-nagar-bhopal-beauty-parlour-sector-a-vidya-nagar-bhopal-349805/Home', 'https://salons.lakmesalon.in/lakme-salon-for-him-and-her-in-vidya-nagar-bhopal-vidya-nagar-bhopal-beauty-parlour-sector-a-vidya-nagar-bhopal-349805/Home'),
    ('Naturals Salon (Arera Colony)', 'naturals-salon-arera-colony-bhopal', 'personal_care', 'Beauty Salon', 'No. E/2/71, 1st Floor, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.2189381, 77.4346748, '+91-755-2466271', 'https://salons.naturals.in/naturals-salon-beauty-salons-arera-colony-bhopal-323956/Home', 'https://salons.naturals.in/naturals-salon-beauty-salons-arera-colony-bhopal-323956/Home'),
    ('Toni & Guy (Arera Colony)', 'toni-and-guy-arera-colony-bhopal', 'personal_care', 'Hair & Beauty Salon', 'First Floor, E-4/30, Manjeet Collection Building, 10 No. Stop, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.214432, 77.432557, '+91-755-4233355', 'https://toniandguy.com/pages/bhopal', 'https://toniandguy.com/pages/bhopal'),
    ('Nikky Bawa Medi Salon (Lalghati)', 'nikky-bawa-medi-salon-lalghati-bhopal', 'personal_care', 'Beauty Salon & Medi Spa', '2nd Floor, Alark Square, Airport Road, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', NULL, NULL, '+91-98935-44778', 'https://nikkybawamedisalon.in/', 'https://nikkybawamedisalon.in/contact-us/'),
    ('Flesh Fitness Club (MP Nagar)', 'flesh-fitness-club-mp-nagar-bhopal', 'personal_care', 'Gym & Fitness Centre', 'B63B, Sector B, Kasturba Nagar, Habibganj (Near Chetak Bridge, MP Nagar), Bhopal, Madhya Pradesh 462023', 'MP Nagar', NULL, NULL, '+91-76976-54911', 'https://ffcbhopal.fit/', 'https://ffcbhopal.fit/#mpnagar'),
    ('Gold''s Gym (Rohit Nagar)', 'golds-gym-rohit-nagar-bhopal', 'personal_care', 'Gym & Fitness Centre', 'Level-5, Virasha STC, Above Barbeque Nation, Bawadiya Kalan Main Road, Opposite Mahindra Petrol Pump, Rohit Nagar, Bhopal, Madhya Pradesh 462026', 'Rohit Nagar', NULL, NULL, '0755-4909164', 'https://goldsgym.in/our-gyms/gold-s-gym-bhopal-virasha-stc/', 'https://goldsgym.in/our-gyms/gold-s-gym-bhopal-virasha-stc/'),
    ('The Arera Club (Gymnasium)', 'the-arera-club-tulsi-nagar-bhopal', 'personal_care', 'Fitness Club & Gymnasium', 'Opposite Mayur Park, Tulsi Nagar, Link Road No. 1, Bhopal, Madhya Pradesh 462003', 'Tulsi Nagar', NULL, NULL, '0755-2557294', 'https://www.areraclub.org/', 'https://www.areraclub.org/'),
    ('Lenskart — MP Nagar Zone 2', 'lenskart-mp-nagar-zone-2-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Plot No. 75, Zone 2, Raymond Showroom Lane, In Front of Domino''s Pizza, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', 23.2319476, 77.4355671, '+91-74288-90206', 'https://www.lenskart.com/stores/optometrist-sunglasses-mp-nagar-bhopal-61188/home', 'https://www.lenskart.com/stores/optometrist-sunglasses-mp-nagar-bhopal-61188/home'),
    ('Lenskart — DB Mall (MP Nagar)', 'lenskart-db-mall-mp-nagar-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. S1 C, Second Floor, DB Mall, Arera Hills, Maharana Pratap Nagar, Besides Crossword and Hamleys, Bhopal, Madhya Pradesh 462011', 'MP Nagar', 23.23256, 77.43019, '+91-74288-91307', 'https://www.lenskart.com/stores/optometrist-sunglasses-maharana-pratap-nagar-bhopal-61031/home', 'https://www.lenskart.com/stores/optometrist-sunglasses-maharana-pratap-nagar-bhopal-61031/home'),
    ('Lenskart — Bittan Market', 'lenskart-bittan-market-arera-colony-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. E5/3, Bittan Market, Arera Colony, Habib Gunj Chowk, In Front of Habib Gunj Police Station, Bhopal, Madhya Pradesh 462016', 'Bittan Market', 23.216163, 77.426853, '+91-80423-00935', 'https://www.lenskart.com/stores/lenskart-com-bittan-market-bhopal-optometrists-arera-colony-bhopal-74121/home', 'https://www.lenskart.com/stores/lenskart-com-bittan-market-bhopal-optometrists-arera-colony-bhopal-74121/home'),
    ('Lenskart — Kohefiza', 'lenskart-kohefiza-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. 3 & 4, Sai Mehandi Apartment, Kohefiza Main Road, Adjacent to Reliance Smart, Bhopal, Madhya Pradesh 462001', 'Kohefiza', 23.266224, 77.379553, '+91-89294-40490', 'https://www.lenskart.com/stores/lenskart-com-kohefiza-kohefiza-bhopal-466778/home', 'https://www.lenskart.com/stores/lenskart-com-kohefiza-kohefiza-bhopal-466778/home'),
    ('Titan Eye+ — New Market', 'titan-eye-plus-new-market-bhopal', 'personal_care', 'Optical Store & Eye Care', 'Shop No. 6, Malviya Nagar, Near World of Titan, Rajbhawan Road, New Market, Bhopal, Madhya Pradesh 462003', 'New Market', NULL, NULL, NULL, 'https://www.titaneyeplus.com/stores/india/madhya-pradesh/bhopal/titan-eye-malviya-nagar', 'https://www.titaneyeplus.com/stores/india/madhya-pradesh/bhopal/titan-eye-malviya-nagar'),
    ('The Optical Planet — Bittan Market', 'the-optical-planet-bittan-market-bhopal', 'personal_care', 'Optical Store & Eye Care', 'E-5/16, Raksha Tower, Opposite Habibganj Police Station, Bittan Market, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Bittan Market', 23.2173241, 77.4250418, '+91-88786-22343', 'https://theopticalplanet.com/', 'https://theopticalplanet.com/'),
    ('My Computers', 'my-computers-mp-nagar-zone-1-bhopal', 'home_services', 'Computer & Laptop Repair', '13A, Ground Floor, Corner Shoppe, In Front of Ceat Tyre, Near Jyoti Cinema Square, Zone-I, Maharana Pratap Nagar, Bhopal, Madhya Pradesh 462023', 'MP Nagar', NULL, NULL, '+91-99774-48806', 'https://mycomputers.in/', 'https://mycomputers.in/'),
    ('Repair Junction', 'repair-junction-new-market-bhopal', 'home_services', 'Computer & Laptop Repair', 'Plot No. 10, In Front of TT Nagar Thana, New Market, Bhopal, Madhya Pradesh 462003', 'New Market', NULL, NULL, '+91-92000-50500', 'https://repairjunction.in/', 'https://repairjunction.in/'),
    ('S A Venture — Samsung Authorized Service Center', 'sa-venture-samsung-authorized-service-arera-colony-bhopal', 'home_services', 'Mobile & Device Repair', 'Shop No. E-4/178, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.215275, 77.4348566, '+91-90090-08146', 'https://servicecenter.samsungdigitalservicecenter.com/authorised-samsung-service-center-s-a-venture-mobile-phone-repair-shop-arera-colony-bhopal-237623/Home', 'https://servicecenter.samsungdigitalservicecenter.com/authorised-samsung-service-center-s-a-venture-mobile-phone-repair-shop-arera-colony-bhopal-237623/Home'),
    ('Samsung Experience Store (Bittan Market)', 'samsung-experience-store-bittan-market-bhopal', 'home_services', 'Mobile & Electronics Service', 'Shop No. 15, Tawa Complex, Bittan Market, Opposite Axis Bank, Bhopal, Madhya Pradesh 462016', 'Bittan Market', 23.2156101, 77.4312501, '+91-82911-48816', 'https://www.samsungexclusivestores.in/samsung-experience-store-bittan-market-mobile-phone-shop-bittan-market-bhopal-79094/Home', 'https://www.samsungexclusivestores.in/samsung-experience-store-bittan-market-mobile-phone-shop-bittan-market-bhopal-79094/Home'),
    ('Samsung Experience Store (MP Nagar)', 'samsung-experience-store-mp-nagar-bhopal', 'home_services', 'Mobile & Electronics Service', 'Plot No. 162, G/1, Ashirwad Complex, Zone-I, MP Nagar, Bhopal, Madhya Pradesh 462011', 'MP Nagar', 23.2358601, 77.433801, '+91-82919-00683', 'https://www.samsungexclusivestores.in/samsung-experience-store-mp-nagar-mobile-phone-shop-mp-nagar-bhopal-79402/Home', 'https://www.samsungexclusivestores.in/samsung-experience-store-mp-nagar-mobile-phone-shop-mp-nagar-bhopal-79402/Home'),
    ('iVenus — Apple Authorised Reseller (Vidya Nagar)', 'ivenus-apple-authorised-service-vidya-nagar-bhopal', 'home_services', 'Mobile & Laptop Authorized Service', '121 & 129, Sector-B, Vidya Nagar, Opposite Barkatullah University, Hoshangabad Road, Bhopal, Madhya Pradesh 462026', 'Vidya Nagar', 23.1958042, 77.4491073, '+91-70660-44464', 'https://ivenus.in/stores/apple-authorised-reseller-vidyanagar-bhopal', 'https://ivenus.in/stores/apple-authorised-reseller-vidyanagar-bhopal'),
    ('iVenus — Apple Authorised Reseller (TT Nagar / New Market)', 'ivenus-apple-authorised-reseller-tt-nagar-bhopal', 'home_services', 'Mobile & Laptop Authorized Service', 'Shop No. C-18, Ground Floor, Block C, Srishti CBD, Gammon Mall, Building No. 3, South T.T. Nagar, New Market, Bhopal, Madhya Pradesh 462003', 'TT Nagar', 23.2330188, 77.4042863, '+91-92230-05280', 'https://ivenus.in/stores/apple-authorised-reseller-new-market-bhopal', 'https://ivenus.in/stores/apple-authorised-reseller-new-market-bhopal'),
    ('C I Hyundai (Koh-e-Fiza / Lalghati)', 'ci-hyundai-service-lalghati-bhopal', 'automotive', 'Car Service Centre', 'B-1, Koh-e-Fiza, Main Road BDA Colony, Near Sanghi Bajaj, Lalghati, Bhopal, Madhya Pradesh 462030', 'Kohefiza', NULL, NULL, '+91-77250-18705', 'https://cihyundai.in/', 'https://cigroupindia.com/contact-us.html'),
    ('Surjeet Hyundai (Chunabhatti / Kolar Road)', 'surjeet-hyundai-service-kolar-road-bhopal', 'automotive', 'Car Service Centre', '26-27, Amaltas Colony, Chunabhatti Square, Near Shahpura, Kolar Road, Bhopal, Madhya Pradesh 462016', 'Kolar Road', 23.199619, 77.4167674, NULL, NULL, 'https://www.cardekho.com/hyundai/bhopal/cardealers/surjeet-hyundaichuna-bhatti-188772.htm'),
    ('Varenyam Motor Car — Tata Motors (Lalghati)', 'varenyam-motor-car-tata-service-lalghati-bhopal', 'automotive', 'Car Service Centre', 'Ward No. 04, Indore Road, Halalpura, Huzur, Lalghati, Bhopal, Madhya Pradesh 462030', 'Lalghati', 23.273279, 77.3650785, '+91-91672-52886', 'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-lalghati-car-dealer-lalghati-bhopal-423415/Home', 'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-lalghati-car-dealer-lalghati-bhopal-423415/Home'),
    ('Varenyam Motor Car — Tata Motors (JK Road)', 'varenyam-motor-car-tata-jk-road-bhopal', 'automotive', 'Car Service Centre', 'No. 56/57, Govindpura Industrial Area, JK Road, Bhopal, Madhya Pradesh 462023', 'JK Road', 23.2590401, 77.4568801, '+91-75060-06519', 'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-jk-road-car-dealer-jk-road-bhopal-78371/Home', 'https://dealer-locator.cars.tatamotors.com/tata-motors-cars-showroom-varenyam-motor-car-jk-road-car-dealer-jk-road-bhopal-78371/Home'),
    ('BGS Honda — Two-Wheeler Service (Kolar Road)', 'bgs-honda-kolar-road-bhopal', 'automotive', 'Two-Wheeler Service Centre', 'Opposite Rose Marry School, Banjari Square, Kolar Road, Bhopal, Madhya Pradesh', 'Kolar Road', 23.1781697, 77.4006004, '0755-4038111', 'https://www.bgshonda.com/', 'https://www.bgshonda.com/contact-us/'),
    ('The Raymond Shop & Made to Measure (Arera Colony)', 'the-raymond-shop-arera-colony-bhopal', 'home_services', 'Bespoke Tailor & Menswear', 'No. 105, Ground Floor, Vandematram Square, Near ICICI Bank, E-4, Arera Colony, Bhopal, Madhya Pradesh 462016', 'Arera Colony', 23.2143768, 77.4317844, '080-44939248', 'https://www.promanage.biz/raymond-limited/clothing-shop-in-arera-colony-bhopal-11739999-profile', 'https://www.promanage.biz/raymond-limited/clothing-shop-in-arera-colony-bhopal-11739999-profile'),
    ('The Raymond Shop (Kolar Road)', 'the-raymond-shop-kolar-road-bhopal', 'home_services', 'Bespoke Tailor & Menswear', 'Drishti Plaza, Ground Floor, Mandakini, Kolar Road, Sarvdharm Colony, Opposite Ultimate Arcade, Bhopal, Madhya Pradesh 462042', 'Kolar Road', 23.1854927, 77.4175607, '080-44939067', 'https://www.promanage.biz/raymond-limited/clothing-shop-in-kolar-rd-bhopal-11498320-profile', 'https://www.promanage.biz/raymond-limited/clothing-shop-in-kolar-rd-bhopal-11498320-profile'),
    ('Cleanzit Dry Cleaning & Laundry (Gulmohar)', 'cleanzit-dry-cleaning-gulmohar-bhopal', 'home_services', 'Dry Cleaning & Laundry Service', '108, Doorsanchar Nagar, Near Hotel Radisson, Gulmohar, Bhopal, Madhya Pradesh 462039', 'Gulmohar', NULL, NULL, '+91-77778-18187', 'https://www.cleanzit.co.in/', 'https://www.cleanzit.co.in/stores.html#outlet-gulmohar'),
    ('Cleanzit Dry Cleaning & Laundry (Kolar Road)', 'cleanzit-dry-cleaning-kolar-road-bhopal', 'home_services', 'Dry Cleaning & Laundry Service', 'Shop No. GF-04, Shiv Sai Plaza, Danish Square, Kolar Road, Bhopal, Madhya Pradesh', 'Kolar Road', NULL, NULL, '+91-77778-18187', 'https://www.cleanzit.co.in/', 'https://www.cleanzit.co.in/stores.html#outlet-kolar'),
    ('Cleanzit Dry Cleaning & Laundry (Shahpura)', 'cleanzit-dry-cleaning-shahpura-bhopal', 'home_services', 'Dry Cleaning & Laundry Service', 'Shop No. 5, Aashiyana Aangan, Thana Road, Near Shahpura, Bhopal, Madhya Pradesh', 'Shahpura', NULL, NULL, '+91-77778-18187', 'https://www.cleanzit.co.in/', 'https://www.cleanzit.co.in/stores.html#outlet-shahpura'),
    ('IFB Point (MP Nagar)', 'ifb-point-mp-nagar-bhopal', 'home_services', 'Home Appliance Sales & Service', '132-B, Ground Floor, Zone-1, MP Nagar, Bhopal, Madhya Pradesh 462023', 'MP Nagar', 23.23416, 77.43417, '+91-93408-56440', 'https://www.ifbappliances.com/storelocator/madhya-pradesh/bhopal/ifb-point-1011756', 'https://www.ifbappliances.com/storelocator/madhya-pradesh/bhopal/ifb-point-1011756')
)
SELECT
  c.name,
  c.slug,
  c.category,
  c.subcategory,
  c.locality,
  c.lat AS candidate_lat,
  c.lng AS candidate_lng,
  c.source_url AS candidate_source_url,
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

-- =============================================================================
-- QUERY 2 (RUN AFTER MIGRATION): POST-IMPORT SECURITY & INTEGRITY VERIFICATION
-- =============================================================================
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
    count(imported.id)::text AS metric_label,
    format(
      'total_imported=%s | unverified=%s | non_bookable=%s | owner_null=%s | non_demo=%s | has_source_url=%s | with_phone=%s | with_website=%s | with_coords=%s | fake_children=%s | dup_groups=%s',
      count(imported.id),
      count(imported.id) FILTER (
        WHERE imported.status::text = 'unverified'
          AND COALESCE(to_jsonb(imported) ->> 'verification_status', '') = 'unverified'
      ),
      count(imported.id) FILTER (WHERE imported.booking_enabled = false),
      count(imported.id) FILTER (WHERE imported.owner_id IS NULL),
      count(imported.id) FILTER (
        WHERE COALESCE((to_jsonb(imported) ->> 'is_demo')::boolean, false) = false
      ),
      count(imported.id) FILTER (
        WHERE COALESCE(to_jsonb(imported) ->> 'source_url', '') ~ '^https?://'
      ),
      count(imported.id) FILTER (
        WHERE COALESCE(to_jsonb(imported) ->> 'public_phone', to_jsonb(imported) ->> 'phone', '') <> ''
      ),
      count(imported.id) FILTER (
        WHERE COALESCE(to_jsonb(imported) ->> 'website', '') <> ''
      ),
      count(imported.id) FILTER (WHERE imported.lat IS NOT NULL AND imported.lng IS NOT NULL),
      (cc.fake_services + cc.fake_counters + cc.fake_products + cc.fake_tokens + cc.fake_orders),
      dc.duplicate_name_locality_groups
    ) AS details,
    CASE
      WHEN count(imported.id) = 0 THEN 'PENDING_IMPORT'
      WHEN count(imported.id) FILTER (
        WHERE imported.status::text <> 'unverified'
           OR COALESCE(to_jsonb(imported) ->> 'verification_status', '') <> 'unverified'
           OR imported.booking_enabled = true
           OR imported.owner_id IS NOT NULL
           OR COALESCE((to_jsonb(imported) ->> 'is_demo')::boolean, false) = true
           OR COALESCE(to_jsonb(imported) ->> 'source_url', '') !~ '^https?://'
      ) = 0
       AND (cc.fake_services + cc.fake_counters + cc.fake_products + cc.fake_tokens + cc.fake_orders) = 0
       AND dc.duplicate_name_locality_groups = 0
      THEN 'PASS'
      ELSE 'FAIL'
    END AS audit_result
  FROM child_counts cc
  CROSS JOIN dup_check dc
  LEFT JOIN imported ON true
  GROUP BY cc.fake_services, cc.fake_counters, cc.fake_products, cc.fake_tokens, cc.fake_orders, dc.duplicate_name_locality_groups

  UNION ALL

  SELECT
    1 AS sort_group,
    'CATEGORY_BREAKDOWN' AS section,
    format('%s / %s', imported.category, COALESCE(imported.subcategory, 'N/A')) AS metric_label,
    format(
      'count=%s | with_phone=%s | with_website=%s | with_coords=%s',
      count(*),
      count(*) FILTER (
        WHERE COALESCE(to_jsonb(imported) ->> 'public_phone', to_jsonb(imported) ->> 'phone', '') <> ''
      ),
      count(*) FILTER (
        WHERE COALESCE(to_jsonb(imported) ->> 'website', '') <> ''
      ),
      count(*) FILTER (WHERE imported.lat IS NOT NULL AND imported.lng IS NOT NULL)
    ) AS details,
    'INFO' AS audit_result
  FROM imported
  GROUP BY imported.category, imported.subcategory
)
SELECT section, metric_label, details, audit_result
FROM report_rows
ORDER BY sort_group ASC, metric_label ASC;
