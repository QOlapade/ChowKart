import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
// Minimal stand-in for Supabase's auth schema and roles
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant select, insert, update, delete on storage.objects to anon, authenticated;
`);
// Run: npm run test:db  (applies every migration to an in-memory Postgres and
// checks who can read and write what)
const migDir = new URL('../migrations/', import.meta.url);
const sqlText = fs.readdirSync(migDir).sort().map((f) => fs.readFileSync(new URL(f, migDir), 'utf8')).join('\n').replaceAll('create extension if not exists pgcrypto;', ''); // built into Supabase, missing in the in-memory test database
try { await db.exec(sqlText); } catch (e) { console.log('MIGRATION ERROR:', e.message, e.position, JSON.stringify(sqlText.slice(Math.max(0,(e.position||1)-120), (e.position||1)+60))); process.exit(1); }
await db.exec(`grant select, insert, update, delete on all tables in schema public to anon, authenticated;`);
await db.exec(fs.readFileSync(new URL('../seed.sql', import.meta.url),'utf8')); console.log('seeded shops:', (await db.query('select count(*)::int c from markets')).rows[0].c);
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', ADM = '33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users values ('${A}','a@x.com'),('${B}','b@x.com'),('${ADM}','admin@x.com'); insert into public.admins values ('${ADM}');
  insert into public.markets (id,name,type,state) values ('m1','Mile 12 test','Open Market','Lagos');`);
async function as(uid, sql, role) {
  const setRole = role === 'owner' ? '' : `set local role ${uid ? 'authenticated' : 'anon'};`;
  try {
    await db.exec(`begin; ${setRole} select set_config('request.jwt.claim.sub', '${uid || ''}', true);`);
    const r = await db.query(sql); await db.exec('commit'); return { ok: true, rows: r.rows, n: r.affectedRows };
  } catch (e) { await db.exec('rollback'); return { ok: false, err: e.message.slice(0, 160) }; }
}
const t = async (label, expectOk, uid, sql, check, role) => {
  const r = await as(uid, sql, role); let pass = r.ok === expectOk; if (pass && check) pass = check(r);
  if (!pass) process.exitCode = 1;
  console.log(pass ? 'PASS' : 'FAIL', label, pass ? '' : JSON.stringify(r));
};
const denied = (r) => /permission denied/i.test(r.err || '');
await t('trigger made A profile', true, A, `select full_name, location_state, pantry_items from profiles where id='${A}'`, (r) => r.rows.length === 1 && r.rows[0].location_state === 'Lagos');
await db.exec(`insert into auth.users values ('44444444-4444-4444-4444-444444444444','ngozi@x.com','{"full_name":"Ngozi Eze","theme_preference":"custom","custom_theme_color":"#AA3366"}')`);
await t('trigger keeps name + theme', true, '44444444-4444-4444-4444-444444444444', `select full_name, theme_preference, custom_theme_color from profiles where id='44444444-4444-4444-4444-444444444444'`, (r) => r.rows[0]?.full_name === 'Ngozi Eze' && r.rows[0]?.custom_theme_color === '#AA3366');
await t('A cannot insert a 2nd profile', false, A, `insert into profiles (id, full_name) values ('${A}','Ada')`);
await t('A cannot create profile for B', false, A, `insert into profiles (id) values ('${B}')`);
await t('B cannot read A profile', true, B, `select * from profiles where id='${A}'`, (r) => r.rows.length === 0);
await t('B cannot update A profile', true, B, `update profiles set full_name='x' where id='${A}'`, (r) => r.n === 0);
await t('A cannot make self admin', false, A, `insert into admins values ('${A}')`);
await t('anon reads markets', true, null, `select * from markets`, (r) => r.rows.length === 31);
await t('anon cannot call is_admin()', false, null, `select public.is_admin()`, denied);
await t('signed-in user can still call is_admin()', true, A, `select public.is_admin() as ok`, (r) => r.rows[0]?.ok === false);
await t('A cannot add market', false, A, `insert into markets (id,name,type,state) values ('m2','X','Supermarket','Lagos')`);
await t('admin adds market', true, ADM, `insert into markets (id,name,type,state) values ('m2','X','Supermarket','Lagos')`);
await t('admin adds price', true, ADM, `insert into market_prices (id,market_id,market_name,food_item_name,category,unit,price_min,price_max,verification_status) values ('p1','m1','Mile 12','Rice','Grains & Staples','derica',900,1100,'Verified Price')`);
await t('A cannot change price', true, A, `update market_prices set price_min=1 where id='p1'`, (r) => r.n === 0);
await t('A reports price as pending', true, A, `insert into price_contributions (market_name,item_name,category,unit,price_min,price_max,date_observed) values ('Mile 12','Rice','Grains & Staples','derica',800,900,'2026-11-30')`);
await t('A cannot report as approved', false, A, `insert into price_contributions (market_name,item_name,category,unit,price_min,price_max,date_observed,moderation_status) values ('M','Rice','G','derica',1,2,'2026-11-30','approved')`);
await t('A cannot approve own report', true, A, `update price_contributions set moderation_status='approved'`, (r) => r.n === 0);
await t('B cannot see A report', true, B, `select * from price_contributions`, (r) => r.rows.length === 0);
await t('admin approves report', true, ADM, `update price_contributions set moderation_status='approved'`, (r) => r.n === 1);
await t('A creates plan', true, A, `insert into plans (id,total_budget,duration_days) values ('plan_a',18000,5)`);
await t('A adds item to own plan', true, A, `insert into grocery_items (plan_id,id,name,category,quantity,unit) values ('plan_a','i1','Rice','Grains',2,'derica')`);
await t('B cannot read A plan', true, B, `select * from plans`, (r) => r.rows.length === 0);
await t('B cannot add item to A plan', false, B, `insert into grocery_items (plan_id,id,name,category,quantity,unit) values ('plan_a','i2','Rice','Grains',2,'derica')`);
await t('B cannot add item posing as A', false, B, `insert into grocery_items (plan_id,id,user_id,name,category,quantity,unit) values ('plan_a','i3','${A}','Rice','Grains',2,'derica')`);
await t('B creates own plan', true, B, `insert into plans (id,total_budget,duration_days) values ('plan_b',5000,2)`);
await t('old plans default to three meals, balanced, any pace', true, A, `select meal_periods, focus_mode, cooking_style from plans where id='plan_a'`, (r) => r.rows[0]?.focus_mode === 'balanced' && r.rows[0]?.cooking_style === 'all' && String(r.rows[0]?.meal_periods) === String(['Breakfast', 'Lunch', 'Dinner']));
await t('A saves plan choices', true, A, `update plans set meal_periods='{Lunch,Dinner}', focus_mode='stretch_budget', cooking_style='quick' where id='plan_a'`, (r) => r.n === 1);
await t('no plan without a meal', false, A, `update plans set meal_periods='{}' where id='plan_a'`);
await t('no unknown meal time', false, A, `update plans set meal_periods='{Supper}' where id='plan_a'`);
await t('no unknown budget strategy', false, A, `update plans set focus_mode='splurge' where id='plan_a'`);
await t('A cannot move item into B plan', false, A, `update grocery_items set plan_id='plan_b' where id='i1'`);
await t('A cannot give plan to B', false, A, `update plans set user_id='${B}' where id='plan_a'`);
await t('A ticks off own item', true, A, `update grocery_items set is_purchased=true where id='i1'`, (r) => r.n === 1);
await t('bad diet type rejected', false, A, `update profiles set diet_type='keto' where id='${A}'`);
await t('price max < min rejected', false, ADM, `insert into market_prices (id,market_id,market_name,food_item_name,category,unit,price_min,price_max,verification_status) values ('p2','m1','M','Rice','G','derica',900,100,'Verified Price')`);
await t('A creates thread', true, A, `insert into chowie_threads (id,title) values ('t1','Hi')`);
await t('A posts in own thread', true, A, `insert into chowie_messages (thread_id,id,role,content) values ('t1','m1','user','hello')`);
await t('B cannot read A messages', true, B, `select * from chowie_messages`, (r) => r.rows.length === 0);
await t('B cannot post into A thread', false, B, `insert into chowie_messages (thread_id,id,role,content) values ('t1','m2','user','hi')`);
await t('A adds kitchen stock', true, A, `insert into kitchen_stock (id,item_name,quantity,unit,expires_on) values ('k1','Rice',3,'derica','2027-03-01')`);
await t('B cannot see A stock', true, B, `select * from kitchen_stock`, (r) => r.rows.length === 0);
await t('B cannot change A stock', true, B, `update kitchen_stock set quantity=0 where id='k1'`, (r) => r.n === 0);
await t('B cannot add stock as A', false, B, `insert into kitchen_stock (id,user_id,item_name,quantity,unit) values ('k2','${A}','Rice',1,'derica')`);
await t('negative stock rejected', false, A, `update kitchen_stock set quantity=-1 where id='k1'`);
await t('A cannot give stock to B', false, A, `update kitchen_stock set user_id='${B}' where id='k1'`);
await t('same shopping item cannot be stocked twice', false, A, `insert into kitchen_stock (id,item_name,quantity,unit,source,source_ref) values ('k3','Rice',1,'derica','market','plan_a:i1'), ('k4','Rice',1,'derica','market','plan_a:i1')`);
await t('A marks own meal cooked', true, A, `insert into meals (plan_id,id,day_index,day_label,period,name,servings,cooked_at,stock_deductions) values ('plan_a','m9',0,'Mon','Lunch','Jollof',2,now(),'[{"stockId":"k1","quantity":1}]')`);
await t('A saves a Chowie memory', true, A, `insert into chowie_memories (fact, category) values ('Son dislikes okra', 'household')`);
await t('B cannot read A memories', true, B, `select * from chowie_memories`, (r) => r.rows.length === 0);
await t('B cannot delete A memories', true, B, `delete from chowie_memories`, (r) => r.n === 0);
await t('B cannot save a memory as A', false, B, `insert into chowie_memories (user_id, fact) values ('${A}', 'fake fact')`);
await t('memories cannot be edited', true, A, `update chowie_memories set fact='changed'`, (r) => r.n === 0);
await t('bad memory category rejected', false, A, `insert into chowie_memories (fact, category) values ('x y z', 'secrets')`);
await t('A deletes own memory', true, A, `delete from chowie_memories where fact='Son dislikes okra'`, (r) => r.n === 1);
await t('A deletes own plan', true, A, `delete from plans where id='plan_a'`, (r) => r.n === 1);
await t('its items are gone too', true, ADM, `select count(*)::int c from grocery_items where plan_id='plan_a'`, (r) => r.rows[0].c === 0);
await t('B cannot delete A thread', true, B, `delete from chowie_threads where id='t1'`, (r) => r.n === 0);
await t('updated_at trigger works', true, A, `update profiles set full_name='Ada O' where id='${A}'`, (r) => r.n === 1);

// ── Catalogue: foods & recipes ─────────────────────────────────────────────
const ING = `'[{"itemName":"Rice (Local / Long Grain)","baseQty":0.15,"unit":"derica"}]'`;
await t('starter catalogue is seeded', true, null, `select count(*)::int c from catalog_foods`, (r) => r.rows[0].c >= 40);
await t('guests see published recipes', true, null, `select count(*)::int c from catalog_recipes`, (r) => r.rows[0].c >= 30);
await t('guests cannot add foods', false, null, `insert into catalog_foods (name, category, default_unit) values ('Ugba', 'Proteins', 'wrap')`);
await t('A adds a private food', true, A, `insert into catalog_foods (id, name, category, default_unit, price_min, price_max) values ('aaaaaaaa-0000-4000-8000-000000000001', 'Ugba (Oil Bean)', 'Proteins', 'wrap', 300, 400) returning owner_id, status`, (r) => r.rows[0].owner_id === A && r.rows[0].status === 'private');
await t('A cannot publish own food', false, A, `insert into catalog_foods (name, category, default_unit, status) values ('Ugba 2', 'Proteins', 'wrap', 'approved')`);
await t('A cannot add a food as B', true, A, `insert into catalog_foods (owner_id, name, category, default_unit) values ('${B}', 'Fake', 'Proteins', 'wrap') returning owner_id`, (r) => r.rows[0].owner_id === A);
await t('A cannot approve by update', false, A, `update catalog_foods set status='approved' where name='Ugba (Oil Bean)'`);
await t('A cannot write own review note', true, A, `update catalog_foods set review_note='looks great' where name='Ugba (Oil Bean)' returning review_note`, (r) => r.rows[0].review_note === null);
await t('B cannot see A private food', true, B, `select * from catalog_foods where name='Ugba (Oil Bean)'`, (r) => r.rows.length === 0);
await t('B cannot change A food', true, B, `update catalog_foods set name='hijack' where name='Ugba (Oil Bean)'`, (r) => r.n === 0);
await t('A adds a private recipe', true, A, `insert into catalog_recipes (id, name, periods, base_servings, ingredients) values ('aaaaaaaa-0000-4000-8000-000000000002', 'Ugba Salad', array['Lunch'], 4, ${ING})`);
await t('recipe needs at least one ingredient', false, A, `insert into catalog_recipes (name, periods, ingredients) values ('Empty', array['Lunch'], '[]')`);
await t('bad meal period rejected', false, A, `insert into catalog_recipes (name, periods, ingredients) values ('Odd', array['Supper'], ${ING})`);
await t('A submits recipe for review', true, A, `update catalog_recipes set status='submitted' where name='Ugba Salad'`, (r) => r.n === 1);
await t('A cannot have two recipes with one name', false, A, `insert into catalog_recipes (name, periods, ingredients) values ('ugba salad', array['Lunch'], ${ING})`);
await t('admin sees submitted recipe', true, ADM, `select status from catalog_recipes where name='Ugba Salad'`, (r) => r.rows[0]?.status === 'submitted');
await t('admin sees the author', true, ADM, `select email from catalog_authors where id='${A}'`, (r) => r.rows[0]?.email === 'a@x.com');
await t('B cannot see A in authors', true, B, `select * from catalog_authors where id='${A}'`, (r) => r.rows.length === 0);
await t('admin publishes recipe', true, ADM, `update catalog_recipes set status='approved', review_note='Thanks!' where name='Ugba Salad' returning reviewed_by`, (r) => r.rows[0]?.reviewed_by === ADM);
await t('B now sees the published recipe', true, B, `select * from catalog_recipes where name='Ugba Salad'`, (r) => r.rows.length === 1);
await t('A cannot edit it once published', true, A, `update catalog_recipes set name='Changed' where name='Ugba Salad'`, (r) => r.n === 0);
await t('A cannot delete it once published', true, A, `delete from catalog_recipes where name='Ugba Salad'`, (r) => r.n === 0);
await t('two published foods cannot share a name', false, ADM, `insert into catalog_foods (name, category, default_unit, status) values ('amala flour (elubo isu)', 'Grains & Staples', 'derica', 'approved')`);
await t('admin edits a starter food price', true, ADM, `update catalog_foods set price_min=1600 where name='Amala Flour (Elubo Isu)'`, (r) => r.n === 1);
await t('admin rejects A food with a note', true, ADM, `update catalog_foods set status='rejected', review_note='Already listed as Ugba' where name='Ugba (Oil Bean)'`, (r) => r.n === 1);
await t('A sees the rejection note', true, A, `select status, review_note from catalog_foods where name='Ugba (Oil Bean)'`, (r) => r.rows[0]?.review_note === 'Already listed as Ugba');
await t('A deletes own rejected food', true, A, `delete from catalog_foods where name='Ugba (Oil Bean)'`, (r) => r.n === 1);
await t('admin additions belong to ChowKart', true, ADM, `insert into catalog_foods (name, category, default_unit, status) values ('Ugu Seeds', 'Vegetables', 'cups', 'approved') returning owner_id`, (r) => r.rows[0].owner_id === null);
await t('admin private draft recipe stays owned by admin (not orphaned)', true, ADM, `insert into catalog_recipes (name, periods, base_servings, ingredients, status) values ('Admin Draft Stew', array['Dinner'], 4, ${ING}, 'private') returning owner_id, status, reviewed_by`, (r) => r.rows[0]?.owner_id === ADM && r.rows[0]?.status === 'private' && r.rows[0]?.reviewed_by === null);
await t('admin private draft food stays owned by admin (not orphaned)', true, ADM, `insert into catalog_foods (name, category, default_unit, status) values ('Admin Draft Spice', 'Oils & Seasonings', 'sachet', 'private') returning owner_id, status`, (r) => r.rows[0]?.owner_id === ADM && r.rows[0]?.status === 'private');
await t('B cannot see admin private draft recipe', true, B, `select * from catalog_recipes where name='Admin Draft Stew'`, (r) => r.rows.length === 0);
await t('admin cannot duplicate own private draft recipe name', false, ADM, `insert into catalog_recipes (name, periods, base_servings, ingredients, status) values ('admin draft stew', array['Lunch'], 2, ${ING}, 'private')`);
await t('admin publishing own draft recipe keeps owner_id and sets reviewed_by', true, ADM, `update catalog_recipes set status='approved' where name='Admin Draft Stew' returning owner_id, status, reviewed_by`, (r) => r.rows[0]?.owner_id === ADM && r.rows[0]?.status === 'approved' && r.rows[0]?.reviewed_by === ADM);
await t('B sees admin draft recipe once published', true, B, `select * from catalog_recipes where name='Admin Draft Stew'`, (r) => r.rows.length === 1);
await t('anon cannot run the guard function', false, null, `select public.guard_catalog_row()`);

// ── Shared Chowie rate limiting (Postgres-backed across all servers) ───────
await t('anon cannot read chowie_rate_limits', true, null, `select * from chowie_rate_limits`, (r) => r.rows.length === 0);
await t('A cannot read chowie_rate_limits directly', true, A, `select * from chowie_rate_limits`, (r) => r.rows.length === 0);
await t('A cannot insert chowie_rate_limits directly', false, A, `insert into chowie_rate_limits (bucket_key, window_start, request_count) values ('uid:x', now(), 0)`);
await t('anon cannot call consume_chowie_rate_limit', false, null, `select * from public.consume_chowie_rate_limit('${A}'::uuid, 'iphash1', 2, 3, 5, 600)`, denied);
await t('authenticated cannot call consume_chowie_rate_limit', false, A, `select * from public.consume_chowie_rate_limit('${A}'::uuid, 'iphash1', 2, 3, 5, 600)`, denied);
await t('old auth.uid() signature is gone', false, A, `select * from public.consume_chowie_rate_limit('iphash1', 2, 3, 5, 600)`, (r) => /does not exist|permission denied/i.test(r.err || ''));
await t('invalid empty ip key rejected', false, null, `select * from public.consume_chowie_rate_limit('${A}'::uuid, '   ', 2, 3, 5, 600)`, undefined, 'owner');
await t('passed user id is counted when auth.uid() is null', true, null, `select * from public.consume_chowie_rate_limit('${A}'::uuid, 'iphash1', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === true && r.rows[0]?.user_count === 1 && r.rows[0]?.ip_count === 1 && r.rows[0]?.daily_count === 1, 'owner');
await t('A request 2/2 allowed', true, null, `select * from public.consume_chowie_rate_limit('${A}'::uuid, 'iphash1', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === true && r.rows[0]?.user_count === 2 && r.rows[0]?.ip_count === 2 && r.rows[0]?.daily_count === 2, 'owner');
await t('A request 3/2 blocked by user_limit without burning ip or daily quota', true, null, `select * from public.consume_chowie_rate_limit('${A}'::uuid, 'iphash1', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === false && r.rows[0]?.reason === 'user_limit' && r.rows[0]?.retry_after_seconds > 0 && r.rows[0]?.ip_count === 2 && r.rows[0]?.daily_count === 2, 'owner');
await t('B on same IP allowed as IP request 3/3', true, null, `select * from public.consume_chowie_rate_limit('${B}'::uuid, 'iphash1', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === true && r.rows[0]?.user_count === 1 && r.rows[0]?.ip_count === 3 && r.rows[0]?.daily_count === 3, 'owner');
await t('B on same IP blocked by shared ip_limit without burning daily quota', true, null, `select * from public.consume_chowie_rate_limit('${B}'::uuid, 'iphash1', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === false && r.rows[0]?.reason === 'ip_limit' && r.rows[0]?.retry_after_seconds > 0 && r.rows[0]?.daily_count === 3, 'owner');
await t('B on different IP allowed as daily request 4/4', true, null, `select * from public.consume_chowie_rate_limit('${B}'::uuid, 'iphash2', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === true && r.rows[0]?.daily_count === 4, 'owner');
await t('ADM on different IP blocked by shared daily_limit', true, null, `select * from public.consume_chowie_rate_limit('${ADM}'::uuid, 'iphash3', 2, 3, 4, 600)`, (r) => r.rows[0]?.allowed === false && r.rows[0]?.reason === 'daily_limit' && r.rows[0]?.retry_after_seconds > 0 && r.rows[0]?.daily_count === 4, 'owner');
await t('A cannot delete or reset chowie_rate_limits directly', true, A, `delete from chowie_rate_limits`, (r) => r.n === 0);

// ── Phase 4: profile default_selected_days & admin market/price CRUD ───────
await t('A saves default_selected_days Mon/Wed/Fri', true, A, `update profiles set default_selected_days = array['Mon','Wed','Fri'] where id='${A}' returning default_selected_days`, (r) => r.rows[0]?.default_selected_days?.length === 3);
await t('A cannot save more than 7 default_selected_days', false, A, `update profiles set default_selected_days = array['Mon','Tue','Wed','Thu','Fri','Sat','Sun','Extra'] where id='${A}'`);
await t('admin adds temp market and price then edits and deletes both', true, ADM, `insert into markets (id, name, type, state, area) values ('mkt_tmp_del', 'Temp Store', 'Supermarket', 'Lagos', 'Ikeja')`, (r) => r.n === 1);
await t('admin adds price for temp market', true, ADM, `insert into market_prices (id, market_id, market_name, food_item_name, category, unit, price_min, price_max, verification_status) values ('mp_tmp_1', 'mkt_tmp_del', 'Temp Store', 'Eggs', 'Proteins', 'pieces', 180, 200, 'Partner Supermarket')`, (r) => r.n === 1);
await t('A cannot delete market_prices', true, A, `delete from market_prices where id='mp_tmp_1'`, (r) => r.n === 0);
await t('A cannot delete markets', true, A, `delete from markets where id='mkt_tmp_del'`, (r) => r.n === 0);
await t('admin deletes market_prices row', true, ADM, `delete from market_prices where id='mp_tmp_1'`, (r) => r.n === 1);
await t('admin deletes market row', true, ADM, `delete from markets where id='mkt_tmp_del'`, (r) => r.n === 1);

// ── FR-16: team price approval_status visibility & promotion ───────────────
await t('admin inserts pending team price', true, ADM, `insert into market_prices (id, market_id, market_name, food_item_name, category, unit, price_min, price_max, verification_status, approval_status) values ('mp_pending_fr16', 'mkt_mile12_lagos', 'Mile 12 International Market', 'Rice (Local / Long Grain)', 'Grains & Staples', 'derica', 1200, 1350, 'Verified Price', 'pending')`, (r) => r.n === 1);
await t('anon cannot see pending team price', true, null, `select * from market_prices where id='mp_pending_fr16'`, (r) => r.rows.length === 0);
await t('shopper A cannot see pending team price', true, A, `select * from market_prices where id='mp_pending_fr16'`, (r) => r.rows.length === 0);
await t('admin sees pending team price for review', true, ADM, `select approval_status from market_prices where id='mp_pending_fr16'`, (r) => r.rows[0]?.approval_status === 'pending');
await t('admin approves pending team price', true, ADM, `update market_prices set approval_status='approved', approved_by='${ADM}', approved_at=now() where id='mp_pending_fr16'`, (r) => r.n === 1);
await t('shopper A now sees approved team price', true, A, `select approval_status from market_prices where id='mp_pending_fr16'`, (r) => r.rows[0]?.approval_status === 'approved');
await t('anon now sees approved team price', true, null, `select approval_status from market_prices where id='mp_pending_fr16'`, (r) => r.rows[0]?.approval_status === 'approved');

// ── FR-20: dedicated vendors table, 5-verified cap & market count sync ─────
await t('anon cannot call guard_verified_vendors_limit', false, null, `select public.guard_verified_vendors_limit()`, denied);
await t('authenticated cannot call guard_verified_vendors_limit', false, A, `select public.guard_verified_vendors_limit()`, denied);
await t('anon cannot call sync_market_verified_vendors_count', false, null, `select public.sync_market_verified_vendors_count()`, denied);
await t('authenticated cannot call sync_market_verified_vendors_count', false, A, `select public.sync_market_verified_vendors_count()`, denied);
await t('shopper A cannot add vendor', false, A, `insert into vendors (id, market_id, name, is_verified) values ('v_bad', 'mkt_mile12_lagos', 'Fake Stall', true)`);
for (let i = 1; i <= 5; i++) {
  await t(`admin adds verified vendor ${i}/5`, true, ADM, `insert into vendors (id, market_id, name, stall_location, specialty, is_verified) values ('v_m12_${i}', 'mkt_mile12_lagos', 'Verified Stall ${i}', 'Line ${i}', 'Grains', true)`, (r) => r.n === 1);
}
await t('market verified_vendors_count auto-syncs to 5 and marks market verified', true, null, `select is_verified, verified_vendors_count from markets where id='mkt_mile12_lagos'`, (r) => r.rows[0]?.verified_vendors_count === 5 && r.rows[0]?.is_verified === true);
await t('6th verified vendor on same market is rejected by FR-20 trigger', false, ADM, `insert into vendors (id, market_id, name, is_verified) values ('v_m12_6', 'mkt_mile12_lagos', 'Excess Stall', true)`);
await t('unverified vendor is allowed beyond 5 but hidden from shoppers', true, ADM, `insert into vendors (id, market_id, name, is_verified) values ('v_m12_unv', 'mkt_mile12_lagos', 'Unverified Stall', false)`, (r) => r.n === 1);
await t('anon only sees the 5 verified vendors', true, null, `select id from vendors where market_id='mkt_mile12_lagos'`, (r) => r.rows.length === 5);
await t('shopper A only sees the 5 verified vendors', true, A, `select id from vendors where market_id='mkt_mile12_lagos'`, (r) => r.rows.length === 5);
await t('shopper A cannot delete vendor', true, A, `delete from vendors where id='v_m12_1'`, (r) => r.n === 0);
await t('admin deleting one verified vendor syncs market count down to 4', true, ADM, `delete from vendors where id='v_m12_5'`, (r) => r.n === 1);
await t('market verified_vendors_count synced to 4', true, null, `select verified_vendors_count from markets where id='mkt_mile12_lagos'`, (r) => r.rows[0]?.verified_vendors_count === 4);


// ── Support requests ───────────────────────────────────────────────────────
const SUP = `insert into support_requests (user_id, name, email, topic, message) values`;
await t('guest sends a support request', true, null, `${SUP} (null, 'Guest', 'g@x.com', 'order', 'My order never arrived')`);
await t('A sends a support request as self', true, A, `${SUP} ('${A}', 'Ada', 'a@x.com', 'account', 'I cannot change my email')`);
await t('A cannot send a request as B', false, A, `${SUP} ('${B}', 'Fake', 'a@x.com', 'other', 'pretending to be Bob')`);
await t('guest cannot claim a user id', false, null, `${SUP} ('${A}', 'Fake', 'a@x.com', 'other', 'pretending to be Ada')`);
await t('guest cannot send as resolved', false, null, `insert into support_requests (name, email, topic, message, status) values ('G', 'g@x.com', 'other', 'already resolved please', 'resolved')`);
await t('unknown topic rejected', false, null, `${SUP} (null, 'G', 'g@x.com', 'billing', 'a long enough message')`);
await t('too-short message rejected', false, null, `${SUP} (null, 'G', 'g@x.com', 'other', 'hi')`);
await t('too-long message rejected', false, null, `${SUP} (null, 'G', 'g@x.com', 'other', '${'x'.repeat(2001)}')`);
await t('bad email rejected', false, null, `${SUP} (null, 'G', 'nope', 'other', 'a long enough message')`);
await t('guests cannot read requests', true, null, `select * from support_requests`, (r) => r.rows.length === 0);
await t('A reads only own requests', true, A, `select * from support_requests`, (r) => r.rows.length === 1 && r.rows[0].user_id === A);
await t('B reads no requests', true, B, `select * from support_requests`, (r) => r.rows.length === 0);
await t('A cannot resolve own request', true, A, `update support_requests set status='resolved'`, (r) => r.n === 0);
await t('admin reads all requests', true, ADM, `select * from support_requests`, (r) => r.rows.length === 2);
await t('admin resolves a request', true, ADM, `update support_requests set status='resolved' where email='a@x.com'`, (r) => r.n === 1);

// ── Support contact buttons ────────────────────────────────────────────────
await t('guests see no contact until switched on', true, null, `select * from support_contacts`, (r) => r.rows.length === 0);
await t('A cannot edit contacts', true, A, `update support_contacts set value='a@x.com', enabled=true where channel='email'`, (r) => r.n === 0);
await t('admin cannot switch on an empty value', false, ADM, `update support_contacts set enabled=true where channel='email'`);
await t('admin rejects a bad email', false, ADM, `update support_contacts set value='nope' where channel='email'`);
await t('admin rejects a WhatsApp number with a plus', false, ADM, `update support_contacts set value='+2348012345678' where channel='whatsapp'`);
await t('admin saves email and switches it on', true, ADM, `update support_contacts set value='help@x.com', enabled=true where channel='email'`, (r) => r.n === 1);
await t('admin saves WhatsApp but leaves it off', true, ADM, `update support_contacts set value='2348012345678' where channel='whatsapp'`, (r) => r.n === 1);
await t('guests see only the switched-on contact', true, null, `select channel from support_contacts`, (r) => r.rows.length === 1 && r.rows[0].channel === 'email');
await t('A sees only the switched-on contact', true, A, `select channel from support_contacts`, (r) => r.rows.length === 1);
await t('admin sees both contacts', true, ADM, `select channel from support_contacts`, (r) => r.rows.length === 2);
await t('the meal photo bucket is public and capped at 5 MB', true, null, `select public, file_size_limit from storage.buckets where id='meal-images'`, (r) => r.rows[0]?.public === true && Number(r.rows[0]?.file_size_limit) === 5242880, 'owner');
await t('A cannot upload a meal photo', false, A, `insert into storage.objects (bucket_id, name) values ('meal-images', 'a.jpg')`);
await t('guests cannot upload a meal photo', false, null, `insert into storage.objects (bucket_id, name) values ('meal-images', 'a.jpg')`);
await t('admin uploads a meal photo', true, ADM, `insert into storage.objects (bucket_id, name) values ('meal-images', 'a.jpg')`, (r) => r.n === 1);
await t('A cannot replace a meal photo', true, A, `update storage.objects set name='b.jpg' where bucket_id='meal-images'`, (r) => r.n === 0);
await t('A cannot remove a meal photo', true, A, `delete from storage.objects where bucket_id='meal-images'`, (r) => r.n === 0);
await t('admin saves a photo and cuisine on a recipe', true, ADM, `update catalog_recipes set image_url='https://x.supabase.co/storage/v1/object/public/meal-images/a.jpg', cuisine='Yoruba' where name='Ugba Salad' returning image_url`, (r) => r.rows[0]?.image_url?.endsWith('/a.jpg'));
await t('A saves health conditions on their own profile', true, A, `update profiles set health_conditions=array['diabetes','ulcer'] where id='${A}' returning health_conditions`, (r) => r.rows[0]?.health_conditions?.length === 2);
await t('B cannot set health conditions on A profile', true, B, `update profiles set health_conditions=array['ulcer'] where id='${A}'`, (r) => r.n === 0);
await t('A profile has no child ages by default', true, A, `select household_child_ages from profiles where id='${A}'`, (r) => Array.isArray(r.rows[0]?.household_child_ages) && r.rows[0].household_child_ages.length === 0);
await t('A saves child ages on their own profile', true, A, `update profiles set household_child_ages=array[3,9]::smallint[] where id='${A}' returning household_child_ages`, (r) => r.rows[0]?.household_child_ages?.join(',') === '3,9');
await t('Child ages above 17 are rejected', false, A, `update profiles set household_child_ages=array[18]::smallint[] where id='${A}'`);
await t('Negative child ages are rejected', false, A, `update profiles set household_child_ages=array[-1]::smallint[] where id='${A}'`);
await t('B cannot set child ages on A profile', true, B, `update profiles set household_child_ages=array[5]::smallint[] where id='${A}'`, (r) => r.n === 0);
