// Run: npm run test:marketsplit
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { FOOD_CATALOG, SAMPLE_MARKET_PRICES, SAMPLE_MARKETS, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';

const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const byId = (id: string) => SAMPLE_MARKETS.find((m) => m.id === id);

const OLD_NAMES = [
  'Onitsha / Eke Awka Market',
  'Hubmart / Justrite (Yaba & Surulere)',
  'Sabon Gari / Dawanau Market',
  'Kaduna Central / Barnawa Market',
  'Mile 1 / Creek Road Market',
  'Ogbete Main Market & Roban Stores',
  'Tejuosho / Oyingbo Market',
  'New Benin / Oba Market',
];

// [id kept for the first market, new id, first name, second name]
const SPLITS = [
  ['mkt_onitsha_anambra', 'mkt_eke_awka_anambra', 'Onitsha Main Market', 'Eke Awka Market'],
  ['mkt_hubmart_yaba', 'mkt_justrite_lagos', 'Hubmart Supermarket', 'Justrite Supermarket'],
  ['mkt_sabon_gari_kano', 'mkt_dawanau_kano', 'Sabon Gari Market', 'Dawanau Market'],
  ['mkt_barnawa_kaduna', 'mkt_kaduna_central', 'Barnawa Market', 'Kaduna Central Market'],
  ['mkt_mile1_ph', 'mkt_creek_road_ph', 'Mile 1 Market', 'Creek Road Market'],
  ['mkt_ogbete_enugu', 'mkt_roban_enugu', 'Ogbete Main Market', 'Roban Stores'],
  ['mkt_tejuosho_yaba', 'mkt_oyingbo_lagos', 'Tejuosho Market', 'Oyingbo Market'],
  ['mkt_new_benin_edo', 'mkt_oba_benin', 'New Benin Market', 'Oba Market'],
] as const;

test('no market name joins two venues any more', () => {
  const names = SAMPLE_MARKETS.map((m) => m.name);
  for (const old of OLD_NAMES) assert.ok(!names.includes(old), old);
  assert.equal(SAMPLE_MARKETS.length, 30);
  assert.equal(new Set(SAMPLE_MARKETS.map((m) => m.id)).size, 30);
});

test('each split keeps the old id for the first market and adds a sibling in the same place', () => {
  for (const [keptId, newId, first, second] of SPLITS) {
    const a = byId(keptId);
    const b = byId(newId);
    assert.equal(a?.name, first);
    assert.equal(b?.name, second);
    assert.deepEqual([b?.state, b?.city, b?.area], [a?.state, a?.city, a?.area], second);
  }
  assert.equal(byId('mkt_roban_enugu')?.type, 'Supermarket');
  assert.equal(byId('mkt_ogbete_enugu')?.type, 'Open Market');
});

test('every market has sample prices', () => {
  for (const m of SAMPLE_MARKETS) {
    assert.ok(SAMPLE_MARKET_PRICES.some((p) => p.marketId === m.id), m.id);
  }
});

test('seed.sql lists exactly the same markets as the app', () => {
  const seed = read('../supabase/seed.sql');
  for (const m of SAMPLE_MARKETS) {
    assert.ok(seed.includes(`('${m.id}', '${m.name.replace(/'/g, "''")}', '${m.type}', '${m.state}'`), m.id);
  }
  for (const old of OLD_NAMES) assert.ok(!seed.includes(old), old);
  assert.equal((seed.match(/\('mkt_/g) || []).length, 30);
});

test('the migration renames in place and adds siblings; it never deletes', async () => {
  const sql = read('../supabase/migrations/20261204000200_split_merged_markets.sql');
  assert.ok(!/\b(delete|truncate|drop)\b/i.test(sql.replace(/--.*$/gm, '')));

  const db = new PGlite();
  await db.exec(`
    create table public.markets (id text primary key, name text, type text, state text, city text, area text, address text,
      partner_status text, is_verified boolean, verified_vendors_count integer, last_updated date);
    create table public.market_prices (id text primary key, market_id text references public.markets(id) on delete cascade);
    create table public.plans (id text primary key, market_id text, market_name text);
  `);
  const oldRows: Array<[string, string, string]> = [
    ['mkt_onitsha_anambra', 'Onitsha / Eke Awka Market', 'Open Market'],
    ['mkt_hubmart_yaba', 'Hubmart / Justrite (Yaba & Surulere)', 'Supermarket'],
    ['mkt_sabon_gari_kano', 'Sabon Gari / Dawanau Market', 'Open Market'],
    ['mkt_barnawa_kaduna', 'Kaduna Central / Barnawa Market', 'Open Market'],
    ['mkt_mile1_ph', 'Mile 1 / Creek Road Market', 'Open Market'],
    ['mkt_ogbete_enugu', 'Ogbete Main Market & Roban Stores', 'Open Market'],
    ['mkt_tejuosho_yaba', 'Tejuosho / Oyingbo Market', 'Open Market'],
    ['mkt_new_benin_edo', 'New Benin / Oba Market', 'Open Market'],
  ];
  for (const [id, name, type] of oldRows) {
    await db.query(
      `insert into public.markets values ($1,$2,$3,'S','C','A',null,'Baseline',false,0,'2026-12-03')`,
      [id, name, type]
    );
  }
  await db.exec(`
    insert into public.markets values ('mkt_mile12_lagos','Mile 12 International Market','Open Market','Lagos','Lagos','Ketu','',null,false,0,'2026-12-03');
    insert into public.market_prices values ('p1','mkt_mile1_ph');
    insert into public.plans values ('plan1','mkt_mile1_ph','Mile 1 / Creek Road Market');
  `);

  await db.exec(sql);
  await db.exec(sql);

  const rows = (await db.query<{ id: string; name: string; type: string; area: string }>(
    'select id, name, type, area from public.markets order by id'
  )).rows;
  assert.equal(rows.length, 17);
  const get = (id: string) => rows.find((r) => r.id === id);
  for (const [keptId, newId, first, second] of SPLITS) {
    assert.equal(get(keptId)?.name, first);
    assert.equal(get(newId)?.name, second);
    assert.equal(get(newId)?.area, 'A');
  }
  assert.equal(get('mkt_roban_enugu')?.type, 'Supermarket');
  assert.equal(get('mkt_mile12_lagos')?.name, 'Mile 12 International Market');
  assert.equal((await db.query('select 1 from public.market_prices where market_id = $1', ['mkt_mile1_ph'])).rows.length, 1);
  assert.equal((await db.query('select 1 from public.plans where market_id = $1', ['mkt_mile1_ph'])).rows.length, 1);
});

test('Sweet Oranges and Watermelon Slice are two foods, and the ogi recipe uses oranges only', () => {
  const names = FOOD_CATALOG.map((f) => f.name);
  assert.ok(names.includes('Sweet Oranges'));
  assert.ok(names.includes('Watermelon Slice'));
  assert.ok(!names.some((n) => n.includes('Sweet Oranges /')));
  const ogi = SAMPLE_MEAL_TEMPLATES.find((t) => t.name === 'Warm Ogi & Fresh Sweet Oranges')!;
  const items = ogi.ingredients.map((i) => i.itemName);
  assert.ok(items.includes('Sweet Oranges'));
  assert.ok(!items.includes('Watermelon Slice'));
  for (const food of ['Sweet Oranges', 'Watermelon Slice']) {
    assert.ok(SAMPLE_MARKET_PRICES.some((p) => p.foodItemName === food), food);
  }
});
