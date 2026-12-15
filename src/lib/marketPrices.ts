import type { FoodCatalogItem, Market, MarketPrice } from '../types/chowkart';

/**
 * Shared live market-price merging, lookup, and trend helpers.
 *
 * Used identically in the browser (PlanContext, plannerEngine, AdminPricesPage,
 * MarketsPricePage) and on the server (server/chowieContext.ts) so admin-saved
 * and approved DB prices ALWAYS override static sample baselines by
 * `(marketId, foodItemName)` rather than by synthetic `id`.
 */

const VERIFICATION_PRIORITY: Record<MarketPrice['verificationStatus'], number> = {
  'Partner Supermarket': 4,
  'Verified Price': 3,
  'Community Unverified': 2,
  'Sample Price': 1,
};

export function normalizeFoodKey(name: string): string {
  const trimmed = String(name || '').trim().toLowerCase();
  return trimmed.includes('  ') || /\t|\n/.test(trimmed) ? trimmed.replace(/\s+/g, ' ') : trimmed;
}

export function normalizeUnitKey(unit: string): string {
  const trimmed = String(unit || '').trim().toLowerCase();
  return trimmed.includes('  ') || /\t|\n/.test(trimmed) ? trimmed.replace(/\s+/g, ' ') : trimmed;
}

export function marketPriceKey(marketId: string, foodItemName: string): string {
  return `${String(marketId || '').trim().toLowerCase()}::${normalizeFoodKey(foodItemName)}`;
}

/** True when a price row is one of the built-in synthetic sample baselines. */
export function isSamplePrice(price: Pick<MarketPrice, 'id' | 'verificationStatus'>): boolean {
  return price.verificationStatus === 'Sample Price' && String(price.id || '').startsWith('sp_');
}

/**
 * Deterministic canonical DB row ID for `(marketId, foodItemName)` so repeated
 * admin updates or approved contributions overwrite the item's live price row
 * cleanly instead of accumulating duplicate rows in `public.market_prices`.
 */
export function canonicalMarketPriceId(marketId: string, foodItemName: string): string {
  const mktSlug = String(marketId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const itemSlug = normalizeFoodKey(foodItemName)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const combined = `mp_${mktSlug}_${itemSlug}`;
  return combined.slice(0, 190);
}

/**
 * Positive when `a` should take precedence over `b` for the same food/market:
 * 1. Real DB rows always beat synthetic `sp_` sample rows.
 * 2. Newer `recordedAt` date wins.
 * 3. Higher verification trust wins (Partner Supermarket > Verified > Community > Sample).
 * 4. Lexicographically higher `id` breaks ties deterministically.
 */
export function compareMarketPricePrecedence(a: MarketPrice, b: MarketPrice): number {
  const aSample = isSamplePrice(a);
  const bSample = isSamplePrice(b);
  if (aSample !== bSample) return aSample ? -1 : 1;

  const dateA = String(a.recordedAt || '');
  const dateB = String(b.recordedAt || '');
  if (dateA !== dateB) return dateA > dateB ? 1 : -1;

  const prioA = VERIFICATION_PRIORITY[a.verificationStatus] ?? 0;
  const prioB = VERIFICATION_PRIORITY[b.verificationStatus] ?? 0;
  if (prioA !== prioB) return prioA - prioB;

  if (a.id !== b.id) return a.id > b.id ? 1 : -1;
  return 0;
}

/** SRS FR-20: maximum number of verified vendors allowed per market. */
export const MAX_VERIFIED_VENDORS_PER_MARKET = 5;

/** True when a market price is approved for shoppers (FR-16). Pending/rejected team drafts are excluded. */
export function isApprovedMarketPrice(price: Pick<MarketPrice, 'approvalStatus'>): boolean {
  return !price.approvalStatus || price.approvalStatus === 'approved';
}

/**
 * Merge static sample prices with live DB (or offline-cached) prices.
 *
 * Unapproved (`pending` / `rejected`) team drafts are excluded (FR-16). Real DB
 * rows are deduplicated by `(marketId, normalizedFoodName)` keeping the
 * highest-precedence record, placed FIRST, and any matching sample row is
 * suppressed so callers never see shadowed sample prices or duplicate entries.
 */
export function mergeMarketPrices(
  samplePrices: MarketPrice[],
  remotePrices: MarketPrice[]
): MarketPrice[] {
  const realByKey = new Map<string, MarketPrice>();
  const sampleByKey = new Map<string, MarketPrice>();

  for (const sp of samplePrices) {
    if (!isUsableMarketPrice(sp)) continue;
    const key = marketPriceKey(sp.marketId, sp.foodItemName);
    const existing = sampleByKey.get(key);
    if (!existing || compareMarketPricePrecedence(sp, existing) > 0) {
      sampleByKey.set(key, sp);
    }
  }

  for (const rp of remotePrices) {
    if (!isApprovedMarketPrice(rp) || !isUsableMarketPrice(rp)) continue;
    const key = marketPriceKey(rp.marketId, rp.foodItemName);
    if (isSamplePrice(rp)) {
      // Cached sample rows belong in the sample bucket so real DB rows always win.
      const existingSample = sampleByKey.get(key);
      if (!existingSample || compareMarketPricePrecedence(rp, existingSample) > 0) {
        sampleByKey.set(key, rp);
      }
      continue;
    }
    const existingReal = realByKey.get(key);
    if (!existingReal || compareMarketPricePrecedence(rp, existingReal) > 0) {
      realByKey.set(key, rp);
    }
  }

  const out: MarketPrice[] = [...realByKey.values()];
  for (const [key, sp] of sampleByKey) {
    if (!realByKey.has(key)) out.push(sp);
  }
  return out;
}

interface PriceIndex {
  length: number;
  byMarketFood: Map<string, MarketPrice[]>;
  byFood: Map<string, MarketPrice[]>;
}

const priceIndexCache = new WeakMap<MarketPrice[], PriceIndex>();

function getPriceIndex(allPrices: MarketPrice[]): PriceIndex {
  const cached = priceIndexCache.get(allPrices);
  if (cached && cached.length === allPrices.length) return cached;

  const byMarketFood = new Map<string, MarketPrice[]>();
  const byFood = new Map<string, MarketPrice[]>();

  for (const p of allPrices) {
    if (!isUsableMarketPrice(p)) continue;
    const foodKey = normalizeFoodKey(p.foodItemName);
    const mfKey = `${String(p.marketId || '').trim().toLowerCase()}::${foodKey}`;

    let mfList = byMarketFood.get(mfKey);
    if (!mfList) {
      mfList = [];
      byMarketFood.set(mfKey, mfList);
    }
    mfList.push(p);

    let fList = byFood.get(foodKey);
    if (!fList) {
      fList = [];
      byFood.set(foodKey, fList);
    }
    fList.push(p);
  }

  const index: PriceIndex = { length: allPrices.length, byMarketFood, byFood };
  priceIndexCache.set(allPrices, index);
  return index;
}

function unitMultiplier(catalogItem: FoodCatalogItem | undefined, unit: string): number | undefined {
  if (!catalogItem) return undefined;
  const key = normalizeUnitKey(unit);
  const entry = Object.entries(catalogItem.unitMultipliers).find(([name]) => normalizeUnitKey(name) === key);
  const multiplier = entry?.[1];
  return typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier > 0 ? multiplier : undefined;
}

/** Convert a price quoted in `fromUnit` into `toUnit`; null means no evidenced conversion. */
export function marketPriceUnitRatio(
  catalogItem: FoodCatalogItem | undefined,
  fromUnit: string,
  toUnit: string
): number | null {
  if (normalizeUnitKey(fromUnit) === normalizeUnitKey(toUnit)) return 1;
  const from = unitMultiplier(catalogItem, fromUnit);
  const to = unitMultiplier(catalogItem, toUnit);
  if (!from || !to) return null;
  return to / from;
}

function pickHighestPrecedence(
  candidates: MarketPrice[],
  targetUnit: string,
  catalogItem?: FoodCatalogItem
): MarketPrice | undefined {
  const compatible = candidates.filter((p) => marketPriceUnitRatio(catalogItem, p.unit, targetUnit) !== null);
  if (compatible.length === 0) return undefined;
  const real = compatible.filter((p) => !isSamplePrice(p));
  const pool = real.length > 0 ? real : compatible;
  const sameUnit = pool.filter((p) => normalizeUnitKey(p.unit) === normalizeUnitKey(targetUnit));
  const narrowed = sameUnit.length > 0 ? sameUnit : pool;

  let best = narrowed[0];
  for (let i = 1; i < narrowed.length; i++) {
    if (compareMarketPricePrecedence(narrowed[i], best) > 0) best = narrowed[i];
  }
  return best;
}

/**
 * Find a price only inside the selected market. Cross-market fallback is
 * deliberately forbidden: a price from another market is not evidence for
 * the selected market. Unit conversion is allowed only when the food catalogue
 * supplies explicit conversion multipliers.
 */
export function findBestMarketPrice(
  itemName: string,
  marketId: string,
  unit: string,
  allPrices: MarketPrice[],
  catalogItem?: FoodCatalogItem
): MarketPrice | undefined {
  const targetName = normalizeFoodKey(itemName);
  const targetMarket = String(marketId || '').trim().toLowerCase();
  const targetUnit = normalizeUnitKey(unit);
  const index = getPriceIndex(allPrices);

  if (!targetMarket) return undefined;
  const sameMarket = index.byMarketFood.get(`${targetMarket}::${targetName}`);
  if (!sameMarket || sameMarket.length === 0) return undefined;
  return pickHighestPrecedence(sameMarket, targetUnit, catalogItem);
}

/**
 * Compute SRS FR-17 price trend and `previousPriceAvg` by comparing the newly
 * saved price range against the previous price record for the same item/market.
 */
export function computePriceTrend(
  priceMin: number,
  priceMax: number,
  unit: string,
  previous: MarketPrice | undefined,
  catalogItem?: FoodCatalogItem
): { previousPriceAvg: number | null; priceTrend: MarketPrice['priceTrend'] } {
  if (!previous) return { previousPriceAvg: null, priceTrend: 'stable' };

  let prevAvg = (Number(previous.priceMin) + Number(previous.priceMax)) / 2;
  const prevUnit = normalizeUnitKey(previous.unit);
  const nextUnit = normalizeUnitKey(unit);

  if (prevUnit !== nextUnit && catalogItem) {
    const prevMult = catalogItem.unitMultipliers[previous.unit];
    const nextMult = catalogItem.unitMultipliers[unit];
    if (prevMult && nextMult && prevMult > 0) {
      prevAvg = prevAvg * (nextMult / prevMult);
    }
  }

  const roundedPrev = Math.round(prevAvg);
  if (!Number.isFinite(roundedPrev) || roundedPrev <= 0) {
    return { previousPriceAvg: null, priceTrend: 'stable' };
  }

  const newAvg = (Number(priceMin) + Number(priceMax)) / 2;
  if (newAvg > roundedPrev * 1.02) {
    return { previousPriceAvg: roundedPrev, priceTrend: 'increased' };
  }
  if (newAvg < roundedPrev * 0.98) {
    return { previousPriceAvg: roundedPrev, priceTrend: 'reduced' };
  }
  return { previousPriceAvg: roundedPrev, priceTrend: 'stable' };
}

/**
 * Match a submitted market name against onboarded markets without silently
 * falling back to `markets[0]` (which would corrupt Mile 12's price ledger).
 */
export function findMatchingMarket(marketName: string, markets: Market[]): Market | undefined {
  const target = normalizeFoodKey(marketName);
  if (!target) return undefined;
  return markets.find((m) => normalizeFoodKey(m.name) === target);
}


export type PriceObservationValidation =
  | { valid: true }
  | { valid: false; reason: string };

/** Reject malformed, non-positive, inverted, or future-dated price observations. */
export function validatePriceObservation(
  priceMin: number,
  priceMax: number,
  recordedAt: string,
  referenceDate = new Date().toISOString().slice(0, 10)
): PriceObservationValidation {
  if (!Number.isFinite(priceMin) || !Number.isFinite(priceMax) || priceMin <= 0 || priceMax <= 0) {
    return { valid: false, reason: 'Prices must be finite amounts greater than zero.' };
  }
  if (priceMax < priceMin) {
    return { valid: false, reason: 'Maximum price cannot be lower than minimum price.' };
  }
  const parsed = Date.parse(`${recordedAt}T00:00:00Z`);
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(recordedAt) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== recordedAt) {
    return { valid: false, reason: 'Observation date must be a valid calendar date.' };
  }
  if (recordedAt > referenceDate) {
    return { valid: false, reason: 'Observation date cannot be in the future.' };
  }
  return { valid: true };
}


/** A shopper-facing price must have a real market/item/unit and a valid dated range. */
export function isUsableMarketPrice(price: MarketPrice): boolean {
  if (!String(price.marketId || '').trim() || !String(price.foodItemName || '').trim() || !String(price.unit || '').trim()) {
    return false;
  }
  return validatePriceObservation(price.priceMin, price.priceMax, price.recordedAt).valid;
}
