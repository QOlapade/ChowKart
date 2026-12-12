import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog.js';
import type {
  GroceryItem,
  MarketPrice,
  MealPeriod,
  MealTemplate,
  PlannedMeal,
} from '../types/chowkart';
import { isLimitedDish } from './healthConditions.js';
import { convertQty, defaultUnitFor } from './kitchenStock.js';
import { mealFamily, mealProtein } from './mealFamily.js';
import { withPortions } from './mealPortions.js';
import { describeMealPeriods, wantedMealPeriods } from './mealPeriods.js';
import { describeMissingGroups, mealPlate, planBalance, type PlateGroup } from './nutrition.js';
import {
  buildGroceryFromMeals,
  formatNaira,
  fitsSlot,
  householdServings,
  isSwallowMeal,
  lookupItemPrice,
  mealFieldsFromTemplate,
  priceMealTemplate,
  qtyStep,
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

export function appendLogistics(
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

/** Every way to pick `mealsPerDay` of the meals the household cooks, in day order. */
function periodSets(mealsPerDay: number, wanted: readonly MealPeriod[] = ALL_PERIODS): MealPeriod[][] {
  if (mealsPerDay >= wanted.length) return [[...wanted]];
  if (mealsPerDay === 2) {
    const sets: MealPeriod[][] = [];
    for (let i = 0; i < wanted.length; i += 1) {
      for (let j = i + 1; j < wanted.length; j += 1) sets.push([wanted[i], wanted[j]]);
    }
    return sets;
  }
  return wanted.map((p) => [p]);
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

function missingGroupsOf(templates: MealTemplate[]): PlateGroup[] {
  const plate = dayPlate(templates);
  return (['energy', 'protein', 'vegFruit'] as PlateGroup[]).filter((g) => !plate.has(g));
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
  /** Repetition rules loosened to stay within budget (empty when all held). */
  relaxed?: RelaxedRule[];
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

/**
 * With the full Nigerian catalogue there are thousands of breakfast × lunch ×
 * dinner combinations, too many to price one by one. Keep a shortlist per meal
 * time: the user's own recipes, recipes using food in stock, recipes matching
 * the chosen cooking style / focus mode, the favourites, the cheapest ones,
 * then a spread across the price range so bigger budgets still get richer dishes.
 */
const SHORTLIST_PER_PERIOD = 13;
const isPreferred = (t: MealTemplate, input: PlannerInput) => Boolean(t.cuisine && input.preferCuisines?.includes(t.cuisine));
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
    const limited = (t: MealTemplate) => Number(isLimitedDish(t, input.healthConditions));
    const options = templatesForPeriod(pool, period).sort((a, b) => limited(a) - limited(b) || (cost.get(a) || 0) - (cost.get(b) || 0) || a.name.localeCompare(b.name));
    const picked: MealTemplate[] = [];
    const add = (t: MealTemplate) => { if (!picked.includes(t) && picked.length < perPeriod) picked.push(t); };
    options.filter((t) => t.ownRecipe).forEach((t) => picked.push(t)); // always try the user's own
    options.filter((t) => isPreferred(t, input)).slice(0, 5).forEach(add);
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
    options.slice(0, wantStretch ? 8 : 7).forEach(add); // cheapest
    const rest = options.filter((t) => !picked.includes(t));
    const room = Math.max(0, perPeriod - picked.length);
    for (let i = 0; i < room && rest.length > 0; i++) add(rest[Math.floor(((i + 0.5) * rest.length) / room)]);
    picked.forEach((t) => keep.add(t));
  }
  return pool.filter((t) => keep.has(t));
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

interface CompiledPattern {
  templates: MealTemplate[];
  /** Name id of the dish at each meal time, in period order. */
  slotNameIds: number[];
  /** Base-food family id at each meal time, in period order. */
  slotFamilyIds: number[];
  /** Main protein id at each meal time (0 = none). */
  slotProteinIds: number[];
  key: string;
  keyLen: number;
  slotIds: Int32Array;
  qtys: Float64Array;
  favHits: number;
  stockHits: number;
  useFirstHits: number;
  protScore: number;
  quickHits: number;
  batchHits: number;
  prefBonusWithStock: number;
  prefBonusNoStock: number;
}

interface PreparedTemplate {
  template: MealTemplate;
  nameId: number;
  familyId: number;
  proteinId: number;
  slotIds: Int32Array;
  qtys: Float64Array;
  plateMask: number;
  isFavoured: number;
  isQuick: number;
  isBatch: number;
  protScore: number;
  hasStockOrUseFirst: number;
  hasUseFirst: number;
}

interface FastSearchContext {
  numSlots: number;
  numNames: number;
  numFamilies: number;
  stapleByName: Uint8Array;
  limitedByName: Uint8Array;
  unitKindBySlot: Uint8Array;
  priceMaxBySlot: Int32Array;
  stockBySlot: Float64Array;
  wantHighProtein: boolean;
  wantQuick: boolean;
  wantBatch: boolean;
  wantStretch: boolean;
  /** The meals the household cooks each day. */
  wanted: MealPeriod[];
  getPatterns: (periods: MealPeriod[], requireBalanced: boolean) => CompiledPattern[];
  patternByKey: Map<string, CompiledPattern>;
}

function roundQtyFast(raw: number, kind: number): number {
  if (kind === 0) return Math.max(1, Math.ceil(raw - 1e-9));
  if (kind === 1) return Math.max(0.5, Math.ceil(raw * 2 - 1e-9) / 2);
  return Math.max(0.25, Math.ceil(raw * 4 - 1e-9) / 4);
}

function slotLineMaxFast(raw: number, have: number, kind: number, priceMax: number): number {
  if (raw <= 0) return 0;
  let rem = raw;
  if (have > 0) {
    rem -= have;
    if (rem <= 0.05) return 0;
  }
  return Math.round(roundQtyFast(rem, kind) * priceMax);
}

function buildFastSearchContext(
  pool: MealTemplate[],
  input: PlannerInput,
  allPrices: MarketPrice[],
  servings: number
): FastSearchContext {
  const catalogByName = new Map(FOOD_CATALOG.map((f) => [f.name, f]));
  const pantryLower = new Set(input.pantryItems.map((p) => p.toLowerCase()));
  const stock = input.stockOnHand || {};
  const useFirst = input.useFirst || [];
  const wantedStock = new Set([
    ...useFirst,
    ...Object.keys(stock).filter((k) => (stock[k] || 0) > 0),
  ]);
  const wantedUseFirst = new Set(useFirst);

  const slotKeyToId = new Map<string, number>();
  const unitKindArr: number[] = [];
  const priceMaxArr: number[] = [];
  const stockArr: number[] = [];
  const stockAssignedName = new Set<string>();

  const getSlot = (itemName: string, unit: string): number => {
    const key = `${itemName}::${unit.trim().toLowerCase()}`;
    const existing = slotKeyToId.get(key);
    if (existing !== undefined) return existing;
    const id = unitKindArr.length;
    slotKeyToId.set(key, id);

    const step = qtyStep(unit);
    const kind = step === 1 ? 0 : step === 0.5 ? 1 : 2;
    const pricing = lookupItemPrice(itemName, input.marketId, unit, allPrices);

    let stockInUnit = 0;
    const have = stock[itemName];
    if (have && have > 0 && !stockAssignedName.has(itemName)) {
      const stockUnit = defaultUnitFor(itemName);
      const conv = convertQty(itemName, have, stockUnit, unit);
      if (conv !== null && conv > 0) {
        stockInUnit = conv;
        stockAssignedName.add(itemName);
      }
    }

    unitKindArr.push(kind);
    priceMaxArr.push(pricing.unitPriceMax);
    stockArr.push(stockInUnit);
    return id;
  };

  const nameToId = new Map<string, number>();
  const getNameId = (name: string): number => {
    const existing = nameToId.get(name);
    if (existing !== undefined) return existing;
    const id = nameToId.size;
    nameToId.set(name, id);
    return id;
  };
  const familyToId = new Map<string, number>();
  const getFamilyId = (family: string): number => {
    const existing = familyToId.get(family);
    if (existing !== undefined) return existing;
    const id = familyToId.size;
    familyToId.set(family, id);
    return id;
  };

  const preparedByTemplate = new Map<MealTemplate, PreparedTemplate>();
  for (const t of pool) {
    const scale = servings / Math.max(1, t.baseServings);
    const agg = new Map<number, number>();
    for (const ing of t.ingredients) {
      if (pantryLower.has(ing.itemName.toLowerCase())) continue;
      const catalog = catalogByName.get(ing.itemName);
      const preferredUnit = catalog?.defaultUnit || ing.unit;
      const rawAmount = ing.baseQty * scale;
      let targetUnit = ing.unit;
      let convertedQty = rawAmount;
      const toPreferred = convertQty(ing.itemName, rawAmount, ing.unit, preferredUnit);
      if (toPreferred !== null) {
        targetUnit = preferredUnit;
        convertedQty = toPreferred;
      }
      const slotId = getSlot(ing.itemName, targetUnit);
      agg.set(slotId, (agg.get(slotId) || 0) + convertedQty);
    }

    const slotIds = new Int32Array(agg.size);
    const qtys = new Float64Array(agg.size);
    let idx = 0;
    for (const [s, q] of agg) {
      slotIds[idx] = s;
      qtys[idx] = q;
      idx += 1;
    }

    const plate = mealPlate(t.ingredients.map((i) => i.itemName));
    const plateMask =
      (plate.has('energy') ? 1 : 0) |
      (plate.has('protein') ? 2 : 0) |
      (plate.has('vegFruit') ? 4 : 0);

    preparedByTemplate.set(t, {
      template: t,
      nameId: getNameId(t.name),
      familyId: getFamilyId(mealFamily(t)),
      proteinId: PROTEINS.indexOf(mealProtein(t)),
      slotIds,
      qtys,
      plateMask,
      // A chosen home cuisine counts as eight favourites, so it wins ties on variety unless it costs a lot more.
      isFavoured: isPreferred(t, input) ? 8 : FAVOURED_MEALS.includes(t.name) || t.ownRecipe ? 1 : 0,
      isQuick: (t.prepMinutes ?? 35) <= 25 ? 1 : 0,
      isBatch: t.batchFriendly ? 1 : 0,
      protScore: proteinScore([t]),
      hasStockOrUseFirst:
        wantedStock.size > 0 && t.ingredients.some((i) => wantedStock.has(i.itemName)) ? 1 : 0,
      hasUseFirst:
        wantedUseFirst.size > 0 && t.ingredients.some((i) => wantedUseFirst.has(i.itemName)) ? 1 : 0,
    });
  }

  const numSlots = unitKindArr.length;
  const numNames = nameToId.size;
  const numFamilies = familyToId.size;
  const stapleByName = new Uint8Array(numNames);
  for (const t of pool) if (t.staple) stapleByName[getNameId(t.name)] = 1;
  const limitedByName = new Uint8Array(numNames);
  for (const t of pool) if (isLimitedDish(t, input.healthConditions)) limitedByName[getNameId(t.name)] = 1;
  const unitKindBySlot = new Uint8Array(unitKindArr);
  const priceMaxBySlot = new Int32Array(priceMaxArr);
  const stockBySlot = new Float64Array(stockArr);
  const wantHighProtein = input.focusMode === 'high_protein';
  const wantQuick = input.cookingStyle === 'quick' || input.focusMode === 'quick_student';
  const wantBatch = input.cookingStyle === 'batch';
  const wantStretch = input.focusMode === 'stretch_budget';

  const patternByKey = new Map<string, CompiledPattern>();
  const compiledCache = new Map<string, CompiledPattern[]>();
  const scratchQty = new Float64Array(numSlots);
  const touchedSlots = new Int32Array(numSlots);

  const compileTuple = (tuple: PreparedTemplate[]): CompiledPattern => {
    const key = tuple.map((p) => p.template.name).join('|');
    const cached = patternByKey.get(key);
    if (cached) return cached;

    let touchedCount = 0;
    let favHits = 0;
    let stockHitsCount = 0;
    let useFirstHitsCount = 0;
    let protScore = 0;
    let quickHits = 0;
    let batchHits = 0;

    for (let m = 0; m < tuple.length; m++) {
      const pt = tuple[m];
      favHits += pt.isFavoured;
      stockHitsCount += pt.hasStockOrUseFirst;
      useFirstHitsCount += pt.hasUseFirst;
      protScore += pt.protScore;
      quickHits += pt.isQuick;
      batchHits += pt.isBatch;

      const sIds = pt.slotIds;
      const qs = pt.qtys;
      for (let i = 0; i < sIds.length; i++) {
        const s = sIds[i];
        if (scratchQty[s] === 0) touchedSlots[touchedCount++] = s;
        scratchQty[s] += qs[i];
      }
    }

    const slotIds = new Int32Array(touchedCount);
    const qtys = new Float64Array(touchedCount);
    for (let i = 0; i < touchedCount; i++) {
      const s = touchedSlots[i];
      slotIds[i] = s;
      qtys[i] = scratchQty[s];
      scratchQty[s] = 0;
    }

    const basePref =
      favHits * 50 +
      (wantHighProtein ? protScore * 30 : 0) +
      (wantQuick ? quickHits * 60 : 0) +
      (wantBatch ? batchHits * 60 : 0);

    const compiled: CompiledPattern = {
      templates: tuple.map((p) => p.template),
      slotNameIds: tuple.map((p) => p.nameId),
      slotFamilyIds: tuple.map((p) => p.familyId),
      slotProteinIds: tuple.map((p) => p.proteinId),
      key,
      keyLen: key.length,
      slotIds,
      qtys,
      favHits,
      stockHits: stockHitsCount,
      useFirstHits: useFirstHitsCount,
      protScore,
      quickHits,
      batchHits,
      prefBonusWithStock: basePref + stockHitsCount * 40,
      prefBonusNoStock: basePref + useFirstHitsCount * 40,
    };
    patternByKey.set(key, compiled);
    return compiled;
  };

  const getPatterns = (periods: MealPeriod[], requireBalanced: boolean): CompiledPattern[] => {
    const cacheKey = `${periods.join(',')}:${requireBalanced ? '1' : '0'}`;
    const existing = compiledCache.get(cacheKey);
    if (existing) return existing;

    // Enumerate tuples in exact same order as enumeratePatterns.
    let combos: PreparedTemplate[][] = [[]];
    for (const period of periods) {
      const choices = templatesForPeriod(pool, period).map((t) => preparedByTemplate.get(t)!);
      const next: PreparedTemplate[][] = [];
      for (const prefix of combos) {
        for (const pt of choices) {
          if (!prefix.includes(pt)) next.push([...prefix, pt]);
        }
      }
      combos = next;
    }

    const out: CompiledPattern[] = [];
    for (let i = 0; i < combos.length; i++) {
      const tuple = combos[i];
      if (requireBalanced) {
        let mask = 0;
        for (let j = 0; j < tuple.length; j++) mask |= tuple[j].plateMask;
        if (mask !== 7) continue;
      }
      out.push(compileTuple(tuple));
    }
    compiledCache.set(cacheKey, out);
    return out;
  };

  return {
    numSlots,
    numNames,
    numFamilies,
    stapleByName,
    limitedByName,
    unitKindBySlot,
    priceMaxBySlot,
    stockBySlot,
    wantHighProtein,
    wantQuick,
    wantBatch,
    wantStretch,
    wanted: wantedMealPeriods(input.mealPeriods),
    getPatterns,
    patternByKey,
  };
}

function fastConstantMaxTotal(
  ctx: FastSearchContext,
  pattern: CompiledPattern,
  days: number,
  useStock: boolean,
  includeLogistics: boolean,
  cap: number
): number {
  const slots = pattern.slotIds;
  const qtys = pattern.qtys;
  const unitKind = ctx.unitKindBySlot;
  const priceMax = ctx.priceMaxBySlot;
  const stockBySlot = ctx.stockBySlot;
  let foodMax = 0;
  let hasItems = false;

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const line = slotLineMaxFast(qtys[i] * days, useStock ? stockBySlot[s] : 0, unitKind[s], priceMax[s]);
    if (line > 0) {
      hasItems = true;
      foodMax += line;
      if (foodMax > cap) return cap + 1;
    }
  }

  if (includeLogistics && hasItems) {
    foodMax += Math.max(500, Math.round((foodMax * 0.09) / 50) * 50);
  }
  return foodMax;
}

function fastMultiDayMaxTotal(
  ctx: FastSearchContext,
  patternsByDay: CompiledPattern[],
  useStock: boolean,
  includeLogistics: boolean
): number {
  const numSlots = ctx.numSlots;
  const totals = new Float64Array(numSlots);
  for (let d = 0; d < patternsByDay.length; d++) {
    const p = patternsByDay[d];
    const sIds = p.slotIds;
    const qs = p.qtys;
    for (let i = 0; i < sIds.length; i++) totals[sIds[i]] += qs[i];
  }
  let foodMax = 0;
  let hasItems = false;
  for (let s = 0; s < numSlots; s++) {
    const raw = totals[s];
    if (raw <= 0) continue;
    const line = slotLineMaxFast(
      raw,
      useStock ? ctx.stockBySlot[s] : 0,
      ctx.unitKindBySlot[s],
      ctx.priceMaxBySlot[s]
    );
    if (line > 0) {
      hasItems = true;
      foodMax += line;
    }
  }
  if (includeLogistics && hasItems) {
    foodMax += Math.max(500, Math.round((foodMax * 0.09) / 50) * 50);
  }
  return foodMax;
}

interface FastConstantMatch {
  periods: MealPeriod[];
  pattern: CompiledPattern;
  maxTotal: number;
  days: number;
  includeLogistics: boolean;
}

function bestConstantMatch(
  ctx: FastSearchContext,
  scope: ScopeSearch,
  useStock: boolean,
  cap: number
): FastConstantMatch | null {
  const periodOptions = periodSets(scope.mealsPerDay, ctx.wanted);
  let best: FastConstantMatch | null = null;
  let bestRank = Number.POSITIVE_INFINITY;

  for (const periods of periodOptions) {
    const patterns = ctx.getPatterns(periods, scope.requireBalanced);
    for (let i = 0; i < patterns.length; i++) {
      const pattern = patterns[i];
      const maxTotal = fastConstantMaxTotal(
        ctx,
        pattern,
        scope.days,
        useStock,
        scope.includeLogistics,
        cap
      );
      if (maxTotal > cap) continue;
      // Cheapest max total wins. Ties: more favoured meals, stock/use-first use,
      // cookingStyle/focusMode match, then name order.
      const prefBonus = useStock ? pattern.prefBonusWithStock : pattern.prefBonusNoStock;
      const rank = maxTotal * 1e9 + (1000 - prefBonus) * 1e3 + pattern.keyLen;
      if (rank < bestRank) {
        bestRank = rank;
        best = {
          periods,
          pattern,
          maxTotal,
          days: scope.days,
          includeLogistics: scope.includeLogistics,
        };
      }
    }
  }
  return best;
}

function fastWeekScore(
  ctx: FastSearchContext,
  uniqueCount: number,
  favSum: number,
  useFirstSum: number,
  protSum: number,
  quickSum: number,
  batchSum: number,
  maxTotal: number
): number {
  const varietyWeight = ctx.wantStretch ? 2000 : ctx.wantBatch ? 3500 : 10000;
  // Cost counts enough that each day takes the cheapest way to add a new dish, so the first days don't use up the room the others need.
  const costPenalty = ctx.wantStretch ? maxTotal * 5 : maxTotal / 3;
  return (
    uniqueCount * varietyWeight +
    favSum * (ctx.wantStretch ? 100 : 300) +
    useFirstSum * 500 +
    (ctx.wantHighProtein ? protSum * 200 : 0) +
    (ctx.wantQuick ? quickSum * 2500 : 0) +
    (ctx.wantBatch ? batchSum * 2500 : 0) -
    costPenalty
  );
}

const OVER_CAP_WEIGHT = 12;
const HARD_WEIGHT = 8;
/** Loosening order: recipe rotation, then per-dish caps, then lunch/dinner protein, then runs, then daily rules. */
const RELAX = { wr1: 1, caps: 2, protein: 3, runs: 4, daily: 5 } as const;
export interface RelaxedRule {
  rule: 'recipe-rotation' | 'dish-caps' | 'main-protein' | 'staple-protein-runs' | 'daily-repeats';
  count: number;
}
const PROTEINS = ['none', 'poultry', 'meat', 'fish', 'legume', 'egg', 'wara', 'dairy-nut'] as const;
const MAIN_PROTEIN_IDS = new Set(['poultry', 'meat', 'fish', 'legume', 'egg', 'wara'].map((x) => PROTEINS.indexOf(x as (typeof PROTEINS)[number])));

function varyBasket(
  ctx: FastSearchContext,
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  dayLabels: string[],
  servings: number,
  templateByName: Map<string, MealTemplate>,
  baseMatch: FastConstantMatch,
  requireBalanced: boolean,
  useStock: boolean,
  cap: number
): Basket {
  const periods = baseMatch.periods;
  const includeLogistics = baseMatch.includeLogistics;
  const candidates = ctx.getPatterns(periods, requireBalanced);
  const fallback = baseMatch.pattern;
  const costFull = (patterns: CompiledPattern[]) =>
    costBasket(
      input,
      allPrices,
      planId,
      dayLabels,
      periods,
      patterns.map((p) => p.templates),
      servings,
      templateByName,
      includeLogistics
    );

  if (candidates.length === 0 || baseMatch.maxTotal > cap) {
    return costFull(dayLabels.map(() => fallback));
  }

  // Cost the whole plan together so stock and market-unit rounding are applied once.
  const days = dayLabels.length;
  const chosen: CompiledPattern[] = Array.from({ length: days }, () => fallback);

  let currentMax = fastConstantMaxTotal(ctx, fallback, dayLabels.length, useStock, includeLogistics, cap);

  if (currentMax <= cap) {
    const numSlots = ctx.numSlots;
    const baseQty = new Float64Array(numSlots);
    const baseLineMax = new Int32Array(numSlots);
    const unitKind = ctx.unitKindBySlot;
    const priceMax = ctx.priceMaxBySlot;
    const stockBySlot = ctx.stockBySlot;

    // Staples cap at a third of the days; other dishes at seven in thirty. A new dish at a meal time scores;
    // the same dish in the surrounding week is penalised, decaying with distance.
    const numPeriods = periods.length;
    const periodCounts = new Int32Array(numPeriods * ctx.numNames);
    // The slot after the last dish counts meals with foods the person's health conditions limit: at most a third of all meals.
    const LIMITED = ctx.numNames;
    const limitedCap = Math.ceil(days * numPeriods / 3);
    const dishUse = new Int32Array(ctx.numNames + 1);
    const familyUse = new Int32Array(ctx.numFamilies);
    const dishCap = (n: number) => Math.ceil((dayLabels.length * (ctx.stapleByName[n] ? 10 : 7)) / 30);
    const familyCap = days;
    const overflow = (used: Int32Array, id: number, times: number, cap: number, slack: number) =>
      Math.max(0, used[id] + times - cap - slack) - Math.max(0, used[id] - cap - slack);
    const uniqueCounts = (ids: number[]) => {
      const counts: Array<[number, number]> = [];
      ids.forEach((id, k) => {
        if (ids.indexOf(id) !== k) return;
        counts.push([id, ids.filter((x) => x === id).length]);
      });
      return counts;
    };
    const overCap = (p: CompiledPattern, slack = 0) => {
      let over = 0;
      for (const [n, times] of uniqueCounts(p.slotNameIds)) over += overflow(dishUse, n, times, dishCap(n), slack);
      for (const [f, times] of uniqueCounts(p.slotFamilyIds)) over += overflow(familyUse, f, times, familyCap, slack);
      over += overflow(dishUse, LIMITED, p.slotNameIds.filter((n) => ctx.limitedByName[n]).length, limitedCap, slack);
      over += uniqueCounts(p.slotFamilyIds).reduce((s, [, n]) => s + Math.max(0, n - 1), 0);
      return over;
    };
    // Quadri's hard rules, counted as violations. Main meals are lunch and dinner, in time order across days.
    const mains = periods.map((x, k) => (/lunch|dinner/i.test(x) ? k : -1)).filter((k) => k >= 0);
    const hardRules = (p: CompiledPattern, d: number, plan: Array<CompiledPattern | undefined>) => {
      const t = { daily: 0, runs: 0, wr1: 0, protein: 0 };
      const n = p.slotNameIds;
      const st = p.slotFamilyIds;
      const pr = p.slotProteinIds;
      // DR1 no dish twice in a day; DR4 (same staple+protein pair) follows from one staple per day.
      for (let a = 0; a < n.length; a++) {
        for (let b = a + 1; b < n.length; b++) {
          // DR2 widened: one staple per day (also keeps beans to one meal a day, as #55 did).
          if (n[a] === n[b] || st[a] === st[b]) t.daily++;
        }
      }
      // DR3 lunch and dinner differ in protein.
      if (mains.length === 2) {
        const [l, dn] = mains;
        if (pr[l] && pr[l] === pr[dn]) t.daily++;
      }
      // WR1 a dish at most once in 7 days.
      for (let gap = 1; gap < 7; gap++) {
        for (const o of [plan[d - gap], plan[d + gap]]) if (o) t.wr1 += n.filter((x) => o.slotNameIds.includes(x)).length;
      }
      // And no staple three days running at the same meal time.
      for (let k = 0; k < n.length; k++) {
        const same = (o: number) => plan[d + o]?.slotFamilyIds[k] === st[k];
        if ((same(-2) && same(-1)) || (same(-1) && same(1)) || (same(1) && same(2))) t.runs++;
      }
      // WR2/WR3 no staple or protein in more than 2 consecutive main meals.
      const seq: Array<[number, number]> = [];
      for (let i = d - 2; i <= d + 2; i++) {
        const q = i === d ? p : plan[i];
        for (const k of mains) seq.push(q ? [q.slotFamilyIds[k], q.slotProteinIds[k]] : [-1, -1]);
      }
      for (let i = 2; i < seq.length; i++) {
        const touches = Math.floor(i / mains.length) === 2 || Math.floor((i - 2) / mains.length) === 2 || Math.floor((i - 1) / mains.length) === 2;
        if (!touches) continue;
        for (const j of [0, 1]) {
          const x = seq[i][j];
          if (x > (j === 1 ? 0 : -1) && seq[i - 1][j] === x && seq[i - 2][j] === x) t.runs++;
        }
      }
      // DR7 lunch and dinner each have a protein source.
      for (const k of mains) if (!MAIN_PROTEIN_IDS.has(pr[k])) t.protein++;
      return t;
    };
    // Rules loosen in reverse of Quadri's priority order, only as far as the budget needs.
    let level = 0;
    const capsRelaxed = () => level >= RELAX.caps;
    const ruleCost = (p: CompiledPattern, d: number, plan: Array<CompiledPattern | undefined>, strict: number, soft: number) => {
      const t = hardRules(p, d, plan);
      const w = (on: boolean) => (on ? soft : strict);
      return w(level >= RELAX.wr1) * t.wr1 + w(level >= RELAX.protein) * t.protein + w(level >= RELAX.runs) * t.runs + w(level >= RELAX.daily) * t.daily;
    };
    const variety = (p: CompiledPattern, d: number) => {
      let v = -(capsRelaxed() ? OVER_CAP_WEIGHT : 1000) * overCap(p) - ruleCost(p, d, chosen, 1000, HARD_WEIGHT);
      for (let k = 0; k < numPeriods; k++) {
        const n = p.slotNameIds[k];
        const f = p.slotFamilyIds[k];
        if (periodCounts[k * ctx.numNames + n] === 0) v += 1;
        for (let gap = 1; gap <= 7; gap++) {
          const weight = (8 - gap) / 10;
          for (const other of [chosen[d - gap], chosen[d + gap]]) {
            if (!other) continue;
            if (other.slotNameIds[k] === n || other.slotFamilyIds[k] === f) v -= weight;
          }
        }
      }
      return v;
    };

    const unitCost = (p: CompiledPattern) => {
      let c = 0;
      for (let i = 0; i < p.slotIds.length; i++) c += p.qtys[i] * priceMax[p.slotIds[i]];
      return c;
    };
    const cheapestFirst = candidates.map((p) => ({ p, c: unitCost(p) })).sort((a, b) => a.c - b.c);
    const stages: Array<[number, number]> = [[0, 0], [RELAX.wr1, 0]];
    for (let slack = 1; slack <= days; slack++) stages.push([RELAX.caps, slack]);
    stages.push([RELAX.protein, days], [RELAX.runs, days], [RELAX.daily, days]);
    let fitted = false;
    for (const [stageLevel, slack] of stages) {
      level = stageLevel;
      const filled: CompiledPattern[] = [];
      dishUse.fill(0);
      familyUse.fill(0);
      for (let d = 0; d < days; d++) {
        let pick = fallback;
        let pickCost = Infinity;
        for (const { p, c } of cheapestFirst) {
          if (c >= pickCost) break;
          let nearby = 0;
          for (let k = 0; k < numPeriods; k++) {
            for (let gap = 1; gap <= 7; gap++) {
              const prev = filled[d - gap];
              if (!prev) continue;
              if (prev.slotNameIds[k] === p.slotNameIds[k] || prev.slotFamilyIds[k] === p.slotFamilyIds[k]) {
                nearby += (8 - gap) / 10;
              }
            }
          }
          const total = c + 200 * nearby + 1e6 * overCap(p, slack) + ruleCost(p, d, filled, 1e9, 50);
          if (total < pickCost) {
            pick = p;
            pickCost = total;
          }
        }
        filled.push(pick);
        pick.slotNameIds.forEach((n) => { dishUse[n] += 1; dishUse[LIMITED] += ctx.limitedByName[n]; });
        pick.slotFamilyIds.forEach((f) => (familyUse[f] += 1));
      }
      const filledMax = fastMultiDayMaxTotal(ctx, filled, useStock, includeLogistics);
      if (filledMax <= cap) {
        filled.forEach((p, i) => (chosen[i] = p));
        currentMax = filledMax;
        fitted = true;
        break;
      }
    }
    if (!fitted) level = RELAX.daily;

    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      const goBack = !input.preferCuisines?.length && pass % 2 === 1;
      const dayOrder = goBack
        ? Array.from({ length: days }, (_, i) => days - 1 - i)
        : Array.from({ length: days }, (_, i) => i);
      for (const d of dayOrder) {
        baseQty.fill(0);
        dishUse.fill(0);
        familyUse.fill(0);
        periodCounts.fill(0);
        let baseVariety = 0;
        let baseFav = 0;
        let baseUseFirst = 0;
        let baseProt = 0;
        let baseQuick = 0;
        let baseBatch = 0;

        for (let i = 0; i < days; i++) {
          if (i === d) continue;
          const p = chosen[i];
          baseFav += p.favHits;
          baseUseFirst += p.useFirstHits;
          baseProt += p.protScore;
          baseQuick += p.quickHits;
          baseBatch += p.batchHits;
          for (let k = 0; k < numPeriods; k++) {
            const at = k * ctx.numNames + p.slotNameIds[k];
            if (periodCounts[at] === 0) baseVariety += 1;
            periodCounts[at] += 1;
            dishUse[p.slotNameIds[k]] += 1;
            dishUse[LIMITED] += ctx.limitedByName[p.slotNameIds[k]];
            familyUse[p.slotFamilyIds[k]] += 1;
          }
          const sIds = p.slotIds;
          const qs = p.qtys;
          for (let k = 0; k < sIds.length; k++) baseQty[sIds[k]] += qs[k];
        }

        let baseFoodMax = 0;
        let baseItemCount = 0;
        for (let s = 0; s < numSlots; s++) {
          const line = slotLineMaxFast(
            baseQty[s],
            useStock ? stockBySlot[s] : 0,
            unitKind[s],
            priceMax[s]
          );
          baseLineMax[s] = line;
          if (line > 0) {
            baseFoodMax += line;
            baseItemCount += 1;
          }
        }

        const cur = chosen[d];
        let bestPattern = cur;
        let bestScore = fastWeekScore(
          ctx,
          baseVariety + variety(cur, d),
          baseFav + cur.favHits,
          baseUseFirst + cur.useFirstHits,
          baseProt + cur.protScore,
          baseQuick + cur.quickHits,
          baseBatch + cur.batchHits,
          currentMax
        );
        let bestMax = currentMax;

        for (let c = 0; c < candidates.length; c++) {
          const cand = candidates[c];
          if (cand.key === cur.key) continue;

          let foodMax = baseFoodMax;
          let itemCount = baseItemCount;
          const sIds = cand.slotIds;
          const qs = cand.qtys;
          for (let i = 0; i < sIds.length; i++) {
            const s = sIds[i];
            const oldLine = baseLineMax[s];
            const newLine = slotLineMaxFast(
              baseQty[s] + qs[i],
              useStock ? stockBySlot[s] : 0,
              unitKind[s],
              priceMax[s]
            );
            if (oldLine !== newLine) {
              foodMax += newLine - oldLine;
              if (oldLine === 0 && newLine > 0) itemCount += 1;
              else if (oldLine > 0 && newLine === 0) itemCount -= 1;
            }
          }

          const trialMax =
            includeLogistics && itemCount > 0
              ? foodMax + Math.max(500, Math.round((foodMax * 0.09) / 50) * 50)
              : foodMax;
          if (trialMax > cap) continue;

          const score = fastWeekScore(
            ctx,
            baseVariety + variety(cand, d),
            baseFav + cand.favHits,
            baseUseFirst + cand.useFirstHits,
            baseProt + cand.protScore,
            baseQuick + cand.quickHits,
            baseBatch + cand.batchHits,
            trialMax
          );
          if (score > bestScore) {
            bestScore = score;
            bestPattern = cand;
            bestMax = trialMax;
          }
        }

        if (bestPattern.key !== cur.key) {
          chosen[d] = bestPattern;
          currentMax = bestMax;
          changed = true;
        }
      }
      if (!changed) break;
    }

    if (fastMultiDayMaxTotal(ctx, chosen, useStock, includeLogistics) <= cap) {
      const basket = costFull(chosen);
      if (basket.maxTotal <= cap) {
        // Report what was loosened, counted on the final plan.
        const counts = { wr1: 0, caps: 0, protein: 0, runs: 0, daily: 0 };
        chosen.forEach((p, d) => {
          const t = hardRules(p, d, chosen.slice(0, d));
          counts.wr1 += t.wr1;
          counts.protein += t.protein;
          counts.runs += t.runs;
          counts.daily += t.daily;
        });
        const uses = new Map<number, number>();
        chosen.forEach((p) => p.slotNameIds.forEach((n) => uses.set(n, (uses.get(n) || 0) + 1)));
        for (const [n, u] of uses) if (u > dishCap(n)) counts.caps += 1;
        const relaxed: RelaxedRule[] = [];
        if (level >= RELAX.wr1 && counts.wr1) relaxed.push({ rule: 'recipe-rotation', count: counts.wr1 });
        if (level >= RELAX.caps && counts.caps) relaxed.push({ rule: 'dish-caps', count: counts.caps });
        if (level >= RELAX.protein && counts.protein) relaxed.push({ rule: 'main-protein', count: counts.protein });
        if (level >= RELAX.runs && counts.runs) relaxed.push({ rule: 'staple-protein-runs', count: counts.runs });
        if (level >= RELAX.daily && counts.daily) relaxed.push({ rule: 'daily-repeats', count: counts.daily });
        return { ...basket, relaxed };
      }
    }
  }

  // Safety net: even the fully loosened plan did not fit, so repeat the cheapest day.
  return costFull(dayLabels.map(() => fallback));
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
    const costOf = (pats: MealTemplate[][]) =>
      costBasket(input, allPrices, planId, dayLabels, basket.periods, pats, servings, templateByName, includeLogistics);
    const placeOnDay0 = (pats: MealTemplate[][]): MealTemplate[][] | null => {
      const first = pats[0].slice();
      for (let slot = 0; slot < first.length; slot++) {
        const period = basket.periods[slot];
        const alts = templatesForPeriod(pool, period).filter(
          (t) =>
            !first.some((other, i) => i !== slot && other === t) &&
            t.ingredients.some((i) => i.itemName === item)
        );
        for (const alt of alts) {
          const next = first.slice();
          next[slot] = alt;
          const trialPats = [next, ...pats.slice(1)];
          if (costOf(trialPats).maxTotal <= cap) return trialPats;
        }
      }
      return null;
    };
    let placedPats = placeOnDay0(patterns);
    if (!placedPats) {
      for (let i = 1; i < patterns.length && !placedPats; i++) {
        for (let j = 1; j < patterns.length; j++) {
          if (j === i) continue;
          const funded = patterns.map((p, d) => (d === i ? patterns[j] : p));
          placedPats = placeOnDay0(funded);
          if (placedPats) break;
        }
      }
    }
    if (placedPats) placedPats.forEach((p, d) => (patterns[d] = p));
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
    const found = (meal.recipeId && templateByName.get(meal.recipeId)) || templateByName.get(meal.name);
    if (!found) continue;
    const t = withPortions(found, meal.tags);
    const scale = meal.servings / Math.max(1, t.baseServings);
    for (const ing of t.ingredients) needed.set(ing.itemName, (needed.get(ing.itemName) || 0) + ing.baseQty * scale);
  }
  const covered = [...needed]
    .filter(([name, qty]) => (stockOnHand[name] || 0) >= qty - 0.05)
    .map(([name]) => name);
  if (covered.length === 0) return;
  const effectivePantry = [...pantryItems, ...covered];
  for (const meal of meals) {
    const t = (meal.recipeId && templateByName.get(meal.recipeId)) || templateByName.get(meal.name);
    if (t) {
      Object.assign(meal, {
        ...mealFieldsFromTemplate(t, meal.servings, effectivePantry, marketId, allPrices, meal.tags),
        name: meal.name,
      });
    }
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
  wanted?: MealPeriod[];
}): string {
  const wanted = opts.wanted ?? ALL_PERIODS;
  const parts: string[] = [];
  parts.push(
    `This list stays within your ${formatNaira(opts.budget)} budget at the top of the sample price range.`
  );
  if (opts.minimumBudgetNeeded > 0) {
    parts.push(
      `The requested ${opts.requestedDays}-day plan (${describeMealPeriods(wanted)} each day) would need at least ${formatNaira(opts.minimumBudgetNeeded)} at sample prices (upper end of the range).`
    );
  }
  if (!opts.hasMeals) {
    parts.push('No complete meal could be priced within the budget from the sample prices.');
  } else if (opts.actualDays !== opts.requestedDays || opts.actualMealsPerDay !== wanted.length) {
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
  const baskets = pool.map((t) => {
    const period = t.periods[0] || 'Lunch';
    return {
      t,
      basket: costBasket(input, allPrices, planId, ['Day 1'], [period], [[t]], servings, templateByName, false),
    };
  });
  baskets.sort((a, b) => a.basket.maxTotal - b.basket.maxTotal || a.t.name.localeCompare(b.t.name));
  for (const { basket } of baskets) {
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
 * Longest in-budget constant basket match for one meals/balance/logistics band.
 * Tries the full requested length first (the common case), then binary-searches
 * shorter lengths. Equivalent to scanning requestedDays…1 and taking the first hit.
 */
function firstFittingMatch(
  ctx: FastSearchContext,
  band: Omit<ScopeSearch, 'days'>,
  requestedDays: number,
  useStock: boolean,
  cap: number
): FastConstantMatch | null {
  const tryDays = (days: number): FastConstantMatch | null =>
    bestConstantMatch(ctx, { ...band, days }, useStock, cap);

  const full = tryDays(requestedDays);
  if (full) return full;
  if (requestedDays <= 1) return null;

  let lo = 1;
  let hi = requestedDays - 1;
  let best: FastConstantMatch | null = null;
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
  compatibleMeals: MealTemplate[],
  /**
   * What the food engine's cheapest varied plan for the whole period costs, when it is known.
   * Quoted as the amount the full plan needs, so every message and option names one figure.
   */
  knownFloor?: number
): Omit<GeneratedPlanResult, 'plan' | 'healthNote'> & { durationDays: number; selectedDays: string[] } {
  const servings = householdServings(input.householdAdults, input.householdChildren, input.householdChildAges);
  const templateByName = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
  compatibleMeals = shortlistMeals(compatibleMeals, input, allPrices);
  const wantLogistics = Boolean(input.includeLogisticsBuffer);
  const hasStock = Object.values(input.stockOnHand || {}).some((q) => (q || 0) > 0);
  const ctx = buildFastSearchContext(compatibleMeals, input, allPrices, servings);
  const full = ctx.wanted.length;

  const minWithLogistics = bestConstantMatch(
    ctx,
    { days: requestedDays, mealsPerDay: full, requireBalanced: true, includeLogistics: wantLogistics },
    hasStock,
    Number.POSITIVE_INFINITY
  );
  const minBalanced =
    minWithLogistics ||
    bestConstantMatch(
      ctx,
      { days: requestedDays, mealsPerDay: full, requireBalanced: true, includeLogistics: false },
      hasStock,
      Number.POSITIVE_INFINITY
    );
  const minAny =
    minBalanced ||
    bestConstantMatch(
      ctx,
      { days: requestedDays, mealsPerDay: full, requireBalanced: false, includeLogistics: wantLogistics },
      hasStock,
      Number.POSITIVE_INFINITY
    ) ||
    bestConstantMatch(
      ctx,
      { days: requestedDays, mealsPerDay: full, requireBalanced: false, includeLogistics: false },
      hasStock,
      Number.POSITIVE_INFINITY
    );

  const minimumBudgetNeeded =
    knownFloor !== undefined && Number.isFinite(knownFloor) && knownFloor > 0
      ? Math.round(knownFloor)
      : minAny
        ? minAny.maxTotal
        : 0;

  const bands: Omit<ScopeSearch, 'days'>[] = [];
  const pushBands = (includeLogistics: boolean) => {
    bands.push({ mealsPerDay: full, requireBalanced: true, includeLogistics });
    bands.push({ mealsPerDay: full, requireBalanced: false, includeLogistics });
    for (let m = full - 1; m >= 1; m -= 1) {
      bands.push({ mealsPerDay: m, requireBalanced: true, includeLogistics });
      bands.push({ mealsPerDay: m, requireBalanced: false, includeLogistics });
    }
  };
  if (wantLogistics) pushBands(true);
  pushBands(false);

  const noStockInput: PlannerInput = hasStock ? { ...input, stockOnHand: {} } : input;
  let chosenMatch: FastConstantMatch | null = null;
  let chosenUseStock = hasStock;
  let varyInput: PlannerInput = input;
  const cap = input.totalBudget;

  for (const band of bands) {
    const hitWithStock = firstFittingMatch(ctx, band, requestedDays, hasStock, cap);
    if (!hitWithStock) continue;

    if (hasStock) {
      // If the same scope and day count already fit without stock, keep the
      // timetable stable so kitchen stock directly lowers the grocery bill
      // rather than spending the savings on pricier dishes.
      const hitWithoutStock = firstFittingMatch(ctx, band, requestedDays, false, cap);
      if (hitWithoutStock && hitWithoutStock.days >= hitWithStock.days) {
        chosenMatch = hitWithoutStock;
        chosenUseStock = false;
        varyInput = noStockInput;
        break;
      }
    }

    chosenMatch = hitWithStock;
    chosenUseStock = hasStock;
    varyInput = input;
    break;
  }

  let chosen: Basket;
  let relaxed: RelaxedRule[] = [];
  if (!chosenMatch) {
    chosen = cheapestAllowedPartialList(input, allPrices, planId, compatibleMeals, templateByName, servings);
  } else {
    const requireBalanced = missingGroupsOf(chosenMatch.pattern.templates).length === 0;
    // When the chosen scope fits, spend leftover on a more varied Nigerian week if it still stays in budget.
    chosen = varyBasket(
      ctx,
      varyInput,
      allPrices,
      planId,
      requestedDayLabels.slice(0, chosenMatch.days),
      servings,
      templateByName,
      chosenMatch,
      requireBalanced,
      chosenUseStock,
      cap
    );
    relaxed = chosen.relaxed ?? [];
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
    chosen.mealsPerDay === full &&
    dayMissing.length === 0 &&
    chosen.meals.length === requestedDays * full &&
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
        wanted: ctx.wanted,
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
    cuisineNote: null,
    relaxedRules: chosen.meals.length ? relaxed : [],
    varietyNote: chosen.meals.length ? relaxedRulesNote(input.totalBudget, relaxed) : null,
    durationDays: chosen.days > 0 ? chosen.days : requestedDays,
    selectedDays: selectedDays.length > 0 ? selectedDays : requestedDayLabels,
  };
}

/** One plain sentence naming the repetition rules loosened to stay within budget; null when every rule held. */
export function relaxedRulesNote(budget: number, relaxed: RelaxedRule[]): string | null {
  if (!relaxed.length) return null;
  const has = (r: RelaxedRule['rule']) => relaxed.find((x) => x.rule === r);
  const parts: string[] = [];
  if (has('recipe-rotation') || has('dish-caps')) parts.push('some dishes repeat more than usual');
  const protein = has('main-protein');
  if (protein) parts.push(`${protein.count} ${protein.count === 1 ? 'lunch or dinner has' : 'lunches/dinners have'} no meat, fish, egg or beans`);
  if (has('staple-protein-runs')) parts.push('the same staple or protein sometimes comes three meals in a row');
  if (has('daily-repeats')) parts.push('some days repeat a staple or protein');
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `To stay within ₦${Math.round(budget).toLocaleString('en-NG')}, ${list}. A higher budget gives more variety.`;
}
