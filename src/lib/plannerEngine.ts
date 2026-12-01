import {
  FOOD_CATALOG,
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
  SAMPLE_MEAL_TEMPLATES,
} from '../data/nigerianCatalog';
import type {
  BudgetRescueOption,
  CookingStyle,
  DietType,
  GroceryItem,
  MarketPrice,
  MealPeriod,
  MealTemplate,
  Plan,
  PlannedMeal,
} from '../types/chowkart';
import { convertQty, defaultUnitFor } from './kitchenStock';
import { mealPlate, type PlateGroup } from './nutrition';

export interface PlannerInput {
  userId: string;
  title?: string;
  totalBudget: number;
  durationDays: number;
  selectedDays: string[];
  householdAdults: number;
  householdChildren: number;
  locationArea: string;
  marketId: string;
  marketName: string;
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  pantryItems: string[];
  focusMode?: 'balanced' | 'stretch_budget' | 'high_protein' | 'quick_student';
  cookingStyle?: CookingStyle;
  includeLogisticsBuffer?: boolean;
  /** Food already in the kitchen, per item, in each food's default unit. Only the rest is bought. */
  stockOnHand?: Record<string, number>;
  /** Foods expiring soon: meals that use them are picked first. */
  useFirst?: string[];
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

const PLURAL: Record<string, string> = {
  derica: 'dericas', mudu: 'mudus', 'paint rubber': 'paint rubbers', heap: 'heaps', bunch: 'bunches',
  tuber: 'tubers', pack: 'packs', sachet: 'sachets', bottle: 'bottles', cups: 'cups', pieces: 'pieces', kg: 'kg',
  congo: 'congos', reserve: 'reserve',
};
const SINGULAR: Record<string, string> = { pieces: 'piece', cups: 'cup' };

/** "2¾ heaps", "1 piece", "½ derica". */
export function formatQtyUnit(qty: number, unit: string): string {
  const many = qty > 1 + 1e-9;
  const u = many ? PLURAL[unit] || unit : SINGULAR[unit] || unit;
  return `${formatQty(qty)} ${u}`;
}

/** How much −/+ changes an amount: whole pieces, half dericas, quarter heaps. */
export function qtyStep(unit: string): number {
  if (unit === 'pieces' || unit === 'tuber' || unit === 'sachet' || unit === 'pack') return 1;
  if (unit === 'derica' || unit === 'mudu') return 0.5;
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
  const pantryLower = new Set(pantryItems.map((p) => p.toLowerCase()));
  const scale = servings / Math.max(1, template.baseServings);
  const pantryIngredients: string[] = [];
  const neededIngredients: string[] = [];
  let estimatedCostMin = 0;
  let estimatedCostMax = 0;
  for (const ing of template.ingredients) {
    if (pantryLower.has(ing.itemName.toLowerCase())) {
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
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
) {
  return {
    name: template.name,
    servings,
    ingredients: template.ingredients.map((i) => i.itemName),
    ...priceMealTemplate(template, servings, pantryItems, marketId, allPrices),
    cookingSteps: template.cookingSteps,
    tags: mealTagsFor(template),
  };
}

/** Servings per meal for a household (children count as 0.65 of an adult). */
export function householdServings(adults: number, children: number): number {
  return Math.max(1, Math.round(getHouseholdMultiplier(adults, children)));
}

export function getHouseholdMultiplier(adults: number, children: number): number {
  const effectivePeople = Math.max(1, adults) + Math.max(0, children) * 0.65;
  return effectivePeople;
}

export function isMealCompatible(
  meal: MealTemplate,
  dietType: DietType,
  allergies: string[],
  dislikes: string[]
): boolean {
  if (dietType !== 'none' && !meal.dietTags.includes(dietType)) {
    return false;
  }

  const lowerAllergies = allergies.map((a) => a.toLowerCase());
  const lowerDislikes = dislikes.map((d) => d.toLowerCase());

  for (const tag of meal.allergenTags) {
    if (lowerAllergies.some((a) => tag.toLowerCase().includes(a) || a.includes(tag.toLowerCase()))) {
      return false;
    }
  }

  for (const ing of meal.ingredients) {
    const food = FOOD_CATALOG.find((f) => f.name === ing.itemName);
    if (food) {
      if (dietType !== 'none' && food.dietaryExclusion.includes(dietType)) return false;
      for (const aTag of food.allergenTags) {
        if (lowerAllergies.some((a) => a.includes(aTag) || aTag.includes(a))) return false;
      }
      if (
        lowerAllergies.some(
          (a) =>
            food.name.toLowerCase().includes(a) ||
            food.localAliases.some((alias) => alias.toLowerCase().includes(a))
        )
      ) {
        return false;
      }
      if (
        lowerDislikes.some(
          (d) =>
            food.name.toLowerCase().includes(d) ||
            food.localAliases.some((alias) => alias.toLowerCase().includes(d))
        )
      ) {
        return false;
      }
    }
  }

  for (const dTag of meal.dislikeTags) {
    if (lowerDislikes.some((d) => dTag.toLowerCase().includes(d) || d.includes(dTag.toLowerCase()))) {
      return false;
    }
  }

  return true;
}

export function lookupItemPrice(
  itemName: string,
  marketId: string,
  unit: string,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): {
  unitPriceMin: number;
  unitPriceMax: number;
  priceSource: MarketPrice['verificationStatus'];
  priceUpdatedAt: string;
} {
  const catalogItem = FOOD_CATALOG.find((f) => f.name === itemName);
  const priceRecord =
    allPrices.find((p) => p.marketId === marketId && p.foodItemName === itemName) ||
    allPrices.find((p) => p.foodItemName === itemName);

  if (!priceRecord) {
    return {
      unitPriceMin: 500,
      unitPriceMax: 800,
      priceSource: 'Sample Price',
      priceUpdatedAt: '2026-11-24',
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
 * Round a needed amount up to what a market will actually sell:
 * whole pieces, tubers, sachets and packs; half dericas/mudus of grain; and
 * quarter heaps, bunches, cups, bottles, kg or paint rubbers (sellers portion
 * these, e.g. "₦200 of ugu" or a small nylon of oil).
 */
export function roundPracticalQty(raw: number, unit: string): number {
  if (unit === 'pieces' || unit === 'tuber' || unit === 'sachet' || unit === 'pack') {
    return Math.max(1, Math.ceil(raw - 1e-9));
  }
  if (unit === 'derica' || unit === 'mudu') {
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
  const pantryLower = new Set(pantryItems.map((p) => p.toLowerCase()));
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
    const template = mealTemplatesMap.get(meal.name);
    if (!template) continue;
    const scale = meal.servings / Math.max(1, template.baseServings);
    for (const ing of template.ingredients) {
      if (pantryLower.has(ing.itemName.toLowerCase())) continue;
      const existing = aggregated.get(ing.itemName);
      if (existing) {
        existing.rawQty += ing.baseQty * scale;
        if (!existing.linkedMealIds.includes(meal.id)) {
          existing.linkedMealIds.push(meal.id);
        }
      } else {
        aggregated.set(ing.itemName, {
          name: ing.itemName,
          rawQty: ing.baseQty * scale,
          unit: ing.unit,
          linkedMealIds: [meal.id],
        });
      }
    }
  }

  const existingByName = new Map(existingItems.map((i) => [i.name, i]));
  const items: GroceryItem[] = [];
  let idx = 0;

  // Subtract what is already in the kitchen; only buy the rest.
  for (const [name, entry] of aggregated) {
    const have = stockOnHand[name];
    if (!have) continue;
    const haveInUnit = convertQty(name, have, defaultUnitFor(name), entry.unit);
    if (haveInUnit === null) continue;
    entry.rawQty -= haveInUnit;
    if (entry.rawQty <= 0.05) aggregated.delete(name);
  }

  for (const [, entry] of aggregated) {
    const catalog = FOOD_CATALOG.find((f) => f.name === entry.name);
    const prev = existingByName.get(entry.name);
    const unit = prev?.unit || catalog?.defaultUnit || entry.unit;
    const qty = roundPracticalQty(entry.rawQty, unit);
    const pricing = lookupItemPrice(entry.name, marketId, unit, allPrices);

    items.push({
      id: prev?.id || `gi_${planId}_${idx++}`,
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

  return sortGroceryItems(items);
}

export function generatePlan(
  input: PlannerInput,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  planIdOverride?: string
): GeneratedPlanResult {
  const planId = planIdOverride || `plan_${Date.now()}`;
  const servings = householdServings(input.householdAdults, input.householdChildren);
  const daysCount = Math.max(1, Math.min(14, input.durationDays));
  const dayLabels =
    input.selectedDays.length >= daysCount
      ? input.selectedDays.slice(0, daysCount)
      : Array.from({ length: daysCount }, (_, i) => input.selectedDays[i] || `Day ${i + 1}`);

  const compatibleMeals = SAMPLE_MEAL_TEMPLATES.filter((m) =>
    isMealCompatible(m, input.dietType, input.allergies, input.dislikes)
  );

  // Never fall back to meals outside the user's allergy, diet or dislike filters.
  const noCompatibleMeals = compatibleMeals.length === 0;
  const fallbackPool = compatibleMeals;
  const preferBudget =
    input.focusMode === 'stretch_budget' ||
    input.totalBudget / Math.max(1, daysCount * servings) < 1600;

  // Foods about to expire: each one goes into the earliest meal slot that can use it.
  const pendingUseFirst = new Set(input.useFirst || []);
  const useFirstMealIds = new Set<string>();
  const timesUsed = new Map<string, number>();
  const stockOnHand = input.stockOnHand || {};
  const sortPool = (pool: MealTemplate[]) => {
    return [...pool].sort((a, b) => {
      if (input.cookingStyle === 'quick') {
        const qa = (a.prepMinutes ?? 30) <= 25 ? 0 : 1;
        const qb = (b.prepMinutes ?? 30) <= 25 ? 0 : 1;
        if (qa !== qb) return qa - qb;
      } else if (input.cookingStyle === 'batch') {
        const ba = a.batchFriendly ? 0 : 1;
        const bb = b.batchFriendly ? 0 : 1;
        if (ba !== bb) return ba - bb;
      }
      if (preferBudget) {
        const tierScore = { budget: 0, moderate: 1, rich: 2 };
        return tierScore[a.budgetTier] - tierScore[b.budgetTier];
      }
      return 0;
    });
  };

  const periods: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
  const meals: PlannedMeal[] = [];
  const templateByName = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));

  dayLabels.forEach((dayLabel, dayIndex) => {
    periods.forEach((period, pIdx) => {
      const candidates = sortPool(fallbackPool.filter((m) => fitsSlot(m, period)));
      const pool = candidates.length > 0 ? candidates : sortPool(fallbackPool.filter((m) => period === 'Lunch' || !isSwallowMeal(m)));
      if (pool.length === 0) return;
      // Encourage ingredient reuse by cycling a tight rotation for budget or batch mode
      const rotationSpan =
        input.cookingStyle === 'batch' ? Math.min(pool.length, 3) : preferBudget ? Math.min(pool.length, 4) : pool.length;
      // Variety: pick the least-used meal among the preferred ones, never the same
      // dish twice in one day (except batch cooking, where one pot covers lunch and dinner).
      const usedToday = new Set(meals.filter((m) => m.dayIndex === dayIndex).map((m) => m.name));
      const allowRepeatToday = input.cookingStyle === 'batch';
      const preferred = pool.slice(0, Math.max(1, rotationSpan));
      const offset = (dayIndex + pIdx) % preferred.length;
      const rotated = [...preferred.slice(offset), ...preferred.slice(0, offset)];
      const pickFrom = (list: MealTemplate[]) =>
        list
          .filter((m) => allowRepeatToday || !usedToday.has(m.name))
          .reduce<MealTemplate | null>(
            (best, m) => (!best || (timesUsed.get(m.name) || 0) < (timesUsed.get(best.name) || 0) ? m : best),
            null
          );
      let chosen = pickFrom(rotated) || pickFrom(pool) || rotated[0];
      if (pendingUseFirst.size > 0) {
        const useUp = pool.find((m) => m.ingredients.some((i) => pendingUseFirst.has(i.itemName)));
        if (useUp) {
          chosen = useUp;
          useFirstMealIds.add(`meal_${planId}_${dayIndex}_${period.toLowerCase()}`);
          for (const i of useUp.ingredients) pendingUseFirst.delete(i.itemName);
        }
      }

      timesUsed.set(chosen.name, (timesUsed.get(chosen.name) || 0) + 1);
      meals.push({
        id: `meal_${planId}_${dayIndex}_${period.toLowerCase()}`,
        planId,
        userId: input.userId,
        dayIndex,
        dayLabel,
        period,
        ...mealFieldsFromTemplate(chosen, servings, input.pantryItems, input.marketId, allPrices),
      });
    });
  });

  let groceryItems = buildGroceryFromMeals(
    planId,
    input.userId,
    meals,
    templateByName,
    input.pantryItems,
    input.marketId,
    allPrices,
    [],
    stockOnHand
  );

  // If over budget, attempt automatic protein/meal optimization first (without violating allergies)
  let totals = recalculateGroceryTotals(groceryItems, input.totalBudget);
  if (totals.estimatedMaxTotal > input.totalBudget && input.focusMode !== 'high_protein') {
    const cheapPool = fallbackPool.filter((m) => m.budgetTier === 'budget');
    if (cheapPool.length >= 2) {
      meals.forEach((meal, idx) => {
        if (useFirstMealIds.has(meal.id)) return; // keep meals that use up food about to expire
        if (meal.name && cheapPool.some((m) => m.name === meal.name)) return; // already a budget meal
        const periodPool = cheapPool.filter((m) => fitsSlot(m, meal.period));
        const list = periodPool.length > 0 ? periodPool : cheapPool.filter((m) => meal.period === 'Lunch' || !isSwallowMeal(m));
        // Least-used budget meal not already eaten that day (batch cooking may repeat).
        const sameDay = new Set(meals.filter((m) => m.dayIndex === meal.dayIndex && m.id !== meal.id).map((m) => m.name));
        const counts = new Map<string, number>();
        for (const m of meals) counts.set(m.name, (counts.get(m.name) || 0) + 1);
        const start = idx % list.length;
        const ordered = [...list.slice(start), ...list.slice(0, start)].filter(
          (m) => input.cookingStyle === 'batch' || !sameDay.has(m.name)
        );
        const chosen = ordered.reduce<MealTemplate | null>(
          (best, m) => (!best || (counts.get(m.name) || 0) < (counts.get(best.name) || 0) ? m : best),
          null
        );
        if (chosen && chosen.name !== meal.name) {
          Object.assign(
            meal,
            mealFieldsFromTemplate(chosen, meal.servings, input.pantryItems, input.marketId, allPrices)
          );
        }
      });
      groceryItems = buildGroceryFromMeals(
        planId,
        input.userId,
        meals,
        templateByName,
        input.pantryItems,
        input.marketId,
        allPrices,
        [],
        stockOnHand
      );
      totals = recalculateGroceryTotals(groceryItems, input.totalBudget);
    }
  }

  // Balanced eating: every day needs an energy food, a protein and vegetables/fruit.
  // Fix a day that's missing one by swapping in the cheapest meal that adds it,
  // without losing what the day already had or touching "use it up" meals.
  if (!noCompatibleMeals) {
    let rebalanced = false;
    const dayIndexes = [...new Set(meals.map((m) => m.dayIndex))];
    for (const dayIndex of dayIndexes) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const dayMeals = meals.filter((m) => m.dayIndex === dayIndex);
        const plateOf = (list: PlannedMeal[]) => {
          const plate = new Set<PlateGroup>();
          for (const m of list) for (const g of mealPlate(m.ingredients)) plate.add(g);
          return plate;
        };
        const dayPlate = plateOf(dayMeals);
        const missing = (['protein', 'vegFruit', 'energy'] as PlateGroup[]).find((g) => !dayPlate.has(g));
        if (!missing) break;

        let best: { meal: PlannedMeal; tpl: MealTemplate; cost: number } | null = null;
        for (const meal of dayMeals) {
          if (useFirstMealIds.has(meal.id)) continue;
          const othersPlate = plateOf(dayMeals.filter((m) => m.id !== meal.id));
          for (const tpl of fallbackPool) {
            if (!fitsSlot(tpl, meal.period) || tpl.name === meal.name) continue;
            if (input.cookingStyle !== 'batch' && dayMeals.some((m) => m.id !== meal.id && m.name === tpl.name)) continue;
            const plate = mealPlate(tpl.ingredients.map((i) => i.itemName));
            if (!plate.has(missing)) continue;
            const after = new Set([...othersPlate, ...plate]);
            if (![...dayPlate].every((g) => after.has(g))) continue;
            const cost = priceMealTemplate(tpl, meal.servings, input.pantryItems, input.marketId, allPrices).estimatedCostMax;
            if (!best || cost < best.cost) best = { meal, tpl, cost };
          }
        }
        if (!best) break; // nothing the person can eat fills this gap
        Object.assign(
          best.meal,
          mealFieldsFromTemplate(best.tpl, best.meal.servings, input.pantryItems, input.marketId, allPrices)
        );
        rebalanced = true;
      }
    }
    if (rebalanced) {
      groceryItems = buildGroceryFromMeals(
        planId,
        input.userId,
        meals,
        templateByName,
        input.pantryItems,
        input.marketId,
        allPrices,
        [],
        stockOnHand
      );
      totals = recalculateGroceryTotals(groceryItems, input.totalBudget);
    }
  }

  if (input.includeLogisticsBuffer && !noCompatibleMeals) {
    const bufferMin = Math.max(300, Math.round((totals.estimatedMinTotal * 0.07) / 50) * 50);
    const bufferMax = Math.max(500, Math.round((totals.estimatedMaxTotal * 0.09) / 50) * 50);
    groceryItems.push({
      id: `gi_${planId}_logistics`,
      planId,
      userId: input.userId,
      name: 'Market Transport, Pepper Grinding & Gas Reserve',
      category: 'Other Essentials',
      quantity: 1,
      unit: 'reserve',
      unitPriceMin: bufferMin,
      unitPriceMax: bufferMax,
      lineTotalMin: bufferMin,
      lineTotalMax: bufferMax,
      priceSource: 'Sample Price',
      priceUpdatedAt: new Date().toISOString().slice(0, 10),
      isPurchased: false,
      actualPaid: null,
      linkedMealIds: [],
      isCustom: true,
    });
    totals = recalculateGroceryTotals(groceryItems, input.totalBudget);
  }

  // Foods the kitchen already has enough of count as "from your kitchen" in each meal.
  if (Object.keys(stockOnHand).length > 0) {
    const needed = new Map<string, number>();
    for (const meal of meals) {
      const t = templateByName.get(meal.name);
      if (!t) continue;
      const scale = meal.servings / Math.max(1, t.baseServings);
      for (const ing of t.ingredients) needed.set(ing.itemName, (needed.get(ing.itemName) || 0) + ing.baseQty * scale);
    }
    const covered = [...needed].filter(([name, qty]) => (stockOnHand[name] || 0) >= qty - 0.05).map(([name]) => name);
    if (covered.length > 0) {
      const effectivePantry = [...input.pantryItems, ...covered];
      for (const meal of meals) {
        const t = templateByName.get(meal.name);
        if (t) Object.assign(meal, priceMealTemplate(t, meal.servings, effectivePantry, input.marketId, allPrices));
      }
    }
  }

  const isOverBudget = totals.estimatedMaxTotal > input.totalBudget;
  const overBudgetByMax = Math.max(0, totals.estimatedMaxTotal - input.totalBudget);
  const rescueOptions = isOverBudget
    ? computeBudgetRescueOptions(input, groceryItems, meals, allPrices)
    : [];

  const plan: Plan = {
    id: planId,
    userId: input.userId,
    title:
      input.title ||
      `${daysCount}-Day ${input.marketName.split('(')[0].trim()} Plan`,
    totalBudget: input.totalBudget,
    durationDays: daysCount,
    selectedDays: dayLabels,
    householdAdults: input.householdAdults,
    householdChildren: input.householdChildren,
    locationArea: input.locationArea,
    marketId: input.marketId,
    marketName: input.marketName,
    dietType: input.dietType,
    allergies: input.allergies,
    dislikes: input.dislikes,
    pantryItems: input.pantryItems,
    status: 'active',
    estimatedMinTotal: totals.estimatedMinTotal,
    estimatedMaxTotal: totals.estimatedMaxTotal,
    actualSpentTotal: 0,
    itemCount: groceryItems.length,
    purchasedCount: 0,
  };

  return {
    plan,
    groceryItems,
    meals,
    isOverBudget,
    overBudgetByMax,
    rescueOptions,
    noCompatibleMeals,
  };
}

export function computeBudgetRescueOptions(
  input: PlannerInput,
  groceryItems: GroceryItem[],
  _meals: PlannedMeal[],
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): BudgetRescueOption[] {
  const options: BudgetRescueOption[] = [];

  // 1. Swap chicken or Titus fish for eggs / Panla
  const expensiveProtein = groceryItems.find(
    (g) => g.name.includes('Chicken') || g.name.includes('Titus')
  );
  if (expensiveProtein && !input.allergies.includes('eggs') && !input.dislikes.includes('eggs')) {
    const panlaPrice = lookupItemPrice('Panla / Hake Fish (Budget)', input.marketId, 'pieces', allPrices);
    const estSaveMin = Math.max(500, expensiveProtein.lineTotalMin - panlaPrice.unitPriceMin * 2);
    const estSaveMax = Math.max(800, expensiveProtein.lineTotalMax - panlaPrice.unitPriceMax * 2);
    options.push({
      id: 'rescue_swap_protein',
      title: `Swap ${expensiveProtein.name.split('(')[0].trim()} for Panla fish or Eggs`,
      description: 'Keeps protein in your meals while cutting protein spend immediately.',
      estimatedSavingsMin: estSaveMin,
      estimatedSavingsMax: estSaveMax,
      actionType: 'swap_proteins',
      payload: { targetItem: expensiveProtein.name, replacement: 'Panla / Hake Fish (Budget)' },
    });
  }

  // 2. Reduce planning duration if > 2 days
  if (input.durationDays > 2) {
    const shorterDays = Math.max(2, Math.floor(input.durationDays * 0.65));
    const currentMin = groceryItems.reduce((s, i) => s + i.lineTotalMin, 0);
    const currentMax = groceryItems.reduce((s, i) => s + i.lineTotalMax, 0);
    const ratio = (input.durationDays - shorterDays) / input.durationDays;
    options.push({
      id: 'rescue_reduce_days',
      title: `Shorten plan from ${input.durationDays} days to ${shorterDays} days`,
      description: 'Focuses your budget on fewer days with fuller meals and zero shortfall.',
      estimatedSavingsMin: Math.round(currentMin * ratio),
      estimatedSavingsMax: Math.round(currentMax * ratio),
      actionType: 'reduce_days',
      payload: { newDurationDays: shorterDays },
    });
  }

  // 3. Switch from Supermarket/Mini-Mart to Open Market
  const selectedMarket = SAMPLE_MARKETS.find((m) => m.id === input.marketId);
  if (selectedMarket && selectedMarket.type !== 'Open Market') {
    const openMkt =
      SAMPLE_MARKETS.find((m) => m.area === selectedMarket.area && m.type === 'Open Market') ||
      SAMPLE_MARKETS[0];
    const currentMin = groceryItems.reduce((s, i) => s + i.lineTotalMin, 0);
    const currentMax = groceryItems.reduce((s, i) => s + i.lineTotalMax, 0);
    options.push({
      id: 'rescue_switch_market',
      title: `Switch shopping venue to ${openMkt.name}`,
      description: 'Open market stalls typically price staples 10%–18% lower than supermarkets.',
      estimatedSavingsMin: Math.round(currentMin * 0.1),
      estimatedSavingsMax: Math.round(currentMax * 0.16),
      actionType: 'switch_market',
      payload: { marketId: openMkt.id, marketName: openMkt.name },
    });
  }

  return options;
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
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): Array<{ template: MealTemplate; estMin: number; estMax: number }> {
  return SAMPLE_MEAL_TEMPLATES.filter((t) => {
    if (t.name === meal.name) return false;
    if (meal.period !== 'Lunch' && isSwallowMeal(t)) return false;
    if (!isMealCompatible(t, dietType, allergies, dislikes)) return false;
    if (cheaperOnly && t.budgetTier === 'rich') return false;
    return true;
  })
    .map((t) => {
      const cost = priceMealTemplate(t, meal.servings, pantryItems, marketId, allPrices);
      return { template: t, estMin: cost.estimatedCostMin, estMax: cost.estimatedCostMax };
    })
    .sort((a, b) => (cheaperOnly ? a.estMax - b.estMax : 0));
}
