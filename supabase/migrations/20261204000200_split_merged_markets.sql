-- Split the markets that were stored as one row with two names.
--
-- NOT applied automatically: run it once the code that ships the same split is live.
--
-- Each old row keeps its id (plans, profiles and prices that point at it stay valid)
-- and takes the first market's name; the second market is added with a new id.
-- No rows are deleted: market_prices and vendors cascade from markets.
-- Safe to run twice: renames only fire while the old name is still there, inserts skip existing ids.
update public.markets set name = 'Onitsha Main Market' where id = 'mkt_onitsha_anambra' and name = 'Onitsha / Eke Awka Market';
update public.markets set name = 'Hubmart Supermarket' where id = 'mkt_hubmart_yaba' and name = 'Hubmart / Justrite (Yaba & Surulere)';
update public.markets set name = 'Sabon Gari Market' where id = 'mkt_sabon_gari_kano' and name = 'Sabon Gari / Dawanau Market';
update public.markets set name = 'Barnawa Market' where id = 'mkt_barnawa_kaduna' and name = 'Kaduna Central / Barnawa Market';
update public.markets set name = 'Mile 1 Market' where id = 'mkt_mile1_ph' and name = 'Mile 1 / Creek Road Market';
update public.markets set name = 'Ogbete Main Market' where id = 'mkt_ogbete_enugu' and name = 'Ogbete Main Market & Roban Stores';
update public.markets set name = 'Tejuosho Market' where id = 'mkt_tejuosho_yaba' and name = 'Tejuosho / Oyingbo Market';
update public.markets set name = 'New Benin Market' where id = 'mkt_new_benin_edo' and name = 'New Benin / Oba Market';

insert into public.markets (id, name, type, state, city, area, address, partner_status, is_verified, verified_vendors_count, last_updated)
select v.id, v.name, v.type, m.state, m.city, m.area, null, 'Baseline', false, 0, m.last_updated
from (values
  ('mkt_eke_awka_anambra', 'Eke Awka Market', 'Open Market', 'mkt_onitsha_anambra'),
  ('mkt_justrite_lagos', 'Justrite Supermarket', 'Supermarket', 'mkt_hubmart_yaba'),
  ('mkt_dawanau_kano', 'Dawanau Market', 'Open Market', 'mkt_sabon_gari_kano'),
  ('mkt_kaduna_central', 'Kaduna Central Market', 'Open Market', 'mkt_barnawa_kaduna'),
  ('mkt_creek_road_ph', 'Creek Road Market', 'Open Market', 'mkt_mile1_ph'),
  ('mkt_roban_enugu', 'Roban Stores', 'Supermarket', 'mkt_ogbete_enugu'),
  ('mkt_oyingbo_lagos', 'Oyingbo Market', 'Open Market', 'mkt_tejuosho_yaba'),
  ('mkt_oba_benin', 'Oba Market', 'Open Market', 'mkt_new_benin_edo')
) as v(id, name, type, sibling_id)
join public.markets m on m.id = v.sibling_id
on conflict (id) do nothing;
