import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog.js';
import type {
  GroceryItem,
  MarketPrice,
  MealPeriod,
  MealTemplate,
  PlannedMeal,
} from '../types/chowkart';
import { describeMissingGroups, mealPlate, planBalance, type PlateGroup } from './nutrition.js';
import {
  buildGroceryFromMeals,
  formatNaira,
  fitsSlot,
  householdServings,
  isMealCompatible,
  isSwallowMeal,
  mealFieldsFromTemplate,
  priceMealTemplate,
  recalculateGroceryTotals,
  type GeneratedPlanResult,
  type PlannerInput,
} from './plannerEngine.js';

export const LOGISTICS_ITEM_NAME = 'Market Transport, Pepper Grinding & Gas Reserve';

const ALL_PERIODS: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
const FAVOURED_MEALS = [
  'Party-Style Jollof Rice & Fried Plantain',
  'Ewa Riro (Honey Beans) & Fried Dodo',
  'Egusi Soup & Semovita Swallow',
];

export function logisticsBufferAmounts(foodMin: number, foodMax: number): { min: number; max: number } {
  return {
    min: Math.max(300, Math.round((foodMin * 0.07) / 50) * 50),
    max: Math.max(500, Math.round((foodMax * 0.09) / 50) * 50),
  };
}

function appendLogistics(
  groceryItems: GroceryItem[],
  planId: string,
  userId: string,
  foodMin: number,
  foodMax: number
): GroceryItem[] {
  const buffer = logisticsBufferAmounts(foodMin, foodMax);
  return [
    ...groceryItems.filter((i) => i.name !== LOGISTICS_ITEM_NAME),
    {
      id: `gi_${planId}_logistics`,
      planId,
      userId,
      name: LOGISTICS_ITEM_NAME,
      category: 'Other Essentials',
      quantity: 1,
      unit: 'reserve',
      unitPriceMin: buffer.min,
      unitPriceMax: buffer.max,
      lineTotalMin: buffer.min,
      lineTotalMax: buffer.max,
      priceSource: 'Sample Price',
      priceUpdatedAt: new Date().toISOString().slice(0, 10),
      isPurchased: false,
      actualPaid: null,
      linkedMealIds: [],
      isCustom: true,
    },
  ];
}

function periodSets(mealsPerDay: number): MealPeriod[][] {
  if (mealsPerDay >= 3) return [ALL_PERIODS];
  if (mealsPerDay === 2) {
    return [
      ['Breakfast', 'Lunch'],
      ['Breakfast', 'Dinner'],
      ['Lunch', 'Dinner'],
    ];
  }
  return [['Breakfast'], ['Lunch'], ['Dinner']];
}

function templatesForPeriod(pool: MealTemplate[], period: MealPeriod): MealTemplate[] {
  // Swallows (eba, amala, fufu…) are heavy: lunch only, so never two in a day.
  const hits = pool.filter((m) => fitsSlot(m, period));
  return hits.length > 0 ? hits : pool.filter((m) => period === 'Lunch' || !isSwallowMeal(m));
}

function dayPlate(templates: MealTemplate[]): Set<PlateGroup> {
  const plate = new Set<PlateGroup>();
  for (const t of templates) {
    for (const g of mealPlate(t.ingredients.map((i) => i.itemName))) plate.add(g);
  }
  return plate;
}

function isBalancedTemplates(templates: MealTemplate[]): boolean {
  const plate = dayPlate(templates);
  return plate.has('energy') && plate.has('protein') && plate.has('vegFruit');
}

function missingGroupsOf(templates: MealTemplate[]): PlateGroup[] {
  const plate = dayPlate(templates);
  return (['energy', 'protein', 'vegFruit'] as PlateGroup[]).filter((g) => !plate.has(g));
}

function patternKey(templates: MealTemplate[]): string {
  return templates.map((t) => t.name).join('|');
}

function enumeratePatterns(pool: MealTemplate[], periods: MealPeriod[], requireBalanced: boolean): MealTemplate[][] {
  let combos: MealTemplate[][] = [[]];
  for (const period of periods) {
    const choices = templatesForPeriod(pool, period);
    const next: MealTemplate[][] = [];
    for (const prefix of combos) {
      // Never the same dish twice in one day.
      for (const t of choices) if (!prefix.includes(t)) next.push([...prefix, t]);
    }
    combos = next;
  }
  return requireBalanced ? combos.filter(isBalancedTemplates) : combos;
}

function makeMealsForPatterns(
  planId: string,
  userId: string,
  dayLabels: string[],
  periods: MealPeriod[],
  patternsByDay: MealTemplate[][],
  servings: number,
  pantryItems: string[],
  marketId: string,
  allPrices: MarketPrice[]
): PlannedMeal[] {
  const meals: PlannedMeal[] = [];
  dayLabels.forEach((dayLabel, dayIndex) => {
    const pattern = patternsByDay[dayIndex] || patternsByDay[0];
    periods.forEach((period, pIdx) => {
      const chosen = pattern[pIdx];
      if (!chosen) return;
      meals.push({
        id: `meal_${planId}_${dayIndex}_${period.toLowerCase()}`,
        planId,
        userId,
        dayIndex,
        dayLabel,
        period,
        ...mealFieldsFromTemplate(chosen, servings, pantryItems, marketId, allPrices),
      });
    });
  });
  return meals;
}

interface Basket {
  meals: PlannedMeal[];
  groceryItems: GroceryItem[];
  foodMin: number;
  foodMax: number;
  minTotal: number;
  maxTotal: number;
  includedLogistics: boolean;
  days: number;
  mealsPerDay: number;
  periods: MealPeriod[];
  patternsByDay: MealTemplate[][];
  missingFoodGroups: PlateGroup[];
}

function costBasket(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  dayLabels: string[],
  periods: MealPeriod[],
  patternsByDay: MealTemplate[][],
  servings: number,
  templateByName: Map<string, MealTemplate>,
  includeLogistics: boolean
): Basket {
  const meals = makeMealsForPatterns(
    planId,
    input.userId,
    dayLabels,
    periods,
    patternsByDay,
    servings,
    input.pantryItems,
    input.marketId,
    allPrices
  );
  let groceryItems = buildGroceryFromMeals(
    planId,
    input.userId,
    meals,
    templateByName,
    input.pantryItems,
    input.marketId,
    allPrices,
    [],
    input.stockOnHand || {}
  );
  const food = recalculateGroceryTotals(groceryItems, input.totalBudget);
  let includedLogistics = false;
  if (includeLogistics && groceryItems.length > 0) {
    groceryItems = appendLogistics(groceryItems, planId, input.userId, food.estimatedMinTotal, food.estimatedMaxTotal);
    includedLogistics = true;
  }
  const totals = recalculateGroceryTotals(groceryItems, input.totalBudget);
  const missing = [...new Set(patternsByDay.flatMap(missingGroupsOf))];
  return {
    meals,
    groceryItems,
    foodMin: food.estimatedMinTotal,
    foodMax: food.estimatedMaxTotal,
    minTotal: totals.estimatedMinTotal,
    maxTotal: totals.estimatedMaxTotal,
    includedLogistics,
    days: dayLabels.length,
    mealsPerDay: periods.length,
    periods,
    patternsByDay,
    missingFoodGroups: missing,
  };
}

function favouredHits(pattern: MealTemplate[]): number {
  return pattern.filter((t) => FAVOURED_MEALS.includes(t.name) || t.ownRecipe).length;
}

function quickScore(pattern: MealTemplate[]): number {
  return pattern.filter((t) => (t.prepMinutes ?? 35) <= 25).length;
}

function batchScore(pattern: MealTemplate[]): number {
  return pattern.filter((t) => Boolean(t.batchFriendly)).length;
}

/**
 * With the full Nigerian catalogue there are thousands of breakfast × lunch ×
 * dinner combinations, too many to price one by one. Keep a shortlist per meal
 * time: the user's own recipes, recipes using food in stock, recipes matching
 * the chosen cooking style / focus mode, the favourites, the cheapest ones,
 * then a spread across the price range so bigger budgets still get richer dishes.
 */
const SHORTLIST_PER_PERIOD = 9;
export function shortlistMeals(
  pool: MealTemplate[],
  input: PlannerInput,
  allPrices: MarketPrice[],
  perPeriod = SHORTLIST_PER_PERIOD
): MealTemplate[] {
  if (pool.length <= perPeriod * 2) return pool;
  const stock = input.stockOnHand || {};
  const stockKeys = Object.keys(stock).filter((k) => (stock[k] || 0) > 0);
  const wanted = new Set([...(input.useFirst || []), ...stockKeys]);
  const effectivePantry =
    stockKeys.length > 0 ? [...input.pantryItems, ...stockKeys] : input.pantryItems;
  const cost = new Map(
    pool.map((t) => [t, priceMealTemplate(t, 1, effectivePantry, input.marketId, allPrices).estimatedCostMax])
  );
  const wantQuick = input.cookingStyle === 'quick' || input.focusMode === 'quick_student';
  const wantBatch = input.cookingStyle === 'batch';
  const wantProtein = input.focusMode === 'high_protein';
  const wantStretch = input.focusMode === 'stretch_budget';

  const keep = new Set<MealTemplate>();
  for (const period of ALL_PERIODS) {
    const options = templatesForPeriod(pool, period).sort((a, b) => (cost.get(a) || 0) - (cost.get(b) || 0) || a.name.localeCompare(b.name));
    const picked: MealTemplate[] = [];
    const add = (t: MealTemplate) => { if (!picked.includes(t) && picked.length < perPeriod) picked.push(t); };
    options.filter((t) => t.ownRecipe).forEach((t) => picked.push(t)); // always try the user's own
    options.filter((t) => t.ingredients.some((i) => wanted.has(i.itemName))).slice(0, 3).forEach(add);
    if (wantQuick) {
      options.filter((t) => (t.prepMinutes ?? 35) <= 25).slice(0, 4).forEach(add);
    }
    if (wantBatch) {
      options.filter((t) => Boolean(t.batchFriendly)).slice(0, 4).forEach(add);
    }
    if (wantProtein) {
      options.filter((t) => proteinScore([t]) >= 2).slice(0, 3).forEach(add);
    }
    if (!wantStretch) {
      options.filter((t) => FAVOURED_MEALS.includes(t.name)).forEach(add);
    }
    options.slice(0, wantStretch ? 6 : 4).forEach(add); // cheapest
    const rest = options.filter((t) => !picked.includes(t));
    const room = Math.max(0, perPeriod - picked.length);
    for (let i = 0; i < room && rest.length > 0; i++) add(rest[Math.floor(((i + 0.5) * rest.length) / room)]);
    picked.forEach((t) => keep.add(t));
  }
  return pool.filter((t) => keep.has(t));
}

function stockHits(pattern: MealTemplate[], stockOnHand: Record<string, number>, useFirst: string[]): number {
  const wanted = new Set([...useFirst, ...Object.keys(stockOnHand).filter((k) => (stockOnHand[k] || 0) > 0)]);
  if (wanted.size === 0) return 0;
  let n = 0;
  for (const t of pattern) {
    if (t.ingredients.some((i) => wanted.has(i.itemName))) n += 1;
  }
  return n;
}

function uniqueNames(patterns: MealTemplate[][]): number {
  return new Set(patterns.flatMap((p) => p.map((t) => t.name))).size;
}

function proteinScore(pattern: MealTemplate[]): number {
  let n = 0;
  for (const t of pattern) {
    if (mealPlate(t.ingredients.map((i) => i.itemName)).has('protein')) n += 1;
    if (t.ingredients.some((i) => /chicken|fish|egg|beans/i.test(i.itemName))) n += 1;
  }
  return n;
}

interface ScopeSearch {
  days: number;
  mealsPerDay: number;
  requireBalanced: boolean;
  includeLogistics: boolean;
}

function bestConstantBasket(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  dayLabels: string[],
  pool: MealTemplate[],
  servings: number,
  templateByName: Map<string, MealTemplate>,
  scope: ScopeSearch,
  cap: number
): Basket | null {
  const periodOptions = periodSets(scope.mealsPerDay);
  let best: Basket | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  const stock = input.stockOnHand || {};
  const useFirst = input.useFirst || [];
  const wantQuick = input.cookingStyle === 'quick' || input.focusMode === 'quick_student';
  const wantBatch = input.cookingStyle === 'batch';

  for (const periods of periodOptions) {
    const patterns = enumeratePatterns(pool, periods, scope.requireBalanced);
    for (const pattern of patterns) {
      const patternsByDay = dayLabels.map(() => pattern);
      const basket = costBasket(
        input,
        allPrices,
        planId,
        dayLabels,
        periods,
        patternsByDay,
        servings,
        templateByName,
        scope.includeLogistics
      );
      if (basket.maxTotal > cap) continue;
      // Cheapest max total wins. Ties: more favoured meals, stock/use-first use,
      // cookingStyle/focusMode match, then name order.
      const prefBonus =
        favouredHits(pattern) * 50 +
        stockHits(pattern, stock, useFirst) * 40 +
        (input.focusMode === 'high_protein' ? proteinScore(pattern) * 30 : 0) +
        (wantQuick ? quickScore(pattern) * 60 : 0) +
        (wantBatch ? batchScore(pattern) * 60 : 0);
      const rank =
        basket.maxTotal * 1e9 +
        (1000 - prefBonus) * 1e3 +
        patternKey(pattern).length;
      if (rank < bestRank) {
        best = basket;
        bestRank = rank;
      }
    }
  }
  return best;
}

function weekScore(
  patterns: MealTemplate[][],
  maxTotal: number,
  useFirst: string[],
  input: Pick<PlannerInput, 'focusMode' | 'cookingStyle'>
): number {
  const highProtein = input.focusMode === 'high_protein';
  const stretchBudget = input.focusMode === 'stretch_budget';
  const wantQuick = input.cookingStyle === 'quick' || input.focusMode === 'quick_student';
  const wantBatch = input.cookingStyle === 'batch';

  const varietyWeight = stretchBudget ? 2000 : wantBatch ? 3500 : 10000;
  const costPenalty = stretchBudget ? maxTotal * 5 : maxTotal / 1000;

  return (
    uniqueNames(patterns) * varietyWeight +
    patterns.reduce((s, p) => s + favouredHits(p), 0) * (stretchBudget ? 100 : 300) +
    patterns.reduce((s, p) => s + stockHits(p, {}, useFirst), 0) * 500 +
    (highProtein ? patterns.reduce((s, p) => s + proteinScore(p), 0) * 200 : 0) +
    (wantQuick ? patterns.reduce((s, p) => s + quickScore(p), 0) * 2500 : 0) +
    (wantBatch ? patterns.reduce((s, p) => s + batchScore(p), 0) * 2500 : 0) -
    costPenalty
  );
}

function varyBasket(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  dayLabels: string[],
  pool: MealTemplate[],
  servings: number,
  templateByName: Map<string, MealTemplate>,
  base: Basket,
  cap: number,
  includeLogistics: boolean
): Basket {
  const periods = base.periods;
  const requireBalanced = base.missingFoodGroups.length === 0;
  const candidates = enumeratePatterns(pool, periods, requireBalanced);
  if (candidates.length === 0) return base;
  const useFirst = input.useFirst || [];
  const fallback = base.patternsByDay[0] || candidates[0];
  const chosen: MealTemplate[][] = dayLabels.map((_, i) => base.patternsByDay[i] || fallback);
  const current = costBasket(
    input,
    allPrices,
    planId,
    dayLabels,
    periods,
    chosen,
    servings,
    templateByName,
    includeLogistics
  );
  if (current.maxTotal > cap) return base;

  // Upgrade a repeating week (up to 7 days). Longer plans tile that week so a
  // 30-day preview stays fast without changing the budget cap or meal rules.
  const weekLen = Math.min(7, dayLabels.length);
  const prefixLabels = dayLabels.slice(0, weekLen);
  const prefixCap =
    dayLabels.length === weekLen ? cap : Math.max(0, Math.floor((cap * weekLen) / dayLabels.length));
  let weekChosen: MealTemplate[][] = prefixLabels.map((_, i) => chosen[i] || fallback);

  const costWeek = (patterns: MealTemplate[][]) =>
    costBasket(input, allPrices, planId, prefixLabels, periods, patterns, servings, templateByName, includeLogistics);
  const costFull = (patterns: MealTemplate[][]) =>
    costBasket(input, allPrices, planId, dayLabels, periods, patterns, servings, templateByName, includeLogistics);

  let weekCurrent = costWeek(weekChosen);
  if (weekCurrent.maxTotal <= prefixCap) {
    for (let d = 0; d < weekLen; d++) {
      let bestPattern = weekChosen[d];
      let bestScore = weekScore(weekChosen, weekCurrent.maxTotal, useFirst, input);
      for (const pattern of candidates) {
        if (patternKey(pattern) === patternKey(weekChosen[d])) continue;
        const trialDays = weekChosen.map((p, i) => (i === d ? pattern : p));
        const basket = costWeek(trialDays);
        if (basket.maxTotal > prefixCap) continue;
        const score = weekScore(trialDays, basket.maxTotal, useFirst, input);
        if (score > bestScore) {
          bestScore = score;
          bestPattern = pattern;
        }
      }
      if (patternKey(bestPattern) !== patternKey(weekChosen[d])) {
        weekChosen = weekChosen.map((p, i) => (i === d ? bestPattern : p));
        weekCurrent = costWeek(weekChosen);
        if (weekCurrent.maxTotal > prefixCap) break;
      }
    }
  }

  const tiled = dayLabels.map((_, i) => weekChosen[i % weekLen]);
  const tiledBasket = costFull(tiled);
  if (tiledBasket.maxTotal <= cap) return tiledBasket;

  const mixed = dayLabels.map((_, i) => (i < weekLen ? weekChosen[i] : fallback));
  const mixedBasket = costFull(mixed);
  if (mixedBasket.maxTotal <= cap) return mixedBasket;

  return current.maxTotal <= cap ? current : base;
}

function applyUseFirst(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  pool: MealTemplate[],
  servings: number,
  templateByName: Map<string, MealTemplate>,
  basket: Basket,
  cap: number,
  includeLogistics: boolean
): Basket {
  const useFirst = input.useFirst || [];
  if (useFirst.length === 0) return basket;
  const dayLabels = basket.meals
    .reduce<string[]>((labels, m) => {
      if (!labels.includes(m.dayLabel)) labels.push(m.dayLabel);
      return labels;
    }, []);
  const patterns = basket.patternsByDay.map((p) => p.slice());
  if (patterns.length === 0) return basket;
  const day0 = patterns[0].slice();
  for (const item of useFirst) {
    if (day0.some((t) => t.ingredients.some((i) => i.itemName === item))) continue;
    for (let slot = 0; slot < day0.length; slot++) {
      const period = basket.periods[slot];
      const alt = pool.find(
        (t) =>
          templatesForPeriod(pool, period).includes(t) &&
          !day0.some((other, i) => i !== slot && other === t) &&
          t.ingredients.some((i) => i.itemName === item)
      );
      if (!alt) continue;
      const next = day0.slice();
      next[slot] = alt;
      const trialPatterns = [next, ...patterns.slice(1)];
      const trial = costBasket(
        input,
        allPrices,
        planId,
        dayLabels,
        basket.periods,
        trialPatterns,
        servings,
        templateByName,
        includeLogistics
      );
      if (trial.maxTotal <= cap) {
        day0[slot] = alt;
        patterns[0] = day0;
        break;
      }
    }
  }
  const next = costBasket(
    input,
    allPrices,
    planId,
    dayLabels,
    basket.periods,
    patterns,
    servings,
    templateByName,
    includeLogistics
  );
  return next.maxTotal <= cap ? next : basket;
}

export function annotateStockPantry(
  meals: PlannedMeal[],
  templateByName: Map<string, MealTemplate>,
  pantryItems: string[],
  stockOnHand: Record<string, number>,
  marketId: string,
  allPrices: MarketPrice[]
): void {
  if (Object.keys(stockOnHand).length === 0) return;
  const needed = new Map<string, number>();
  for (const meal of meals) {
    const t = templateByName.get(meal.name);
    if (!t) continue;
    const scale = meal.servings / Math.max(1, t.baseServings);
    for (const ing of t.ingredients) needed.set(ing.itemName, (needed.get(ing.itemName) || 0) + ing.baseQty * scale);
  }
  const covered = [...needed]
    .filter(([name, qty]) => (stockOnHand[name] || 0) >= qty - 0.05)
    .map(([name]) => name);
  if (covered.length === 0) return;
  const effectivePantry = [...pantryItems, ...covered];
  for (const meal of meals) {
    const t = templateByName.get(meal.name);
    if (t) Object.assign(meal, mealFieldsFromTemplate(t, meal.servings, effectivePantry, marketId, allPrices));
  }
}

function buildBudgetMessage(opts: {
  budget: number;
  requestedDays: number;
  actualDays: number;
  actualMealsPerDay: number;
  minimumBudgetNeeded: number;
  missing: PlateGroup[];
  dayMissing: { dayLabel: string; missing: PlateGroup[] }[];
  wantedLogistics: boolean;
  includedLogistics: boolean;
  hasMeals: boolean;
}): string {
  const parts: string[] = [];
  parts.push(
    `This list stays within your ${formatNaira(opts.budget)} budget at the top of the sample price range.`
  );
  if (opts.minimumBudgetNeeded > 0) {
    parts.push(
      `The requested ${opts.requestedDays}-day plan (breakfast, lunch and dinner each day) would need at least ${formatNaira(opts.minimumBudgetNeeded)} at sample prices (upper end of the range).`
    );
  }
  if (!opts.hasMeals) {
    parts.push('No complete meal could be priced within the budget from the sample prices.');
  } else if (opts.actualDays !== opts.requestedDays || opts.actualMealsPerDay !== 3) {
    const dayWord = opts.actualDays === 1 ? 'day' : 'days';
    const mealWord = opts.actualMealsPerDay === 1 ? 'meal' : 'meals';
    parts.push(`This plan covers ${opts.actualDays} ${dayWord} with ${opts.actualMealsPerDay} ${mealWord} each day instead.`);
  }
  const missingFromDays = [...new Set(opts.dayMissing.flatMap((d) => d.missing))];
  const missing = missingFromDays.length > 0 ? missingFromDays : opts.missing;
  if (missing.length > 0) {
    const dayBits = opts.dayMissing
      .filter((d) => d.missing.length > 0)
      .map((d) => `${d.dayLabel} is missing ${describeMissingGroups(d.missing)}`);
    if (dayBits.length > 0) parts.push(`${dayBits.join('. ')}.`);
    else parts.push(`The plan is missing ${describeMissingGroups(missing)}.`);
  }
  if (opts.wantedLogistics && !opts.includedLogistics) {
    parts.push('Market transport, pepper grinding and gas reserve is not included because it would go over the budget.');
  }
  return parts.join(' ');
}

function cheapestAllowedPartialList(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  pool: MealTemplate[],
  templateByName: Map<string, MealTemplate>,
  servings: number
): Basket {
  // Buy the cheapest practical ingredients from the cheapest single compatible meal that fit the cap, even if the meal is incomplete.
  const empty: Basket = {
    meals: [],
    groceryItems: [],
    foodMin: 0,
    foodMax: 0,
    minTotal: 0,
    maxTotal: 0,
    includedLogistics: false,
    days: 0,
    mealsPerDay: 0,
    periods: [],
    patternsByDay: [],
    missingFoodGroups: ['energy', 'protein', 'vegFruit'],
  };
  if (pool.length === 0) return empty;
  const ranked = [...pool].sort((a, b) => {
    const ca = costBasket(
      input,
      allPrices,
      planId,
      ['Day 1'],
      [a.periods[0] || 'Lunch'],
      [[a]],
      servings,
      templateByName,
      false
    );
    const cb = costBasket(
      input,
      allPrices,
      planId,
      ['Day 1'],
      [b.periods[0] || 'Lunch'],
      [[b]],
      servings,
      templateByName,
      false
    );
    return ca.maxTotal - cb.maxTotal || a.name.localeCompare(b.name);
  });
  for (const t of ranked) {
    const period = t.periods[0] || 'Lunch';
    const basket = costBasket(input, allPrices, planId, ['Day 1'], [period], [[t]], servings, templateByName, false);
    if (basket.maxTotal <= input.totalBudget && (basket.groceryItems.length > 0 || basket.meals.length > 0)) {
      return basket;
    }
    // If the full meal does not fit, drop items from the most expensive line until the list fits, then do not attach the meal (it would not be cookable).
    const items = [...basket.groceryItems].sort((a, b) => a.lineTotalMax - b.lineTotalMax);
    const kept: GroceryItem[] = [];
    let max = 0;
    let min = 0;
    for (const item of items) {
      if (max + item.lineTotalMax <= input.totalBudget) {
        kept.push(item);
        max += item.lineTotalMax;
        min += item.lineTotalMin;
      }
    }
    if (kept.length > 0) {
      return {
        ...empty,
        groceryItems: kept,
        foodMin: min,
        foodMax: max,
        minTotal: min,
        maxTotal: max,
        missingFoodGroups: ['energy', 'protein', 'vegFruit'],
      };
    }
  }
  return empty;
}

/**
 * Longest in-budget constant basket for one meals/balance/logistics band.
 * Tries the full requested length first (the common case), then binary-searches
 * shorter lengths. Equivalent to scanning requestedDays…1 and taking the first hit.
 */
function firstFittingBasket(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  requestedDayLabels: string[],
  pool: MealTemplate[],
  servings: number,
  templateByName: Map<string, MealTemplate>,
  band: Omit<ScopeSearch, 'days'>,
  requestedDays: number,
  cap: number
): Basket | null {
  const tryDays = (days: number): Basket | null =>
    bestConstantBasket(
      input,
      allPrices,
      planId,
      requestedDayLabels.slice(0, days),
      pool,
      servings,
      templateByName,
      { ...band, days },
      cap
    );

  const full = tryDays(requestedDays);
  if (full) return full;
  if (requestedDays <= 1) return null;

  let lo = 1;
  let hi = requestedDays - 1;
  let best: Basket | null = null;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const hit = tryDays(mid);
    if (hit) {
      best = hit;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * List-first planner: build a grocery list whose top-of-range total stays
 * within the budget, then assign meals that this list (plus pantry/stock) can cook.
 */
export function planListFirst(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  requestedDayLabels: string[],
  requestedDays: number,
  compatibleMeals: MealTemplate[]
): Omit<GeneratedPlanResult, 'plan'> & { durationDays: number; selectedDays: string[] } {
  const servings = householdServings(input.householdAdults, input.householdChildren);
  const templateByName = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
  compatibleMeals = shortlistMeals(compatibleMeals, input, allPrices);
  const wantLogistics = Boolean(input.includeLogisticsBuffer);

  const fullDays = requestedDayLabels.slice(0, requestedDays);
  const minWithLogistics = bestConstantBasket(
    input,
    allPrices,
    planId,
    fullDays,
    compatibleMeals,
    servings,
    templateByName,
    { days: requestedDays, mealsPerDay: 3, requireBalanced: true, includeLogistics: wantLogistics },
    Number.POSITIVE_INFINITY
  );
  const minBalanced = minWithLogistics ||
    bestConstantBasket(
      input,
      allPrices,
      planId,
      fullDays,
      compatibleMeals,
      servings,
      templateByName,
      { days: requestedDays, mealsPerDay: 3, requireBalanced: true, includeLogistics: false },
      Number.POSITIVE_INFINITY
    );
  const minAny =
    minBalanced ||
    bestConstantBasket(
      input,
      allPrices,
      planId,
      fullDays,
      compatibleMeals,
      servings,
      templateByName,
      { days: requestedDays, mealsPerDay: 3, requireBalanced: false, includeLogistics: wantLogistics },
      Number.POSITIVE_INFINITY
    ) ||
    bestConstantBasket(
      input,
      allPrices,
      planId,
      fullDays,
      compatibleMeals,
      servings,
      templateByName,
      { days: requestedDays, mealsPerDay: 3, requireBalanced: false, includeLogistics: false },
      Number.POSITIVE_INFINITY
    );

  const minimumBudgetNeeded = minAny ? minAny.maxTotal : 0;

  const bands: Omit<ScopeSearch, 'days'>[] = [];
  const pushBands = (includeLogistics: boolean) => {
    bands.push({ mealsPerDay: 3, requireBalanced: true, includeLogistics });
    bands.push({ mealsPerDay: 3, requireBalanced: false, includeLogistics });
    for (const m of [2, 1] as const) {
      bands.push({ mealsPerDay: m, requireBalanced: true, includeLogistics });
      bands.push({ mealsPerDay: m, requireBalanced: false, includeLogistics });
    }
  };
  if (wantLogistics) pushBands(true);
  pushBands(false);

  const hasStock = Object.values(input.stockOnHand || {}).some((q) => (q || 0) > 0);
  const noStockInput: PlannerInput = hasStock ? { ...input, stockOnHand: {} } : input;
  let chosen: Basket | null = null;
  let varyInput: PlannerInput = input;
  const cap = input.totalBudget;

  for (const band of bands) {
    const hitWithStock = firstFittingBasket(
      input,
      allPrices,
      planId,
      requestedDayLabels,
      compatibleMeals,
      servings,
      templateByName,
      band,
      requestedDays,
      cap
    );
    if (!hitWithStock) continue;

    if (hasStock) {
      // If the same scope and day count already fit without stock, keep the
      // timetable stable so kitchen stock directly lowers the grocery bill
      // rather than spending the savings on pricier dishes.
      const hitWithoutStock = firstFittingBasket(
        noStockInput,
        allPrices,
        planId,
        requestedDayLabels,
        compatibleMeals,
        servings,
        templateByName,
        band,
        requestedDays,
        cap
      );
      if (hitWithoutStock && hitWithoutStock.days >= hitWithStock.days) {
        chosen = hitWithoutStock;
        varyInput = noStockInput;
        break;
      }
    }

    chosen = hitWithStock;
    varyInput = input;
    break;
  }

  if (!chosen) {
    chosen = cheapestAllowedPartialList(input, allPrices, planId, compatibleMeals, templateByName, servings);
  } else {
    // When the chosen scope fits, spend leftover on a more varied Nigerian week if it still stays in budget.
    chosen = varyBasket(
      varyInput,
      allPrices,
      planId,
      requestedDayLabels.slice(0, chosen.days),
      compatibleMeals,
      servings,
      templateByName,
      chosen,
      cap,
      chosen.includedLogistics
    );
    chosen = applyUseFirst(
      input,
      allPrices,
      planId,
      compatibleMeals,
      servings,
      templateByName,
      chosen,
      cap,
      chosen.includedLogistics
    );
  }

  // Re-cost final timetable with stock so grocery quantities and totals are exact.
  if (chosen.days > 0 && chosen.patternsByDay.length > 0) {
    chosen = costBasket(
      input,
      allPrices,
      planId,
      requestedDayLabels.slice(0, chosen.days),
      chosen.periods,
      chosen.patternsByDay,
      servings,
      templateByName,
      chosen.includedLogistics
    );
  }

  annotateStockPantry(
    chosen.meals,
    templateByName,
    input.pantryItems,
    input.stockOnHand || {},
    input.marketId,
    allPrices
  );

  const totals = recalculateGroceryTotals(chosen.groceryItems, input.totalBudget);
  // Hard cap: never return a list whose shown upper total exceeds the budget.
  if (totals.estimatedMaxTotal > input.totalBudget) {
    chosen = {
      ...chosen,
      meals: [],
      groceryItems: [],
      minTotal: 0,
      maxTotal: 0,
      includedLogistics: false,
      days: 0,
      mealsPerDay: 0,
    };
  }

  const selectedDays = chosen.days > 0 ? requestedDayLabels.slice(0, chosen.days) : [];
  const dayMissing = planBalance(chosen.meals)
    .filter((d) => d.missing.length > 0)
    .map((d) => ({ dayLabel: d.dayLabel, missing: d.missing }));
  const requestedPlanFits =
    chosen.days === requestedDays &&
    chosen.mealsPerDay === 3 &&
    dayMissing.length === 0 &&
    chosen.meals.length === requestedDays * 3 &&
    (!wantLogistics || chosen.includedLogistics) &&
    chosen.maxTotal <= input.totalBudget &&
    minAny !== null &&
    minimumBudgetNeeded <= input.totalBudget;

  const budgetMessage = requestedPlanFits
    ? null
    : buildBudgetMessage({
        budget: input.totalBudget,
        requestedDays,
        actualDays: chosen.days,
        actualMealsPerDay: chosen.mealsPerDay,
        minimumBudgetNeeded,
        missing: chosen.missingFoodGroups,
        dayMissing,
        wantedLogistics: wantLogistics,
        includedLogistics: chosen.includedLogistics,
        hasMeals: chosen.meals.length > 0,
      });

  return {
    groceryItems: chosen.groceryItems,
    meals: chosen.meals,
    isOverBudget: false,
    overBudgetByMax: 0,
    rescueOptions: [],
    noCompatibleMeals: false,
    requestedPlanFits,
    minimumBudgetNeeded,
    budgetMessage,
    durationDays: chosen.days > 0 ? chosen.days : requestedDays,
    selectedDays: selectedDays.length > 0 ? selectedDays : requestedDayLabels,
  };
}
