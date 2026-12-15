import {
  BASELINE_PRICE_DATE,
  FOOD_CATALOG,
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
  SAMPLE_MEAL_TEMPLATES,
} from '../data/nigerianCatalog.js';
import type {
  BudgetRescueOption,
  CookingStyle,
  DietType,
  GroceryItem,
  Market,
  MarketPrice,
  MealPeriod,
  MealTemplate,
  Plan,
  PlanFocusMode,
  PlannedMeal,
} from '../types/chowkart';
import { convertQty, defaultUnitFor } from './kitchenStock.js';
import { cuisineFallbackNeeded, cuisineRestrictedPool, CUISINE_FALLBACK_NOTE } from './cuisines.js';
import { planListFirst, type RelaxedRule } from './listFirst.js';
import { planWithFoodEngine } from './foodEngine.js';
import { clampPlanDays, formatDayCount } from './planningDays.js';
import { checkMealSafety } from './dietarySafety.js';
import { hasAvoidedFood, healthNote, healthTips } from './healthConditions.js';
import { findBestMarketPrice, normalizeFoodKey } from './marketPrices.js';
import { baseDishName, portionTagsOf, withPortions } from './mealPortions.js';
import { makePantryMatcher } from './pantryMatch.js';
import { describeMealPeriods, mainMealsPlural, mealCountLabel, wantedMealPeriods } from './mealPeriods.js';
import { isRecipeEligibleForPlanning } from './recipeQuality.js';

export interface PlannerInput {
  userId: string;
  title?: string;
  totalBudget: number;
  durationDays: number;
  selectedDays: string[];
  householdAdults: number;
  householdChildren: number;
  /** Each child's age in years, when the parent gave them (see childPortion). */
  householdChildAges?: number[];
  locationArea: string;
  marketId: string;
  marketName: string;
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  pantryItems: string[];
  focusMode?: PlanFocusMode;
  cookingStyle?: CookingStyle;
  includeLogisticsBuffer?: boolean;
  /** Food already in the kitchen, per item, in each food's default unit. Only the rest is bought. */
  stockOnHand?: Record<string, number>;
  /** Foods expiring soon: meals that use them are picked first. */
  useFirst?: string[];
  /** Home cuisines to include, plus untagged dishes (see lib/cuisines.ts). Empty or unset: no filter. */
  preferCuisines?: string[];
  /** Health conditions (see lib/healthConditions.ts): avoided foods are left out, limited dishes are capped. */
  healthConditions?: string[];
  /** The meals cooked each day (see lib/mealPeriods.ts). Unset means breakfast, lunch and dinner. */
  mealPeriods?: MealPeriod[];
}

export interface GeneratedPlanResult {
  plan: Plan;
  groceryItems: GroceryItem[];
  meals: PlannedMeal[];
  isOverBudget: boolean;
  overBudgetByMax: number;
  rescueOptions: BudgetRescueOption[];
  /**
   * True when no meal template satisfies the user's diet, allergies and
   * dislikes. The plan then has no meals or grocery items: we never fall back
   * to meals that could contain a selected allergen (SRS FR-23, FR-24).
   */
  noCompatibleMeals: boolean;
  /** True when the full requested days × 3 meals fit in budget at the top of the sample price range. */
  requestedPlanFits: boolean;
  /** Upper end of the sample-price range for the cheapest full requested plan. */
  minimumBudgetNeeded: number;
  /** Factual note when the request does not fit; null otherwise. */
  budgetMessage: string | null;
  /** Set when unchosen-cuisine dishes had to be used so the plan could fit. */
  cuisineNote: string | null;
  /** Set when meals with foods the person's health conditions limit were still needed. */
  healthNote: string | null;
  /** Repetition rules loosened to stay within budget, in the order they were loosened. */
  relaxedRules: RelaxedRule[];
  /** Plain-English notice for relaxedRules; null when every rule held. */
  varietyNote: string | null;
}

/** "2¾", "½", "3": quantities the way people say them at the market. */
export function formatQty(qty: number): string {
  const whole = Math.floor(qty + 1e-9);
  const frac = Math.round((qty - whole) * 4) / 4;
  const glyph = frac === 0.25 ? '¼' : frac === 0.5 ? '½' : frac === 0.75 ? '¾' : '';
  if (glyph) return whole > 0 ? `${whole}${glyph}` : glyph;
  if (Math.abs(qty - Math.round(qty)) < 1e-9) return String(Math.round(qty));
  return String(Math.round(qty * 100) / 100);
}

const WHOLE_UNITS = new Set([
  'pieces', 'piece',
  'tuber', 'tubers',
  'sachet', 'sachets',
  'pack', 'packs',
  'tin', 'tins',
  'wrap', 'wraps',
  'loaf', 'loaves',
  'bottle', 'bottles',
  'paint rubber', 'paint rubbers',
  'carton', 'cartons',
  'crate', 'crates',
  'bag', 'bags',
  'half bag', 'half bags',
  'keg', 'kegs',
  'basket', 'baskets',
  'box', 'boxes',
  'jar', 'jars',
  'can', 'cans',
]);
const HALF_UNITS = new Set([
  'derica', 'dericas',
  'mudu', 'mudus',
  'congo', 'congos',
  'heap', 'heaps',
  'bunch', 'bunches',
  'cup', 'cups',
]);

const PLURAL: Record<string, string> = {
  derica: 'dericas',
  dericas: 'dericas',
  mudu: 'mudus',
  mudus: 'mudus',
  'paint rubber': 'paint rubbers',
  'paint rubbers': 'paint rubbers',
  heap: 'heaps',
  heaps: 'heaps',
  bunch: 'bunches',
  bunches: 'bunches',
  tuber: 'tubers',
  tubers: 'tubers',
  pack: 'packs',
  packs: 'packs',
  sachet: 'sachets',
  sachets: 'sachets',
  bottle: 'bottles',
  bottles: 'bottles',
  cup: 'cups',
  cups: 'cups',
  piece: 'pieces',
  pieces: 'pieces',
  tin: 'tins',
  tins: 'tins',
  wrap: 'wraps',
  wraps: 'wraps',
  litre: 'litres',
  litres: 'litres',
  basket: 'baskets',
  baskets: 'baskets',
  bag: 'bags',
  bags: 'bags',
  'half bag': 'half bags',
  'half bags': 'half bags',
  keg: 'kegs',
  kegs: 'kegs',
  loaf: 'loaves',
  loaves: 'loaves',
  congo: 'congos',
  congos: 'congos',
  crate: 'crates',
  crates: 'crates',
  bowl: 'bowls',
  bowls: 'bowls',
  box: 'boxes',
  boxes: 'boxes',
  jar: 'jars',
  jars: 'jars',
  can: 'cans',
  cans: 'cans',
  kg: 'kg',
  g: 'g',
  mg: 'mg',
  ml: 'ml',
  l: 'l',
  oz: 'oz',
  lb: 'lb',
  reserve: 'reserve',
};
const SINGULAR: Record<string, string> = {
  dericas: 'derica',
  mudus: 'mudu',
  'paint rubbers': 'paint rubber',
  heaps: 'heap',
  bunches: 'bunch',
  tubers: 'tuber',
  packs: 'pack',
  sachets: 'sachet',
  bottles: 'bottle',
  cups: 'cup',
  pieces: 'piece',
  tins: 'tin',
  wraps: 'wrap',
  litres: 'litre',
  baskets: 'basket',
  bags: 'bag',
  'half bags': 'half bag',
  kegs: 'keg',
  loaves: 'loaf',
  congos: 'congo',
  crates: 'crate',
  bowls: 'bowl',
  boxes: 'box',
  jars: 'jar',
  cans: 'can',
};

/** Pluralize or singularize a market unit cleanly for a given quantity. */
export function formatUnit(qty: number, unit: string): string {
  const trimmed = unit.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  const many = qty === 0 || qty > 1 + 1e-9;
  if (many) {
    if (lower in PLURAL) return PLURAL[lower];
    if (lower.endsWith('s')) return lower;
    if (/(ch|sh|x|z)$/.test(lower)) return `${lower}es`;
    return `${lower}s`;
  }
  if (lower in SINGULAR) return SINGULAR[lower];
  return lower in PLURAL ? lower : trimmed;
}

/** "2¾ heaps", "1 piece", "2 tins", "½ derica". */
export function formatQtyUnit(qty: number, unit: string): string {
  return `${formatQty(qty)} ${formatUnit(qty, unit)}`.trim();
}

/** How much −/+ changes an amount: whole pieces/tins/packs, half dericas, quarter heaps. */
export function qtyStep(unit: string): number {
  const u = unit.trim().toLowerCase();
  if (WHOLE_UNITS.has(u)) return 1;
  if (HALF_UNITS.has(u)) return 0.5;
  return 0.25;
}

/** Shopping order: category, then name. */
const CATEGORY_ORDER = ['Grains & Staples', 'Proteins', 'Vegetables', 'Fruits', 'Oils & Seasonings', 'Other Essentials'];
export function sortGroceryItems<T extends { category: string; name: string; isCustom?: boolean }>(items: T[]): T[] {
  const rank = (c: string) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  return [...items].sort((a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name));
}

export function formatNaira(amount: number): string {
  const v = Math.round(amount);
  return `${v < 0 ? '-' : ''}₦${Math.abs(v).toLocaleString('en-NG')}`;
}

export interface MealCostBreakdown {
  pantryIngredients: string[];
  neededIngredients: string[];
  estimatedCostMin: number;
  estimatedCostMax: number;
}

/**
 * Single source of truth for pricing one meal: scales the template to the
 * servings, skips anything already in the pantry (case-insensitive) and adds
 * up the low and high cost of what still has to be bought.
 */
export function priceMealTemplate(
  template: MealTemplate,
  servings: number,
  pantryItems: string[],
  marketId: string,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): MealCostBreakdown {
  const inPantry = makePantryMatcher(pantryItems);
  const scale = servings / Math.max(1, template.baseServings);
  const pantryIngredients: string[] = [];
  const neededIngredients: string[] = [];
  let estimatedCostMin = 0;
  let estimatedCostMax = 0;
  for (const ing of template.ingredients) {
    if (inPantry(ing.itemName)) {
      pantryIngredients.push(ing.itemName);
      continue;
    }
    neededIngredients.push(ing.itemName);
    const price = lookupItemPrice(ing.itemName, marketId, ing.unit, allPrices);
    estimatedCostMin += Math.round(ing.baseQty * scale * price.unitPriceMin);
    estimatedCostMax += Math.round(ing.baseQty * scale * price.unitPriceMax);
  }
  return { pantryIngredients, neededIngredients, estimatedCostMin, estimatedCostMax };
}

/** Tags shown on a planned meal, built the same way wherever a meal is set. */
export function mealTagsFor(template: MealTemplate): string[] {
  return [template.budgetTier, ...template.dietTags.filter((t) => t !== 'none')];
}

/** The meal fields that come from a template, for a given household size. */
export function mealFieldsFromTemplate(
  template: MealTemplate,
  servings: number,
  pantryItems: string[],
  marketId: string,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  /** Tags of the meal being re-priced: its protein portions (lib/mealPortions) are kept. */
  keepTags: readonly string[] = []
) {
  const portions = portionTagsOf(keepTags);
  const cooked = withPortions(template, portions);
  return {
    name: template.name,
    recipeId: template.id,
    servings,
    ingredients: cooked.ingredients.map((i) => i.itemName),
    ...priceMealTemplate(cooked, servings, pantryItems, marketId, allPrices),
    cookingSteps: template.cookingSteps,
    tags: [...mealTagsFor(template), ...portions],
  };
}

/** A child's share of an adult portion when their age isn't known. */
export const DEFAULT_CHILD_PORTION = 0.65;

/**
 * A child's share of an adult portion, by age: about 0.4 for toddlers, 0.6 for
 * ages 4-8, 0.8 for ages 9-13 and a full portion from 14.
 */
export function childPortion(age?: number | null): number {
  if (typeof age !== 'number' || !Number.isFinite(age) || age < 0) return DEFAULT_CHILD_PORTION;
  if (age < 4) return 0.4;
  if (age < 9) return 0.6;
  if (age < 14) return 0.8;
  return 1;
}

/** How many adult portions a household eats at one meal (children by age, see childPortion). */
export function getHouseholdMultiplier(adults: number, children: number, childAges: readonly number[] = []): number {
  let effectivePeople = Math.max(1, adults);
  for (let i = 0; i < Math.max(0, children); i += 1) effectivePeople += childPortion(childAges[i]);
  return Math.round(effectivePeople * 100) / 100;
}

/**
 * Servings per meal for a household, rounded up so nobody goes short:
 * 2 adults and 2 children of unknown age (3.3 portions) cook 4 servings.
 */
export function householdServings(adults: number, children: number, childAges: readonly number[] = []): number {
  return Math.max(1, Math.ceil(getHouseholdMultiplier(adults, children, childAges)));
}

export function isMealCompatible(
  meal: MealTemplate,
  dietType: DietType,
  allergies: string[],
  dislikes: string[],
  healthConditions: readonly string[] = []
): boolean {
  return checkMealSafety(meal, { dietType, allergies, dislikes }).safe && !hasAvoidedFood(meal, healthConditions);
}

type ItemPrice = {
  unitPriceMin: number;
  unitPriceMax: number;
  priceSource: MarketPrice['verificationStatus'];
  priceUpdatedAt: string;
};

/**
 * Price lookups repeat thousands of times while one plan is built, and each one scans the
 * catalogue. generatePlan turns this cache on for the length of its (synchronous) run, so the
 * catalogue and prices cannot change underneath it.
 */
let lookupCache: { prices: MarketPrice[]; map: Map<string, ItemPrice> } | null = null;

export function lookupItemPrice(
  itemName: string,
  marketId: string,
  unit: string,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): ItemPrice {
  if (lookupCache && lookupCache.prices === allPrices) {
    const key = `${itemName}\u0000${marketId}\u0000${unit}`;
    const hit = lookupCache.map.get(key);
    if (hit) return { ...hit };
    const fresh = lookupItemPriceUncached(itemName, marketId, unit, allPrices);
    lookupCache.map.set(key, fresh);
    return { ...fresh };
  }
  return lookupItemPriceUncached(itemName, marketId, unit, allPrices);
}

function lookupItemPriceUncached(itemName: string, marketId: string, unit: string, allPrices: MarketPrice[]): ItemPrice {
  const targetName = normalizeFoodKey(itemName);
  const catalogItem = FOOD_CATALOG.find((f) => normalizeFoodKey(f.name) === targetName);
  const priceRecord = findBestMarketPrice(itemName, marketId, unit, allPrices);

  if (!priceRecord) {
    return {
      unitPriceMin: 500,
      unitPriceMax: 800,
      priceSource: 'Sample Price',
      priceUpdatedAt: BASELINE_PRICE_DATE,
    };
  }

  const baseUnit = priceRecord.unit;
  let ratio = 1;
  if (catalogItem && unit !== baseUnit) {
    const baseMult = catalogItem.unitMultipliers[baseUnit] || 1;
    const targetMult = catalogItem.unitMultipliers[unit] || 1;
    ratio = targetMult / baseMult;
  }

  return {
    unitPriceMin: Math.max(50, Math.round((priceRecord.priceMin * ratio) / 50) * 50),
    unitPriceMax: Math.max(100, Math.round((priceRecord.priceMax * ratio) / 50) * 50),
    priceSource: priceRecord.verificationStatus,
    priceUpdatedAt: priceRecord.recordedAt,
  };
}

/**
 * Round a needed amount up to what a market will actually sell: whole
 * containers and countable things (pieces, bottles, paint rubbers, packs...),
 * halves of a derica, mudu, congo, heap, bunch or cup, and quarters of the
 * weighed or poured rest (kg, litres).
 */
export function roundPracticalQty(raw: number, unit: string): number {
  const u = unit.trim().toLowerCase();
  if (WHOLE_UNITS.has(u)) {
    return Math.max(1, Math.ceil(raw - 1e-9));
  }
  if (HALF_UNITS.has(u)) {
    return Math.max(0.5, Math.ceil(raw * 2 - 1e-9) / 2);
  }
  return Math.max(0.25, Math.ceil(raw * 4 - 1e-9) / 4);
}

export function recalculateGroceryTotals(
  items: GroceryItem[],
  totalBudget: number
): {
  estimatedMinTotal: number;
  estimatedMaxTotal: number;
  actualSpentTotal: number;
  remainingAtMinEstimate: number;
  remainingAtMaxEstimate: number;
  purchasedCount: number;
} {
  let estimatedMinTotal = 0;
  let estimatedMaxTotal = 0;
  let actualSpentTotal = 0;
  let purchasedCount = 0;

  for (const item of items) {
    estimatedMinTotal += item.lineTotalMin;
    estimatedMaxTotal += item.lineTotalMax;
    if (item.isPurchased) {
      purchasedCount += 1;
      actualSpentTotal +=
        item.actualPaid !== null && item.actualPaid !== undefined
          ? item.actualPaid
          : Math.round((item.lineTotalMin + item.lineTotalMax) / 2);
    }
  }

  return {
    estimatedMinTotal,
    estimatedMaxTotal,
    actualSpentTotal,
    remainingAtMinEstimate: totalBudget - estimatedMinTotal,
    remainingAtMaxEstimate: totalBudget - estimatedMaxTotal,
    purchasedCount,
  };
}

/**
 * Keep the first row for each id. The grocery_items primary key is
 * (plan_id, id), and Postgres rejects an upsert that names the same key twice
 * ("ON CONFLICT DO UPDATE command cannot affect row a second time").
 */
export function dedupeGroceryItemsById(items: GroceryItem[]): GroceryItem[] {
  const seen = new Set<string>();
  const out: GroceryItem[] = [];
  for (const item of items) {
    const key = `${item.planId}::${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function buildGroceryFromMeals(
  planId: string,
  userId: string,
  meals: PlannedMeal[],
  mealTemplatesMap: Map<string, MealTemplate>,
  pantryItems: string[],
  marketId: string,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  existingItems: GroceryItem[] = [],
  stockOnHand: Record<string, number> = {}
): GroceryItem[] {
  const inPantry = makePantryMatcher(pantryItems);
  // Only generated rows carry over (ticks, paid amounts, ids); custom rows are
  // kept separately below, so a custom item with the same name can't hijack them.
  const existingByName = new Map(existingItems.filter((i) => !i.isCustom).map((i) => [i.name, i]));
  const aggregated = new Map<
    string,
    {
      name: string;
      rawQty: number;
      unit: string;
      linkedMealIds: string[];
    }
  >();

  for (const meal of meals) {
    const found =
      (meal.recipeId && mealTemplatesMap.get(meal.recipeId)) || mealTemplatesMap.get(meal.name) || mealTemplatesMap.get(baseDishName(meal.name));
    if (!found) continue;
    const template = withPortions(found, meal.tags);
    const scale = meal.servings / Math.max(1, template.baseServings);
    for (const ing of template.ingredients) {
      if (inPantry(ing.itemName)) continue;
      const catalog = FOOD_CATALOG.find((f) => f.name === ing.itemName);
      const prev = existingByName.get(ing.itemName);
      const preferredUnit = prev?.unit || catalog?.defaultUnit || ing.unit;
      const rawAmount = ing.baseQty * scale;

      // Convert ingredient quantity into the canonical shopping unit so different
      // recipes using different units (e.g. cups vs derica, heap vs paint rubber)
      // never sum raw numbers across incompatible units.
      let targetUnit = ing.unit;
      let convertedQty = rawAmount;
      const toPreferred = convertQty(ing.itemName, rawAmount, ing.unit, preferredUnit);
      if (toPreferred !== null) {
        targetUnit = preferredUnit;
        convertedQty = toPreferred;
      } else if (catalog?.defaultUnit && catalog.defaultUnit !== preferredUnit) {
        const toDefault = convertQty(ing.itemName, rawAmount, ing.unit, catalog.defaultUnit);
        if (toDefault !== null) {
          targetUnit = catalog.defaultUnit;
          convertedQty = toDefault;
        }
      }

      const key = aggregated.has(ing.itemName)
        ? ing.itemName
        : `${ing.itemName}`;
      const existing = aggregated.get(key);
      if (existing) {
        const intoExisting = convertQty(ing.itemName, convertedQty, targetUnit, existing.unit);
        if (intoExisting !== null) {
          existing.rawQty += intoExisting;
          if (!existing.linkedMealIds.includes(meal.id)) {
            existing.linkedMealIds.push(meal.id);
          }
        } else {
          const splitKey = `${ing.itemName}::${targetUnit.trim().toLowerCase()}`;
          const splitExisting = aggregated.get(splitKey);
          if (splitExisting) {
            splitExisting.rawQty += convertedQty;
            if (!splitExisting.linkedMealIds.includes(meal.id)) {
              splitExisting.linkedMealIds.push(meal.id);
            }
          } else {
            aggregated.set(splitKey, {
              name: ing.itemName,
              rawQty: convertedQty,
              unit: targetUnit,
              linkedMealIds: [meal.id],
            });
          }
        }
      } else {
        aggregated.set(key, {
          name: ing.itemName,
          rawQty: convertedQty,
          unit: targetUnit,
          linkedMealIds: [meal.id],
        });
      }
    }
  }

  const items: GroceryItem[] = [];

  // Subtract what is already in the kitchen; only buy the rest.
  const remainingStock: Record<string, number> = { ...stockOnHand };
  for (const [key, entry] of aggregated) {
    const have = remainingStock[entry.name];
    if (!have || have <= 0) continue;
    const stockUnit = defaultUnitFor(entry.name);
    const haveInUnit = convertQty(entry.name, have, stockUnit, entry.unit);
    if (haveInUnit === null) continue;
    const usedInUnit = Math.min(entry.rawQty, haveInUnit);
    entry.rawQty -= usedInUnit;
    const usedInStockUnit = convertQty(entry.name, usedInUnit, entry.unit, stockUnit);
    if (usedInStockUnit !== null) {
      remainingStock[entry.name] = Math.max(0, have - usedInStockUnit);
    }
    if (entry.rawQty <= 0.05) aggregated.delete(key);
  }

  const usedPrevIds = new Set<string>();
  // Every id that will appear in the returned list. Custom items are kept as-is,
  // so reserve their ids up front; new rows must never reuse an id that a kept
  // row already has, or one upsert would touch the same (plan_id, id) twice.
  const takenIds = new Set<string>(existingItems.filter((i) => i.isCustom).map((i) => i.id));
  for (const [, entry] of aggregated) {
    const prev = existingByName.get(entry.name);
    if (prev && !prev.isCustom) takenIds.add(prev.id);
  }
  const newItemId = (name: string, unit: string): string => {
    const slug = `${name}_${unit}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'item';
    const base = `gi_${planId}_${slug}`;
    let id = base;
    for (let n = 2; takenIds.has(id); n++) id = `${base}_${n}`;
    takenIds.add(id);
    return id;
  };

  for (const [, entry] of aggregated) {
    const catalog = FOOD_CATALOG.find((f) => f.name === entry.name);
    const prevCandidate = existingByName.get(entry.name);
    const prev =
      prevCandidate && !prevCandidate.isCustom && !usedPrevIds.has(prevCandidate.id) ? prevCandidate : undefined;
    if (prev) usedPrevIds.add(prev.id);

    const unit = entry.unit;
    const qty = roundPracticalQty(entry.rawQty, unit);
    const pricing = lookupItemPrice(entry.name, marketId, unit, allPrices);

    items.push({
      id: prev?.id || newItemId(entry.name, unit),
      planId,
      userId,
      name: entry.name,
      category: catalog?.category || 'Other Essentials',
      quantity: qty,
      unit,
      unitPriceMin: pricing.unitPriceMin,
      unitPriceMax: pricing.unitPriceMax,
      lineTotalMin: Math.round(qty * pricing.unitPriceMin),
      lineTotalMax: Math.round(qty * pricing.unitPriceMax),
      priceSource: pricing.priceSource,
      priceUpdatedAt: pricing.priceUpdatedAt,
      isPurchased: prev?.isPurchased ?? false,
      actualPaid: prev?.actualPaid ?? null,
      linkedMealIds: entry.linkedMealIds,
      isCustom: false,
    });
  }

  // Preserve custom user-added items
  for (const custom of existingItems.filter((i) => i.isCustom)) {
    items.push(custom);
  }

  return sortGroceryItems(dedupeGroceryItemsById(items));
}

export function generatePlan(
  input: PlannerInput,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  planIdOverride?: string,
  markets: Market[] = SAMPLE_MARKETS
): GeneratedPlanResult {
  if (lookupCache) return generatePlanUncached(input, allPrices, planIdOverride, markets);
  lookupCache = { prices: allPrices, map: new Map() };
  try {
    return generatePlanUncached(input, allPrices, planIdOverride, markets);
  } finally {
    lookupCache = null;
  }
}

/** The choices a plan is built with, kept on the plan so rebuilding it keeps them. */
function planChoices(input: PlannerInput): Pick<Plan, 'focusMode' | 'cookingStyle' | 'mealPeriods'> {
  return {
    focusMode: input.focusMode ?? 'balanced',
    cookingStyle: input.cookingStyle ?? 'all',
    mealPeriods: wantedMealPeriods(input.mealPeriods),
  };
}

function generatePlanUncached(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planIdOverride: string | undefined,
  markets: Market[]
): GeneratedPlanResult {
  const planId = planIdOverride || `plan_${Date.now()}`;
  const requestedDays = clampPlanDays(input.durationDays);
  const dayLabels =
    input.selectedDays.length >= requestedDays
      ? input.selectedDays.slice(0, requestedDays)
      : Array.from({ length: requestedDays }, (_, i) => input.selectedDays[i] || `Day ${i + 1}`);

  const compatibleMeals = SAMPLE_MEAL_TEMPLATES.filter((m) =>
    isRecipeEligibleForPlanning(m) &&
    isMealCompatible(m, input.dietType, input.allergies, input.dislikes, input.healthConditions)
  );
  const noCompatibleMeals = compatibleMeals.length === 0;

  const emptyPlan = (days: number, selected: string[], extras: Partial<GeneratedPlanResult> = {}): GeneratedPlanResult => ({
    plan: {
      id: planId,
      userId: input.userId,
      title: input.title || `${days}-Day ${input.marketName.split('(')[0].trim()} Plan`,
      totalBudget: input.totalBudget,
      durationDays: days,
      selectedDays: selected,
      householdAdults: input.householdAdults,
      householdChildren: input.householdChildren,
      locationArea: input.locationArea,
      marketId: input.marketId,
      marketName: input.marketName,
      dietType: input.dietType,
      allergies: input.allergies,
      dislikes: input.dislikes,
      pantryItems: input.pantryItems,
      ...planChoices(input),
      status: 'active',
      estimatedMinTotal: 0,
      estimatedMaxTotal: 0,
      actualSpentTotal: 0,
      itemCount: 0,
      purchasedCount: 0,
    },
    groceryItems: [],
    meals: [],
    isOverBudget: false,
    overBudgetByMax: 0,
    rescueOptions: [],
    noCompatibleMeals,
    requestedPlanFits: false,
    minimumBudgetNeeded: 0,
    budgetMessage: null,
    cuisineNote: null,
    healthNote: null,
    relaxedRules: [],
    varietyNote: null,
    ...extras,
  });

  if (noCompatibleMeals) {
    return emptyPlan(requestedDays, dayLabels);
  }

  const priced = allPrices ?? SAMPLE_MARKET_PRICES;
  const prefer = input.preferCuisines?.filter(Boolean) ?? [];
  const restrictedPool = cuisineRestrictedPool(compatibleMeals, prefer);
  // The food engine first: a varied timetable with meat or fish in every main meal,
  // sized to the budget. If even its cheapest version does not fit, the list-first
  // planner shortens the plan instead.
  const engineInfo = { cheapest: Number.POSITIVE_INFINITY };
  let engine =
    planWithFoodEngine(input, priced, planId, dayLabels, requestedDays, restrictedPool, SAMPLE_MEAL_TEMPLATES) ??
    planWithFoodEngine(input, priced, planId, dayLabels, requestedDays, compatibleMeals, SAMPLE_MEAL_TEMPLATES, engineInfo);
  // Below the cheapest varied plan for the whole period: the engine plans fewer days
  // (still varied) and says what the whole period needs. The engine plans every budget.
  const wanted = wantedMealPeriods(input.mealPeriods);
  if (!engine && Number.isFinite(engineInfo.cheapest)) {
    const needed = Math.round(engineInfo.cheapest);
    let d = Math.min(requestedDays - 1, Math.floor((requestedDays * input.totalBudget) / engineInfo.cheapest));
    for (; d >= 1; d -= 1) {
      const shorter = planWithFoodEngine(input, priced, planId, dayLabels.slice(0, d), d, compatibleMeals, SAMPLE_MEAL_TEMPLATES);
      if (!shorter) continue;
      const mains = shorter.meals.filter((m) => m.period !== 'Breakfast');
      engine = {
        ...shorter,
        requestedPlanFits: false,
        minimumBudgetNeeded: needed,
        varietyNote:
          shorter.mainsWithMeat < mains.length
            ? `${shorter.mainsWithMeat} of ${mains.length} ${mainMealsPlural(wanted)} have meat or fish; the rest are beans, egg or meatless dishes` +
              (shorter.relaxedRules.some((r) => r.rule === 'dish-caps') ? ', and some dishes repeat more than usual.' : '.')
            : shorter.varietyNote,
        budgetMessage:
          `The requested ${requestedDays}-day plan (${describeMealPeriods(wanted)} each day) would need at least ${formatNaira(needed)} at sample prices (upper end of the range). ` +
          `This plan covers ${d} ${d === 1 ? 'day' : 'days'} with ${mealCountLabel(wanted.length)} each day within your ${formatNaira(input.totalBudget)} instead.`,
      };
      break;
    }
    // Not even one full day fits: the list-first planner offers the closest option (fewer meals a day).
  }
  let result = engine ?? planListFirst(input, priced, planId, dayLabels, requestedDays, restrictedPool, engineInfo.cheapest);
  let cuisineNote: string | null =
    engine && restrictedPool !== compatibleMeals && !engine.meals.every((m) => !m.recipeId || restrictedPool.some((t) => t.id === m.recipeId))
      ? CUISINE_FALLBACK_NOTE
      : null;
  if (
    !engine &&
    prefer.length &&
    (result.meals.length === 0 || result.durationDays < requestedDays)
  ) {
    const open = planListFirst(input, priced, planId, dayLabels, requestedDays, compatibleMeals, engineInfo.cheapest);
    if (cuisineFallbackNeeded(result, open, requestedDays)) {
      result = open;
      cuisineNote = CUISINE_FALLBACK_NOTE;
    }
  }
  const totals = recalculateGroceryTotals(result.groceryItems, input.totalBudget);
  const rescueOptions = !result.requestedPlanFits
    ? computeBudgetRescueOptions(
        { ...input, durationDays: requestedDays },
        result.groceryItems,
        result.meals,
        priced,
        markets,
        result.meals.length > 0 ? result.durationDays : undefined
      )
    : [];

  // Hard cap on the figure shown to the user (FR-21): top of the list range.
  if (totals.estimatedMaxTotal > input.totalBudget) {
    return emptyPlan(requestedDays, dayLabels, {
      requestedPlanFits: false,
      minimumBudgetNeeded: result.minimumBudgetNeeded,
      budgetMessage: result.budgetMessage,
      cuisineNote,
      rescueOptions,
    });
  }

  const plan: Plan = {
    id: planId,
    userId: input.userId,
    title:
      input.title ||
      `${result.durationDays}-Day ${input.marketName.split('(')[0].trim()} Plan`,
    totalBudget: input.totalBudget,
    durationDays: result.durationDays,
    selectedDays: result.selectedDays,
    householdAdults: input.householdAdults,
    householdChildren: input.householdChildren,
    locationArea: input.locationArea,
    marketId: input.marketId,
    marketName: input.marketName,
    dietType: input.dietType,
    allergies: input.allergies,
    dislikes: input.dislikes,
    pantryItems: input.pantryItems,
    ...planChoices(input),
    status: 'active',
    estimatedMinTotal: totals.estimatedMinTotal,
    estimatedMaxTotal: totals.estimatedMaxTotal,
    actualSpentTotal: 0,
    itemCount: result.groceryItems.length,
    purchasedCount: 0,
  };

  return {
    plan,
    groceryItems: result.groceryItems,
    meals: withHealthTips(result.meals, input.healthConditions),
    isOverBudget: false,
    overBudgetByMax: 0,
    rescueOptions,
    noCompatibleMeals: false,
    requestedPlanFits: result.requestedPlanFits,
    minimumBudgetNeeded: result.minimumBudgetNeeded,
    budgetMessage: result.budgetMessage,
    cuisineNote,
    healthNote: healthNote(result.meals, SAMPLE_MEAL_TEMPLATES, input.healthConditions, input.totalBudget),
    relaxedRules: result.relaxedRules,
    varietyNote: result.varietyNote,
  };
}

/**
 * The least the cheapest varied plan costs for these days, meals and household at the top of
 * the sample price range, or null when no dish fits the food rules. This is the figure a
 * "needs at least" message quotes, so onboarding and the planner can show it before a plan is built.
 */
export function estimateBudgetFloor(
  input: Omit<PlannerInput, 'totalBudget' | 'userId' | 'marketName' | 'locationArea' | 'selectedDays'> &
    Partial<Pick<PlannerInput, 'selectedDays'>>,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): number | null {
  const days = clampPlanDays(input.durationDays);
  const compatible = SAMPLE_MEAL_TEMPLATES.filter((m) =>
    isMealCompatible(m, input.dietType, input.allergies, input.dislikes, input.healthConditions)
  );
  if (!compatible.length) return null;
  const labels = Array.from({ length: days }, (_, i) => input.selectedDays?.[i] || `Day ${i + 1}`);
  const info = { cheapest: Number.POSITIVE_INFINITY };
  const probe: PlannerInput = {
    ...input,
    userId: 'floor',
    selectedDays: labels,
    marketName: '',
    locationArea: '',
    totalBudget: 0,
  };
  planWithFoodEngine(probe, allPrices, 'plan_floor_estimate', labels, days, compatible, SAMPLE_MEAL_TEMPLATES, info);
  return Number.isFinite(info.cheapest) ? Math.round(info.cheapest) : null;
}

function withHealthTips(meals: PlannedMeal[], conditions: readonly string[] | undefined): PlannedMeal[] {
  const tips = healthTips(conditions);
  return tips.length ? meals.map((m) => ({ ...m, cookingSteps: [...m.cookingSteps, ...tips] })) : meals;
}

/** Round a naira figure up to the next ₦500, the way people say a budget. */
function roundUpBudget(n: number): number {
  return Math.ceil(n / 500) * 500;
}

/**
 * Ways to make a plan that does not fit the budget fit, each priced by building the cheapest
 * plan it would give. Only choices that change the plan are offered: "stretch" (which keeps
 * money back) and "shorten the days" (the preview already shows the days that fit) are not.
 */
export function computeBudgetRescueOptions(
  input: PlannerInput,
  groceryItems: GroceryItem[],
  _meals: PlannedMeal[],
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  markets: Market[] = SAMPLE_MARKETS,
  _fittedDays?: number
): BudgetRescueOption[] {
  const options: BudgetRescueOption[] = [];
  const days = clampPlanDays(input.durationDays);
  const wanted = wantedMealPeriods(input.mealPeriods);
  const floorFor = (changes: Partial<PlannerInput>, prices = allPrices) =>
    estimateBudgetFloor({ ...input, ...changes }, prices);
  const current = floorFor({});
  if (current === null) return options;
  const budget = input.totalBudget;
  const coverage = (floor: number) =>
    floor <= budget
      ? `Covers all ${formatDayCount(days)} within your ${formatNaira(budget)}.`
      : `All ${formatDayCount(days)} would still need about ${formatNaira(floor)}.`;
  const saving = (floor: number) => ({
    estimatedSavingsMin: Math.max(0, current - floor),
    estimatedSavingsMax: Math.max(0, current - floor),
  });

  // 1. Fewer meals a day: drop lunch first (breakfast and dinner cost least), then keep one meal.
  if (wanted.length > 1) {
    const fewer: MealPeriod[][] = [];
    const dropLunch = wanted.includes('Lunch') ? wanted.filter((p) => p !== 'Lunch') : wanted.slice(1);
    fewer.push(dropLunch);
    if (dropLunch.length > 1) fewer.push([dropLunch.includes('Dinner') ? 'Dinner' : dropLunch[dropLunch.length - 1]]);
    for (const periods of fewer) {
      const floor = floorFor({ mealPeriods: periods });
      if (floor === null || floor >= current) continue;
      options.push({
        id: `rescue_meals_${periods.join('_').toLowerCase()}`,
        title: `Plan ${mealCountLabel(periods.length)} a day: ${describeMealPeriods(periods)}`,
        description: coverage(floor),
        ...saving(floor),
        actionType: 'reduce_meals',
        payload: { mealPeriods: periods, floor },
      });
      if (floor <= budget) break;
    }
  }

  // 2. Shop at an open market when the chosen market is dearer.
  const selectedMarket = markets.find((m) => m.id === input.marketId);
  if (selectedMarket && selectedMarket.type !== 'Open Market') {
    const openMkt =
      markets.find((m) => m.state === selectedMarket.state && m.area === selectedMarket.area && m.type === 'Open Market') ||
      markets.find((m) => m.state === selectedMarket.state && m.type === 'Open Market') ||
      markets.find((m) => m.type === 'Open Market');
    const floor = openMkt && openMkt.id !== selectedMarket.id ? floorFor({ marketId: openMkt.id }) : null;
    if (openMkt && floor !== null && floor < current) {
      options.push({
        id: 'rescue_switch_market',
        title: `Shop at ${openMkt.name}`,
        description: coverage(floor),
        ...saving(floor),
        actionType: 'switch_market',
        payload: { marketId: openMkt.id, marketName: openMkt.name, floor },
      });
    }
  }

  // 3. Leave out the dearest protein on the list, if that makes the plan cheaper.
  const expensiveProtein = groceryItems.find(
    (g) => g.name.includes('Chicken') || g.name.includes('Titus') || g.name.includes('Beef')
  );
  if (expensiveProtein) {
    const dislikeTag = expensiveProtein.name.includes('Chicken')
      ? 'chicken'
      : expensiveProtein.name.includes('Beef')
      ? 'beef'
      : 'titus';
    const floor = input.dislikes.includes(dislikeTag) ? null : floorFor({ dislikes: [...input.dislikes, dislikeTag] });
    if (floor !== null && floor < current) {
      options.push({
        id: 'rescue_swap_protein',
        title: `Leave out ${dislikeTag === 'titus' ? 'Titus fish' : dislikeTag} for cheaper fish, beans and eggs`,
        description: coverage(floor),
        ...saving(floor),
        actionType: 'swap_proteins',
        payload: { targetItem: expensiveProtein.name, excludeDislike: dislikeTag, floor },
      });
    }
  }

  // 4. Raise the budget to what the whole plan needs.
  if (current > budget) {
    const target = roundUpBudget(current);
    options.push({
      id: 'rescue_raise_budget',
      title: `Raise the budget to ${formatNaira(target)}`,
      description: `Covers all ${formatDayCount(days)} with ${describeMealPeriods(wanted)} each day at sample prices.`,
      estimatedSavingsMin: 0,
      estimatedSavingsMax: 0,
      actionType: 'raise_budget',
      payload: { totalBudget: target, floor: current },
    });
  }

  // Options that make the whole plan fit come first, then the biggest saving.
  const fits = (o: BudgetRescueOption) => Number(o.payload.floor) <= budget;
  return options.sort(
    (a, b) => Number(fits(b)) - Number(fits(a)) || b.estimatedSavingsMax - a.estimatedSavingsMax
  );
}

/**
 * Swallows (eba, semo, amala, poundo, fufu, starch, tuwo) are heavy: they are
 * eaten at lunch, never for breakfast or dinner, so a day never has two.
 */
const SWALLOW_FOODS = new Set([
  'Semovita / Wheat Flour (1kg)', 'Amala Flour (Elubo Isu)', 'Poundo Yam Flour (1kg)', 'Fufu / Akpu (Wet Wrap)',
  'Starch (Usi)', 'Maize Flour (Garin Masara)',
]);
const SWALLOW_WORDS = /\b(eba|semo|semovita|amala|poundo|pounded yam|fufu|akpu|starch|tuwo|swallow|iyan|wheat meal)\b/i;

export function isSwallowMeal(t: Pick<MealTemplate, 'name' | 'ingredients'>): boolean {
  return SWALLOW_WORDS.test(t.name) || t.ingredients.some((i) => SWALLOW_FOODS.has(i.itemName));
}

/** Can this recipe go in this meal slot? Heavy swallow meals only at lunch. */
export function fitsSlot(t: MealTemplate, period: MealPeriod): boolean {
  if (!t.periods.includes(period)) return false;
  return period === 'Lunch' || !isSwallowMeal(t);
}

export function getAlternativeMealsForSlot(
  meal: PlannedMeal,
  dietType: DietType,
  allergies: string[],
  dislikes: string[],
  pantryItems: string[],
  marketId: string,
  cheaperOnly = false,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  healthConditions: readonly string[] = []
): Array<{ template: MealTemplate; estMin: number; estMax: number }> {
  const baseEligible = SAMPLE_MEAL_TEMPLATES.filter((t) => {
    if (!isRecipeEligibleForPlanning(t)) return false;
    if (t.name === meal.name) return false;
    if (meal.period !== 'Lunch' && isSwallowMeal(t)) return false;
    if (!isMealCompatible(t, dietType, allergies, dislikes, healthConditions)) return false;
    if (cheaperOnly && t.budgetTier === 'rich') return false;
    return true;
  });

  // Respect the meal slot's period (Breakfast / Lunch / Dinner), falling back
  // only when extreme restrictions leave zero period-tagged alternatives.
  const periodMatched = baseEligible.filter((t) => fitsSlot(t, meal.period));
  const candidates = periodMatched.length > 0 ? periodMatched : baseEligible;

  return candidates
    .map((t) => {
      const cost = priceMealTemplate(t, meal.servings, pantryItems, marketId, allPrices);
      return { template: t, estMin: cost.estimatedCostMin, estMax: cost.estimatedCostMax };
    })
    .sort((a, b) => (cheaperOnly ? a.estMax - b.estMax : 0));
}
