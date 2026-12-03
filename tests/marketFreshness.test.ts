import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BASELINE_PRICE_DATE,
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
} from '../src/data/nigerianCatalog';
import {
  STALE_AFTER_DAYS,
  daysSince,
  formatAgo,
  isOlderThan14Days,
  marketFreshnessSummary,
  marketLastUpdated,
} from '../src/lib/marketFreshness';
import { lookupItemPrice } from '../src/lib/plannerEngine';
import type { Market, MarketPrice } from '../src/types/chowkart';

const BASE_MARKET: Market = {
  id: 'mkt_test_lagos',
  name: 'Test Lagos Market',
  type: 'Open Market',
  state: 'Lagos',
  city: 'Lagos',
  area: 'Yaba',
  partnerStatus: 'Baseline',
  isVerified: true,
  verifiedVendorsCount: 2,
  lastUpdated: BASELINE_PRICE_DATE,
};

function makePrice(overrides: Partial<MarketPrice>): MarketPrice {
  return {
    id: 'mp_test_1',
    marketId: BASE_MARKET.id,
    marketName: BASE_MARKET.name,
    locationArea: BASE_MARKET.area,
    foodItemName: 'Rice (Local / Long Grain)',
    category: 'Grains & Staples',
    unit: 'Derica',
    priceMin: 1100,
    priceMax: 1300,
    priceTrend: 'stable',
    verificationStatus: 'Verified Price',
    sourceLabel: 'Admin Verified',
    recordedAt: '2026-12-05',
    ...overrides,
  };
}

test('daysSince and isOlderThan14Days evaluate deterministically against referenceDate', () => {
  assert.equal(STALE_AFTER_DAYS, 14);
  assert.equal(daysSince('2026-12-03', '2026-12-03'), 0);
  assert.equal(daysSince('2026-12-03', '2026-12-11'), 8);
  assert.equal(daysSince('2026-12-03', new Date('2026-12-17T12:00:00Z')), 14);
  assert.equal(daysSince('2026-12-03', Date.parse('2026-12-18T00:00:00Z')), 15);
  assert.equal(daysSince('2026-12-20', '2026-12-11'), 0);
  assert.equal(daysSince('', '2026-12-11'), null);
  assert.equal(daysSince('not-a-date', '2026-12-11'), null);

  // Boundary: 14 days is still fresh; 15 days is stale.
  assert.equal(isOlderThan14Days('2026-12-03', '2026-12-17'), false);
  assert.equal(isOlderThan14Days('2026-12-03', '2026-12-18'), true);
  assert.equal(isOlderThan14Days(null, '2026-12-18'), false);
});

test('formatAgo uses explicit referenceDate', () => {
  assert.equal(formatAgo('2026-12-11', '2026-12-11'), 'today');
  assert.equal(formatAgo('2026-12-10', '2026-12-11'), 'yesterday');
  assert.equal(formatAgo('2026-12-03', '2026-12-11'), '8 days ago');
  assert.equal(formatAgo(null, '2026-12-11'), '');
});

test('marketLastUpdated and marketFreshnessSummary distinguish real DB prices from sample baselines', () => {
  const sampleOnly: MarketPrice[] = [
    makePrice({
      id: 'sp_mkt_test_lagos_0',
      verificationStatus: 'Sample Price',
      recordedAt: BASELINE_PRICE_DATE,
    }),
  ];
  const sampleSummary = marketFreshnessSummary(BASE_MARKET, sampleOnly, '2026-12-11');
  assert.equal(sampleSummary.lastUpdated, BASELINE_PRICE_DATE);
  assert.equal(sampleSummary.allSample, true);
  assert.equal(sampleSummary.verifiedCount, 0);
  assert.equal(sampleSummary.staleCount, 0);
  assert.equal(sampleSummary.isStale, false);

  // One fresh real price alongside two stale real prices must still expose staleCount = 2.
  const mixedReal: MarketPrice[] = [
    makePrice({ id: 'mp_fresh', foodItemName: 'Rice', recordedAt: '2026-12-10' }),
    makePrice({ id: 'mp_old_1', foodItemName: 'Beans', recordedAt: '2026-11-10' }),
    makePrice({ id: 'mp_old_2', foodItemName: 'Garri', recordedAt: '2026-11-15' }),
    makePrice({
      id: 'sp_mkt_test_lagos_99',
      foodItemName: 'Palm Oil',
      verificationStatus: 'Sample Price',
      recordedAt: '2026-12-11',
    }),
  ];
  const mixedSummary = marketFreshnessSummary(BASE_MARKET, mixedReal, '2026-12-11');
  assert.equal(mixedSummary.lastUpdated, '2026-12-10');
  assert.equal(mixedSummary.allSample, false);
  assert.equal(mixedSummary.verifiedCount, 3);
  assert.equal(mixedSummary.staleCount, 2);
  assert.equal(mixedSummary.isStale, false);

  // If all real DB prices are stale, a newer baseline market.lastUpdated must not mask them.
  const allRealStale: MarketPrice[] = [
    makePrice({ id: 'mp_stale_1', foodItemName: 'Rice', recordedAt: '2026-11-10' }),
    makePrice({ id: 'mp_stale_2', foodItemName: 'Beans', recordedAt: '2026-11-12' }),
  ];
  assert.equal(marketLastUpdated(BASE_MARKET, allRealStale), '2026-11-12');
  const staleSummary = marketFreshnessSummary(BASE_MARKET, allRealStale, '2026-12-11');
  assert.equal(staleSummary.lastUpdated, '2026-11-12');
  assert.equal(staleSummary.staleCount, 2);
  assert.equal(staleSummary.isStale, true);
});

test('all 22 baseline sample markets and prices use BASELINE_PRICE_DATE and stay fresh on Demo Day (2026-12-11)', () => {
  assert.equal(SAMPLE_MARKETS.length, 22);
  for (const m of SAMPLE_MARKETS) {
    assert.equal(m.lastUpdated, BASELINE_PRICE_DATE, `${m.id} should use BASELINE_PRICE_DATE`);
    const demoSummary = marketFreshnessSummary(m, SAMPLE_MARKET_PRICES, '2026-12-11');
    assert.equal(demoSummary.isStale, false, `${m.id} should be fresh on Demo Day 2026-12-11`);
    assert.equal(demoSummary.allSample, true, `${m.id} baseline should be marked allSample`);

    const laterSummary = marketFreshnessSummary(m, SAMPLE_MARKET_PRICES, '2026-12-20');
    assert.equal(laterSummary.isStale, true, `${m.id} should be stale after 14 days`);
  }

  for (const p of SAMPLE_MARKET_PRICES) {
    assert.equal(p.recordedAt, BASELINE_PRICE_DATE);
  }

  // Fallback price in lookupItemPrice also uses BASELINE_PRICE_DATE.
  const fallback = lookupItemPrice('Nonexistent Exotic Ingredient', 'mkt_mile12_lagos', 'Derica', []);
  assert.equal(fallback.priceUpdatedAt, BASELINE_PRICE_DATE);

  // Seed SQL matches refreshed baseline dates (no stale November 2026 dates left).
  const seedSql = fs.readFileSync(path.resolve('supabase/seed.sql'), 'utf8');
  assert.doesNotMatch(seedSql, /'2026-11-\d{2}'/);
  assert.ok(seedSql.includes(`'${BASELINE_PRICE_DATE}'`));
});
