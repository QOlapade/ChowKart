-- Seed data: the 30 starting shops. Sample prices ship inside the app
-- (src/data/nigerianCatalog.ts); the database only holds real prices that
-- admins enter, which replace the sample ones with the same id.

insert into public.markets (id, name, type, state, city, area, address, partner_status, is_verified, verified_vendors_count, last_updated) values
  ('mkt_mile12_lagos', 'Mile 12 International Market', 'Open Market', 'Lagos', 'Lagos', 'Ketu / Mile 12 / Ikorodu', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_shoprite_ikeja', 'Shoprite (Ikeja City Mall)', 'Supermarket', 'Lagos', 'Lagos', 'Ikeja / Ojodu / Berger', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_prince_ebeano_lekki', 'Prince Ebeano Supermarket (Lekki)', 'Supermarket', 'Lagos', 'Lagos', 'Lekki / Victoria Island / Ajah', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_spar_vi', 'SPAR Nigeria (Victoria Island)', 'Supermarket', 'Lagos', 'Lagos', 'Lekki / Victoria Island / Ajah', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_hubmart_yaba', 'Hubmart Supermarket', 'Supermarket', 'Lagos', 'Lagos', 'Yaba / Surulere', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_justrite_lagos', 'Justrite Supermarket', 'Supermarket', 'Lagos', 'Lagos', 'Yaba / Surulere', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_tejuosho_yaba', 'Tejuosho Market', 'Open Market', 'Lagos', 'Lagos', 'Yaba / Surulere', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_oyingbo_lagos', 'Oyingbo Market', 'Open Market', 'Lagos', 'Lagos', 'Yaba / Surulere', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_market_square_festac', 'Market Square (Festac)', 'Supermarket', 'Lagos', 'Lagos', 'Festac / Amuwo-Odofin', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_jendol_abule_egba', 'Jendol Superstores (Lagos Mainland)', 'Supermarket', 'Lagos', 'Lagos', 'Ikeja / Ojodu / Berger', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_iyana_iba', 'Iyana-Ìba Market', 'Open Market', 'Lagos', 'Lagos', 'Ojo / Iyana-Ìba', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_bokku_lagos', 'Bokku! Mart (Neighbourhood Outlets)', 'Mini-Mart', 'Lagos', 'Lagos', 'Ojo / Iyana-Ìba', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_wuse_abuja', 'Wuse Market', 'Open Market', 'FCT Abuja', 'Abuja', 'Wuse / Garki / Maitama', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_next_cash_abuja', 'Next Cash & Carry (Abuja)', 'Supermarket', 'FCT Abuja', 'Abuja', 'Gwarinpa / Kubwa / Utako', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_sahad_abuja', 'Sahad Stores (Garki / Central)', 'Supermarket', 'FCT Abuja', 'Abuja', 'Wuse / Garki / Maitama', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_mile1_ph', 'Mile 1 Market', 'Open Market', 'Rivers', 'Port Harcourt', 'GRA / Rumukrushi / Mile 1', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_creek_road_ph', 'Creek Road Market', 'Open Market', 'Rivers', 'Port Harcourt', 'GRA / Rumukrushi / Mile 1', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_market_square_ph', 'Market Square (Port Harcourt)', 'Supermarket', 'Rivers', 'Port Harcourt', 'GRA / Rumukrushi / Mile 1', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_bodija_ibadan', 'Bodija Market', 'Open Market', 'Oyo', 'Ibadan', 'Bodija / Akobo / UI', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_shoprite_ibadan', 'Shoprite (Palms / Cocoa Mall Ibadan)', 'Supermarket', 'Oyo', 'Ibadan', 'Bodija / Akobo / UI', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_sabon_gari_kano', 'Sabon Gari Market', 'Open Market', 'Kano', 'Kano', 'Sabon Gari / Nassarawa', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_dawanau_kano', 'Dawanau Market', 'Open Market', 'Kano', 'Kano', 'Sabon Gari / Nassarawa', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_ogbete_enugu', 'Ogbete Main Market', 'Open Market', 'Enugu', 'Enugu', 'New Haven / Independence Layout', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_roban_enugu', 'Roban Stores', 'Supermarket', 'Enugu', 'Enugu', 'New Haven / Independence Layout', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_new_benin_edo', 'New Benin Market', 'Open Market', 'Edo', 'Benin City', 'GRA / New Benin', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_oba_benin', 'Oba Market', 'Open Market', 'Edo', 'Benin City', 'GRA / New Benin', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_barnawa_kaduna', 'Barnawa Market', 'Open Market', 'Kaduna', 'Kaduna', 'Barnawa / Central Market', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_kaduna_central', 'Kaduna Central Market', 'Open Market', 'Kaduna', 'Kaduna', 'Barnawa / Central Market', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_onitsha_anambra', 'Onitsha Main Market', 'Open Market', 'Anambra', 'Awka / Onitsha', 'Awka / Onitsha Main', null, 'Baseline', false, 0, '2026-12-03'),
  ('mkt_eke_awka_anambra', 'Eke Awka Market', 'Open Market', 'Anambra', 'Awka / Onitsha', 'Awka / Onitsha Main', null, 'Baseline', false, 0, '2026-12-03')
on conflict (id) do nothing;

