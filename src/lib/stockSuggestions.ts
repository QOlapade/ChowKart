import { SAMPLE_MARKET_PRICES, SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog.js';
import type { DietType, MarketPrice, MealPeriod, MealTemplate } from '../types/chowkart';
import { availableQty, mealNeeds, type StockItem, todayISO, useFirstItems } from './kitchenStock.js';
import { isOlderThan14Days } from './marketFreshness.js';
import { isRecipeCombinationSensible } from './recipeQuality.js';
import { describeMissingGroups, mealPlate, type PlateGroup } from './nutrition.js';
import {
  formatNaira,
  householdServings,
  isMealCompatible,
  lookupItemPrice,
  roundPracticalQty,
} from './plannerEngine.js';

export interface StockSuggestionInput {
  stock: StockItem[];
  householdAdults: number;
  householdChildren: number;
  householdChildAges?: number[];
  totalBudget: number;
  marketId: string;
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  healthConditions?: string[];
  pantryItems: string[];
  today?: string;
  allPrices?: MarketPrice[];
}

export interface MissingBuyItem {
  itemName: string;
  /** Exact shortfall in `unit` before practical rounding. */
  neededQty: number;
  /** What you would actually buy (practical market quantity). */
  quantity: number;
  unit: string;
  costMin: number;
  costMax: number;
  priceSource: MarketPrice['verificationStatus'];
  priceUpdatedAt: string;
  priceStale: boolean;
}

export interface MealStockSuggestion {
  mealId: string;
  mealName: string;
  periods: MealPeriod[];
  servings: number;
  ingredientCount: number;
  inStockCount: number;
  coverageRatio: number;
  coverageLabel: string;
  coveredIngredients: string[];
  missing: MissingBuyItem[];
  topUpMin: number;
  /** Upper end of the sample-price range; this is what the hard cap uses. */
  topUpMax: number;
  withinBudget: boolean;
  shortfallNgn: number;
  /** True only when a top-up of 0–2 items is within the budget cap. */
  buyable: boolean;
  noPurchaseNeeded: boolean;
  isTopUp: boolean;
  pricesStale: boolean;
  usesExpiringStock: boolean;
  plateGroups: PlateGroup[];
  missingPlateGroups: PlateGroup[];
  balanced: boolean;
  message: string;
  closestAffordableNote: string | null;
}

export interface StockSuggestionResult {
  suggestions: MealStockSuggestion[];
  /** Affordable meal covering the most plate groups when no affordable meal is fully balanced. */
  closestAffordable: MealStockSuggestion | null;
  balanceNote: string | null;
  emptyStock: boolean;
}

export function formatStockQty(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n
    .toFixed(n < 10 ? 2 : 1)
    .replace(/0+$/, '')
    .replace(/\.$/, '');
}

export function shortItemName(name: string): string {
  return name.split('(')[0].trim();
}

/** Catalog units stay as-is for 1 or already-plural names; "3 sachet" becomes "3 sachets". */
export function formatUnit(qty: number, unit: string): string {
  if (qty === 1 || !Number.isInteger(qty) || unit.endsWith('s')) return unit;
  return `${unit}s`;
}

function pantrySet(pantryItems: string[]): Set<string> {
  return new Set(pantryItems.map((p) => p.toLowerCase()));
}

function coverageLabel(inStock: number, total: number): string {
  const noun = total === 1 ? 'ingredient' : 'ingredients';
  return `${inStock} of ${total} ${noun} in stock`;
}

function scoreOf(s: MealStockSuggestion): number[] {
  return [
    s.coverageRatio,
    s.inStockCount,
    -s.missing.length,
    s.usesExpiringStock ? 1 : 0,
    s.balanced ? 1 : 0,
    -s.topUpMax,
    // Stable name tie-break is applied separately.
  ];
}

function cmpScore(a: MealStockSuggestion, b: MealStockSuggestion): number {
  const sa = scoreOf(a);
  const sb = scoreOf(b);
  for (let i = 0; i < sa.length; i++) {
    if (sa[i] !== sb[i]) return sb[i] - sa[i];
  }
  return a.mealName.localeCompare(b.mealName);
}

function buyLine(item: MissingBuyItem): string {
  return `${shortItemName(item.itemName)} (${formatStockQty(item.quantity)} ${formatUnit(item.quantity, item.unit)})`;
}

export function suggestionMessage(s: Pick<
  MealStockSuggestion,
  'noPurchaseNeeded' | 'isTopUp' | 'withinBudget' | 'missing' | 'topUpMin' | 'topUpMax' | 'pricesStale' | 'shortfallNgn'
> & { budget: number }): string {
  if (s.noPurchaseNeeded) return 'No purchase needed. You can cook this from stock.';
  if (s.isTopUp && s.withinBudget) {
    const n = s.missing.length;
    const noun = n === 1 ? 'item' : 'items';
    const items = s.missing.map(buyLine).join(', ');
    const stale = s.pricesStale ? ' Sample prices may be outdated.' : '';
    return `Buy ${n} ${noun} to cook this: ${items}, about ${formatNaira(s.topUpMin)}–${formatNaira(s.topUpMax)} (sample prices).${stale}`;
  }
  if (!s.withinBudget) {
    return `Not affordable within your ${formatNaira(s.budget)} budget: ${formatNaira(s.shortfallNgn)} short.`;
  }
  const n = s.missing.length;
  const noun = n === 1 ? 'item' : 'items';
  const stale = s.pricesStale ? ' Sample prices may be outdated.' : '';
  return `Needs ${n} more ${noun}: ${s.missing.map(buyLine).join(', ')}, about ${formatNaira(s.topUpMin)}–${formatNaira(s.topUpMax)} (sample prices).${stale}`;
}

function scoreMeal(
  template: MealTemplate,
  input: StockSuggestionInput,
  servings: number,
  pantry: Set<string>,
  useFirst: string[],
  today: string,
  allPrices: MarketPrice[]
): MealStockSuggestion {
  const needs = mealNeeds(template, servings);
  const coveredIngredients: string[] = [];
  const missing: MissingBuyItem[] = [];

  for (const need of needs) {
    if (pantry.has(need.itemName.toLowerCase())) {
      coveredIngredients.push(need.itemName);
      continue;
    }
    const have = availableQty(input.stock, need.itemName, need.unit, today);
    if (have + 1e-9 >= need.qty) {
      coveredIngredients.push(need.itemName);
      continue;
    }
    const shortfall = Math.max(0, need.qty - have);
    const quantity = roundPracticalQty(shortfall, need.unit);
    const price = lookupItemPrice(need.itemName, input.marketId, need.unit, allPrices);
    const priceStale = isOlderThan14Days(price.priceUpdatedAt, today);
    missing.push({
      itemName: need.itemName,
      neededQty: Math.round(shortfall * 100) / 100,
      quantity,
      unit: need.unit,
      costMin: Math.round(quantity * price.unitPriceMin),
      costMax: Math.round(quantity * price.unitPriceMax),
      priceSource: price.priceSource,
      priceUpdatedAt: price.priceUpdatedAt,
      priceStale,
    });
  }

  const topUpMin = missing.reduce((s, m) => s + m.costMin, 0);
  const topUpMax = missing.reduce((s, m) => s + m.costMax, 0);
  const withinBudget = topUpMax <= input.totalBudget;
  const shortfallNgn = Math.max(0, topUpMax - input.totalBudget);
  const noPurchaseNeeded = missing.length === 0;
  const isTopUp = missing.length === 1 || missing.length === 2;
  const buyable = withinBudget && (noPurchaseNeeded || isTopUp);
  const pricesStale = missing.some((m) => m.priceStale);
  const usesExpiringStock = useFirst.some((name) =>
    template.ingredients.some((i) => i.itemName === name && (coveredIngredients.includes(name) || missing.some((m) => m.itemName === name)))
  );
  const plate = mealPlate(template.ingredients.map((i) => i.itemName));
  const allGroups: PlateGroup[] = ['energy', 'protein', 'vegFruit'];
  const plateGroups = allGroups.filter((g) => plate.has(g));
  const missingPlateGroups = allGroups.filter((g) => !plate.has(g));
  const ingredientCount = needs.length;
  const inStockCount = coveredIngredients.length;
  const draft = {
    noPurchaseNeeded,
    isTopUp,
    withinBudget,
    missing,
    topUpMin,
    topUpMax,
    pricesStale,
    shortfallNgn,
    budget: input.totalBudget,
  };

  return {
    mealId: template.id,
    mealName: template.name,
    periods: template.periods,
    servings,
    ingredientCount,
    inStockCount,
    coverageRatio: ingredientCount === 0 ? 0 : inStockCount / ingredientCount,
    coverageLabel: coverageLabel(inStockCount, ingredientCount),
    coveredIngredients,
    missing,
    topUpMin,
    topUpMax,
    withinBudget,
    shortfallNgn,
    buyable,
    noPurchaseNeeded,
    isTopUp,
    pricesStale,
    usesExpiringStock,
    plateGroups,
    missingPlateGroups,
    balanced: missingPlateGroups.length === 0,
    message: suggestionMessage(draft),
    closestAffordableNote: null,
  };
}

/**
 * Rank compatible meals by how much of their (portion-scaled) ingredient list
 * is already in kitchen stock. Top-up cost is the top of the sample price
 * range and is the figure the hard budget cap uses.
 */
export function suggestMealsFromStock(input: StockSuggestionInput): StockSuggestionResult {
  const today = input.today || todayISO();
  const allPrices = input.allPrices ?? SAMPLE_MARKET_PRICES;
  const servings = householdServings(input.householdAdults, input.householdChildren, input.householdChildAges);
  const pantry = pantrySet(input.pantryItems);
  // eslint-disable-next-line react-hooks/rules-of-hooks -- useFirstItems is a pure kitchen-stock helper, not a React hook
  const useFirst = useFirstItems(input.stock, undefined, today);
  const emptyStock = input.stock.every((s) => availableQty(input.stock, s.itemName, s.unit, today) <= 0);

  const pool = SAMPLE_MEAL_TEMPLATES.filter((t) =>
    isRecipeCombinationSensible(t) &&
    isMealCompatible(t, input.dietType, input.allergies, input.dislikes, input.healthConditions)
  );
  const suggestions = pool
    .map((t) => scoreMeal(t, input, servings, pantry, useFirst, today, allPrices))
    .sort(cmpScore);

  const affordable = suggestions.filter((s) => s.withinBudget);
  const balancedAffordable = affordable.filter((s) => s.balanced);
  let closestAffordable: MealStockSuggestion | null = null;
  let balanceNote: string | null = null;

  if (affordable.length > 0 && balancedAffordable.length === 0) {
    closestAffordable = [...affordable].sort((a, b) => {
      if (a.plateGroups.length !== b.plateGroups.length) return b.plateGroups.length - a.plateGroups.length;
      return cmpScore(a, b);
    })[0];
    const missing = describeMissingGroups(closestAffordable.missingPlateGroups);
    const note = `This is the closest affordable option. It is missing ${missing}.`;
    closestAffordable.closestAffordableNote = note;
    const idx = suggestions.findIndex((s) => s.mealId === closestAffordable!.mealId);
    if (idx >= 0) suggestions[idx].closestAffordableNote = note;
    balanceNote = note;
  }

  return { suggestions, closestAffordable, balanceNote, emptyStock };
}
