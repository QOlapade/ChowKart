// Run: npm run test:prices
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  BASELINE_PRICE_DATE,
  DEFAULT_MARKET_ID,
  FOOD_CATALOG,
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
} from '../src/data/nigerianCatalog.js';
import {
  canonicalMarketPriceId,
  computePriceTrend,
  findBestMarketPrice,
  findMatchingMarket,
  mergeMarketPrices,
  isUsableMarketPrice,
  validatePriceObservation,
} from '../src/lib/marketPrices.js';
import { generatePlan, lookupItemPrice } from '../src/lib/plannerEngine.js';
import type { MarketPrice } from '../src/types/chowkart';

const ROOT = path.resolve(import.meta.dirname, '..');

function makeDbPrice(overrides: Partial<MarketPrice> = {}): MarketPrice {
  return {
    id: 'mp_1764800000000',
    marketId: DEFAULT_MARKET_ID,
    marketName: 'Mile 12 International Market',
    locationArea: 'Ketu / Mile 12, Lagos',
    foodItemName: 'Rice (Local / Long Grain)',
    category: 'Grains & Staples',
    unit: 'derica',
    priceMin: 2100,
    priceMax: 2400,
    previousPriceAvg: 1550,
    priceTrend: 'increased',
    verificationStatus: 'Verified Price',
    sourceLabel: 'Verified Price · Mile 12 International Market',
    recordedAt: '2026-12-03',
    ...overrides,
  };
}

test('mergeMarketPrices replaces sample row by (marketId, foodItemName) with zero duplicates', () => {
  const dbRice = makeDbPrice();
  const merged = mergeMarketPrices(SAMPLE_MARKET_PRICES, [dbRice]);

  const mile12Rice = merged.filter(
    (p) => p.marketId === DEFAULT_MARKET_ID && p.foodItemName.toLowerCase() === 'rice (local / long grain)'
  );
  assert.equal(mile12Rice.length, 1, 'should not keep duplicate sample + DB rows');
  assert.equal(mile12Rice[0].id, dbRice.id);
  assert.equal(mile12Rice[0].priceMin, 2100);
  assert.equal(mile12Rice[0].priceMax, 2400);
  assert.equal(mile12Rice[0].verificationStatus, 'Verified Price');
  assert.equal(merged.length, SAMPLE_MARKET_PRICES.length);
});

test('mergeMarketPrices keeps newest DB row and higher verification tier when multiple DB rows exist', () => {
  const older = makeDbPrice({
    id: 'mp_old',
    priceMin: 1800,
    priceMax: 2000,
    recordedAt: '2026-12-01',
    verificationStatus: 'Partner Supermarket',
  });
  const newerVerified = makeDbPrice({
    id: 'mp_new_verified',
    priceMin: 2200,
    priceMax: 2500,
    recordedAt: '2026-12-03',
    verificationStatus: 'Verified Price',
  });
  const newerPartner = makeDbPrice({
    id: 'mp_new_partner',
    priceMin: 2300,
    priceMax: 2600,
    recordedAt: '2026-12-03',
    verificationStatus: 'Partner Supermarket',
  });

  const merged = mergeMarketPrices(SAMPLE_MARKET_PRICES, [older, newerVerified, newerPartner]);
  const hit = merged.find(
    (p) => p.marketId === DEFAULT_MARKET_ID && p.foodItemName === 'Rice (Local / Long Grain)'
  );
  assert.equal(hit?.id, 'mp_new_partner');
  assert.equal(hit?.priceMin, 2300);
});

test('mergeMarketPrices handles offline-cached mixed sample + DB arrays without letting sample win', () => {
  const dbRice = makeDbPrice({ id: 'vp_contrib_1', priceMin: 1950, priceMax: 2150 });
  const offlineCache = [...SAMPLE_MARKET_PRICES, dbRice];

  const merged = mergeMarketPrices(SAMPLE_MARKET_PRICES, offlineCache);
  const hits = merged.filter(
    (p) => p.marketId === DEFAULT_MARKET_ID && p.foodItemName === 'Rice (Local / Long Grain)'
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'vp_contrib_1');
  assert.equal(hits[0].priceMin, 1950);
});

test('findBestMarketPrice and lookupItemPrice prefer live DB prices even in unmerged arrays', () => {
  const dbRice = makeDbPrice({ priceMin: 2450, priceMax: 2750, recordedAt: '2026-12-03' });
  // Intentionally append DB row AFTER sample rows to simulate old shadowing bug
  const unmerged = [...SAMPLE_MARKET_PRICES, dbRice];

  const best = findBestMarketPrice('rice (local / long grain)', DEFAULT_MARKET_ID, 'derica', unmerged);
  assert.equal(best?.id, dbRice.id);

  const lookedUp = lookupItemPrice('Rice (Local / Long Grain)', DEFAULT_MARKET_ID, 'derica', unmerged);
  assert.equal(lookedUp.unitPriceMin, 2450);
  assert.equal(lookedUp.unitPriceMax, 2750);
  assert.equal(lookedUp.priceSource, 'Verified Price');
  assert.equal(lookedUp.priceUpdatedAt, '2026-12-03');
});

test('generatePlan uses live DB market prices instead of shadowed sample baselines', () => {
  const dbOverrides: MarketPrice[] = [
    makeDbPrice({
      id: 'mp_live_rice',
      foodItemName: 'Rice (Local / Long Grain)',
      unit: 'derica',
      priceMin: 3000,
      priceMax: 3400,
    }),
    makeDbPrice({
      id: 'mp_live_beans',
      foodItemName: 'Honey Beans (Oloyin)',
      unit: 'derica',
      priceMin: 2800,
      priceMax: 3200,
    }),
  ];
  const merged = mergeMarketPrices(SAMPLE_MARKET_PRICES, dbOverrides);
  const res = generatePlan(
    {
      userId: 'u-1',
      totalBudget: 25000,
      durationDays: 3,
      selectedDays: ['Mon', 'Tue', 'Wed'],
      householdAdults: 1,
      householdChildren: 0,
      locationArea: 'Ikeja',
      marketId: DEFAULT_MARKET_ID,
      marketName: 'Mile 12 International Market',
      dietType: 'none',
      allergies: [],
      dislikes: [],
      pantryItems: [],
    },
    merged
  );

  const riceItem = res.groceryItems.find((g) => g.name === 'Rice (Local / Long Grain)');
  const beansItem = res.groceryItems.find((g) => g.name === 'Honey Beans (Oloyin)');
  assert.ok(riceItem || beansItem, 'plan should include at least one overridden staple');
  if (riceItem) {
    assert.equal(riceItem.priceSource, 'Verified Price');
    assert.equal(riceItem.unitPriceMin, 3000);
    assert.equal(riceItem.unitPriceMax, 3400);
  }
  if (beansItem) {
    assert.equal(beansItem.priceSource, 'Verified Price');
    assert.equal(beansItem.unitPriceMin, 2800);
    assert.equal(beansItem.unitPriceMax, 3200);
  }
});

test('computePriceTrend calculates FR-17 increased, reduced, stable, and unit-converted averages', () => {
  const riceCatalog = FOOD_CATALOG.find((f) => f.name === 'Rice (Local / Long Grain)');
  const prev = makeDbPrice({ unit: 'derica', priceMin: 1400, priceMax: 1600 }); // avg = 1500

  assert.deepEqual(computePriceTrend(1700, 1900, 'derica', prev, riceCatalog), {
    previousPriceAvg: 1500,
    priceTrend: 'increased',
  });
  assert.deepEqual(computePriceTrend(1200, 1350, 'derica', prev, riceCatalog), {
    previousPriceAvg: 1500,
    priceTrend: 'reduced',
  });
  assert.deepEqual(computePriceTrend(1490, 1510, 'derica', prev, riceCatalog), {
    previousPriceAvg: 1500,
    priceTrend: 'stable',
  });
  assert.deepEqual(computePriceTrend(1500, 1700, 'derica', undefined, riceCatalog), {
    previousPriceAvg: null,
    priceTrend: 'stable',
  });

  // Unit conversion: mudu = 1.4x derica -> previous avg in mudu = 2100
  const converted = computePriceTrend(2300, 2600, 'mudu', prev, riceCatalog);
  assert.equal(converted.previousPriceAvg, 2100);
  assert.equal(converted.priceTrend, 'increased');

  const incompatible = computePriceTrend(2300, 2600, 'crate', prev, riceCatalog);
  assert.deepEqual(incompatible, { previousPriceAvg: null, priceTrend: 'stable' });
});

test('findMatchingMarket matches trimmed names and never falls back to Mile 12 on unknown markets', () => {
  const m = findMatchingMarket('  mile 12 international market  ', SAMPLE_MARKETS);
  assert.equal(m?.id, DEFAULT_MARKET_ID);

  const missing = findMatchingMarket('Unknown New Market XYZ', SAMPLE_MARKETS);
  assert.equal(missing, undefined);
});

test('canonicalMarketPriceId is deterministic and respects DB id length constraints', () => {
  const a = canonicalMarketPriceId('mkt_mile12', 'Rice (Local / Long Grain)');
  const b = canonicalMarketPriceId('mkt_mile12', '  rice (local / long grain)  ');
  assert.equal(a, b);
  assert.ok(a.startsWith('mp_mkt_mile12_'));
  assert.ok(a.length <= 200);
});

test('PlanContext, chowieContext, and AdminPricesPage wire live price merging without Mile 12 fallback', () => {
  const planSrc = fs.readFileSync(path.join(ROOT, 'src/context/PlanContext.tsx'), 'utf8');
  assert.match(planSrc, /mergeMarketPrices\(SAMPLE_MARKET_PRICES/);

  const chowieCtxSrc = fs.readFileSync(path.join(ROOT, 'server/chowieContext.ts'), 'utf8');
  assert.match(chowieCtxSrc, /mergeMarketPrices\(SAMPLE_MARKET_PRICES/);

  const adminSrc = fs.readFileSync(path.join(ROOT, 'src/pages/AdminPricesPage.tsx'), 'utf8');
  assert.match(adminSrc, /findMatchingMarket\(c\.marketName, markets\)/);
  assert.match(adminSrc, /computePriceTrend\(/);
  assert.doesNotMatch(adminSrc, /c\.marketName\.toLowerCase\(\)\)\s*\|\|\s*markets\[0\]/);
  assert.doesNotMatch(adminSrc, /const mkt = markets\.find\(\(m\) => m\.id === mktId\) \|\| markets\[0\]/);
  assert.match(adminSrc, /validatePriceObservation\(/);
});

test('market price lookup never attributes another market price to the selected market', () => {
  const otherMarketPrice = makeDbPrice({ marketId: 'mkt_port_harcourt', marketName: 'Mile 1 Market' });
  assert.equal(
    findBestMarketPrice('Rice (Local / Long Grain)', DEFAULT_MARKET_ID, 'derica', [otherMarketPrice]),
    undefined
  );
  assert.equal(
    findBestMarketPrice('Rice (Local / Long Grain)', '', 'derica', [otherMarketPrice]),
    undefined
  );
});

test('market price lookup accepts only exact or catalogue-convertible units', () => {
  const riceCatalog = FOOD_CATALOG.find((f) => f.name === 'Rice (Local / Long Grain)');
  const dericaPrice = makeDbPrice({ unit: 'derica' });
  assert.equal(
    findBestMarketPrice('Rice (Local / Long Grain)', DEFAULT_MARKET_ID, 'mudu', [dericaPrice], riceCatalog)?.id,
    dericaPrice.id
  );
  assert.equal(
    findBestMarketPrice('Rice (Local / Long Grain)', DEFAULT_MARKET_ID, 'crate', [dericaPrice], riceCatalog),
    undefined
  );
});

test('lookupItemPrice uses an explicitly labelled sample estimate when selected-market evidence is absent', () => {
  const otherMarketPrice = makeDbPrice({ marketId: 'mkt_port_harcourt', marketName: 'Mile 1 Market' });
  const lookedUp = lookupItemPrice('Rice (Local / Long Grain)', DEFAULT_MARKET_ID, 'derica', [otherMarketPrice]);
  assert.equal(lookedUp.priceSource, 'Sample Price');
  assert.equal(lookedUp.priceUpdatedAt, BASELINE_PRICE_DATE);
  assert.notEqual(lookedUp.unitPriceMin, otherMarketPrice.priceMin);
});


test('price observation validation rejects impossible values and future or malformed dates', () => {
  assert.deepEqual(validatePriceObservation(100, 150, '2026-12-15', '2026-12-15'), { valid: true });
  assert.equal(validatePriceObservation(0, 150, '2026-12-15', '2026-12-15').valid, false);
  assert.equal(validatePriceObservation(200, 150, '2026-12-15', '2026-12-15').valid, false);
  assert.equal(validatePriceObservation(Number.NaN, 150, '2026-12-15', '2026-12-15').valid, false);
  assert.equal(validatePriceObservation(100, 150, '2026-02-30', '2026-12-15').valid, false);
  assert.equal(validatePriceObservation(100, 150, 'not-a-date', '2026-12-15').valid, false);
  assert.equal(validatePriceObservation(100, 150, '2026-12-16', '2026-12-15').valid, false);
});


test('invalid or future-dated market price rows are excluded from shopper-facing data', () => {
  const valid = makeDbPrice();
  const zeroPrice = makeDbPrice({ id: 'mp_zero', priceMin: 0, priceMax: 0 });
  const inverted = makeDbPrice({ id: 'mp_inverted', priceMin: 2400, priceMax: 2100 });
  const future = makeDbPrice({ id: 'mp_future', recordedAt: '2099-01-01' });
  assert.equal(isUsableMarketPrice(valid), true);
  assert.equal(isUsableMarketPrice(zeroPrice), false);
  assert.equal(isUsableMarketPrice(inverted), false);
  assert.equal(isUsableMarketPrice(future), false);
  const merged = mergeMarketPrices([], [valid, zeroPrice, inverted, future]);
  assert.deepEqual(merged.map((p) => p.id), [valid.id]);
});
