/**
 * "Let Chowie plan": Chowie picks the meal timetable, the app builds the list.
 *
 * 1. The app shortlists the recipes that are safe for this household (diet,
 *    allergies, dislikes, health conditions) and prices each one at the chosen
 *    market for the household's servings (`buildChowieCandidates`).
 * 2. Chowie (server/chowiePlan.ts) chooses breakfast, lunch and dinner for up to
 *    7 distinct days from that shortlist only, keeping to the budget.
 * 3. The app checks every choice again and builds the meals, the grocery list
 *    and its totals from the price list (`generatePlanFromTimetable`), so the
 *    money figures never come from the model.
 */

import { SAMPLE_MEAL_TEMPLATES, SAMPLE_MARKET_PRICES } from '../data/nigerianCatalog.js';
import type { GroceryItem, MarketPrice, MealPeriod, MealTemplate, Plan, PlannedMeal } from '../types/chowkart';
import { healthTips, isLimitedDish } from './healthConditions.js';
import { appendLogistics } from './listFirst.js';
import { mealProtein, type MealProtein } from './mealFamily.js';
import { mealPlate, type PlateGroup } from './nutrition.js';
import { clampPlanDays } from './planningDays.js';
import {
  buildGroceryFromMeals,
  fitsSlot,
  householdServings,
  isMealCompatible,
  mealFieldsFromTemplate,
  priceMealTemplate,
  recalculateGroceryTotals,
  type GeneratedPlanResult,
  type PlannerInput,
} from './plannerEngine.js';

export const CHOWIE_PLAN_PERIODS: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
/** Chowie plans at most this many distinct days; longer plans repeat the cycle. */
export const CHOWIE_PLAN_CYCLE_DAYS = 7;
export const MAX_CHOWIE_CANDIDATES = 120;

export interface ChowieMealCandidate {
  id: string;
  name: string;
  periods: MealPeriod[];
  /** Cost of one meal for the whole household at the chosen market, in naira. */
  costMin: number;
  costMax: number;
  plate: PlateGroup[];
  /** Main protein: poultry, meat, fish, legume, egg, wara, dairy-nut or none. */
  protein: MealProtein;
  budgetTier?: string;
  cuisine?: string;
  /** True when a saved health condition says to keep this dish occasional. */
  limited?: boolean;
}

export interface ChowiePlanRequest {
  budget: number;
  /** Days Chowie should fill (1..7); the app repeats them for longer plans. */
  cycleDays: number;
  totalDays: number;
  dayLabels: string[];
  household: { adults: number; children: number };
  marketName: string;
  dietType: string;
  preferCuisines: string[];
  healthTips: string[];
  focusMode?: string;
  candidates: ChowieMealCandidate[];
}

export interface ChowieTimetableDay {
  day: string;
  breakfast: string;
  lunch: string;
  dinner: string;
}

export interface ChowiePlanResponse {
  days: ChowieTimetableDay[];
  note?: string;
}

/** Recipes Chowie may choose from, per meal time, when the safe pool is large. */
export const CHOWIE_CANDIDATES_PER_PERIOD = 40;

/**
 * Safe, priced recipes Chowie may choose from. Unlike the built-in planner's
 * shortlist (which leans to the cheapest dishes), this keeps the whole price
 * range and every kind of protein, so a bigger budget can buy richer food.
 */
export function buildChowieCandidates(
  input: PlannerInput,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  templates: readonly MealTemplate[] = SAMPLE_MEAL_TEMPLATES
): ChowieMealCandidate[] {
  const servings = householdServings(input.householdAdults, input.householdChildren);
  const safe = templates.filter((t) =>
    isMealCompatible(t, input.dietType, input.allergies, input.dislikes, input.healthConditions)
  );
  const prefer = input.preferCuisines?.filter(Boolean) ?? [];
  const preferred = prefer.length ? safe.filter((t) => !t.cuisine || prefer.includes(t.cuisine)) : safe;
  const pool = preferred.length >= 9 ? preferred : safe;

  const priced = new Map(
    pool.map((t) => [t, priceMealTemplate(t, servings, input.pantryItems, input.marketId, allPrices)])
  );
  const keep = new Set<MealTemplate>();
  for (const period of CHOWIE_PLAN_PERIODS) {
    const options = pool
      .filter((t) => fitsSlot(t, period))
      .sort((a, b) => priced.get(a)!.estimatedCostMax - priced.get(b)!.estimatedCostMax || a.name.localeCompare(b.name));
    if (options.length <= CHOWIE_CANDIDATES_PER_PERIOD) {
      options.forEach((t) => keep.add(t));
      continue;
    }
    const picked = new Set<MealTemplate>(options.filter((t) => t.ownRecipe));
    // The cheapest and the dearest few of each protein, then an even spread over prices.
    const byProtein = new Map<MealProtein, MealTemplate[]>();
    for (const t of options) {
      const p = mealProtein(t);
      byProtein.set(p, [...(byProtein.get(p) || []), t]);
    }
    for (const list of byProtein.values()) {
      list.slice(0, 2).forEach((t) => picked.add(t));
      list.slice(-2).forEach((t) => picked.add(t));
    }
    const rest = options.filter((t) => !picked.has(t));
    const room = Math.max(0, CHOWIE_CANDIDATES_PER_PERIOD - picked.size);
    for (let i = 0; i < room && rest.length > 0; i++) picked.add(rest[Math.floor(((i + 0.5) * rest.length) / room)]);
    picked.forEach((t) => keep.add(t));
  }

  return pool
    .filter((t) => keep.has(t))
    .slice(0, MAX_CHOWIE_CANDIDATES)
    .map((t) => {
      const cost = priced.get(t)!;
      return {
        id: t.id,
        name: t.name,
        periods: CHOWIE_PLAN_PERIODS.filter((p) => fitsSlot(t, p)),
        costMin: cost.estimatedCostMin,
        costMax: cost.estimatedCostMax,
        plate: [...mealPlate(t.ingredients.map((i) => i.itemName))],
        protein: mealProtein(t),
        ...(t.budgetTier ? { budgetTier: t.budgetTier } : {}),
        ...(t.cuisine ? { cuisine: t.cuisine } : {}),
        ...(isLimitedDish(t, input.healthConditions) ? { limited: true } : {}),
      };
    })
    .filter((c) => c.periods.length > 0);
}

export function buildChowiePlanRequest(
  input: PlannerInput,
  candidates: ChowieMealCandidate[],
  budgetTarget = input.totalBudget
): ChowiePlanRequest {
  const totalDays = clampPlanDays(input.durationDays);
  const cycleDays = Math.min(CHOWIE_PLAN_CYCLE_DAYS, totalDays);
  const dayLabels = Array.from({ length: cycleDays }, (_, i) => input.selectedDays[i] || `Day ${i + 1}`);
  return {
    budget: Math.max(0, Math.round(budgetTarget)),
    cycleDays,
    totalDays,
    dayLabels,
    household: { adults: input.householdAdults, children: input.householdChildren },
    marketName: input.marketName,
    dietType: input.dietType,
    preferCuisines: input.preferCuisines?.filter(Boolean) ?? [],
    healthTips: healthTips(input.healthConditions),
    ...(input.focusMode ? { focusMode: input.focusMode } : {}),
    candidates,
  };
}

export interface TimetableSlot {
  dayIndex: number;
  dayLabel: string;
  period: MealPeriod;
  recipeId: string;
}

/**
 * Checks Chowie's timetable against the shortlist: every id must be a candidate
 * that fits its meal time. Returns the cycle days that passed, in order.
 */
export function validateTimetable(
  days: readonly ChowieTimetableDay[] | undefined,
  candidates: readonly ChowieMealCandidate[],
  cycleDays: number
): { ok: true; cycle: Array<Record<MealPeriod, string>> } | { ok: false; reason: string } {
  if (!Array.isArray(days) || days.length === 0) return { ok: false, reason: 'No days were planned.' };
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const cycle: Array<Record<MealPeriod, string>> = [];
  for (const day of days.slice(0, cycleDays)) {
    const picks: Record<MealPeriod, string> = {
      Breakfast: String(day?.breakfast ?? ''),
      Lunch: String(day?.lunch ?? ''),
      Dinner: String(day?.dinner ?? ''),
    };
    for (const period of CHOWIE_PLAN_PERIODS) {
      const c = byId.get(picks[period]);
      if (!c) return { ok: false, reason: `"${picks[period]}" is not one of the recipes offered.` };
      if (!c.periods.includes(period)) return { ok: false, reason: `${c.name} does not suit ${period.toLowerCase()}.` };
    }
    cycle.push(picks);
  }
  if (cycle.length < cycleDays) return { ok: false, reason: `Only ${cycle.length} of ${cycleDays} days were planned.` };
  return { ok: true, cycle };
}

/** Rough cost of the timetable from per-meal costs (the real list is priced later). */
export function timetableCost(
  cycle: ReadonlyArray<Record<MealPeriod, string>>,
  candidates: readonly ChowieMealCandidate[],
  totalDays: number
): { min: number; max: number } {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  let min = 0;
  let max = 0;
  for (let d = 0; d < totalDays; d += 1) {
    const day = cycle[d % cycle.length];
    for (const period of CHOWIE_PLAN_PERIODS) {
      const c = byId.get(day[period]);
      min += c?.costMin ?? 0;
      max += c?.costMax ?? 0;
    }
  }
  return { min, max };
}

/**
 * Builds the full plan (meals, grocery list, totals) from Chowie's cycle.
 * Every recipe is safety-checked again here; an unsafe or unknown one throws.
 */
export function generatePlanFromTimetable(
  input: PlannerInput,
  cycle: ReadonlyArray<Record<MealPeriod, string>>,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  planIdOverride?: string,
  templates: readonly MealTemplate[] = SAMPLE_MEAL_TEMPLATES
): GeneratedPlanResult {
  if (cycle.length === 0) throw new Error('Chowie did not plan any days.');
  const planId = planIdOverride || `plan_${Date.now()}`;
  const totalDays = clampPlanDays(input.durationDays);
  const dayLabels = Array.from({ length: totalDays }, (_, i) => input.selectedDays[i] || `Day ${i + 1}`);
  const servings = householdServings(input.householdAdults, input.householdChildren);
  const byId = new Map(templates.map((t) => [t.id, t]));

  const meals: PlannedMeal[] = [];
  dayLabels.forEach((dayLabel, dayIndex) => {
    const day = cycle[dayIndex % cycle.length];
    for (const period of CHOWIE_PLAN_PERIODS) {
      const t = byId.get(day[period]);
      if (!t) throw new Error(`Chowie picked a recipe that is not in your catalogue (${day[period]}).`);
      if (!isMealCompatible(t, input.dietType, input.allergies, input.dislikes, input.healthConditions)) {
        throw new Error(`Chowie picked ${t.name}, which does not suit your allergies, diet or health.`);
      }
      meals.push({
        id: `meal_${planId}_${dayIndex}_${period.toLowerCase()}`,
        planId,
        userId: input.userId,
        dayIndex,
        dayLabel,
        period,
        ...mealFieldsFromTemplate(t, servings, input.pantryItems, input.marketId, allPrices),
      });
    }
  });

  const templateByName = new Map(templates.map((t) => [t.name, t]));
  let groceryItems: GroceryItem[] = buildGroceryFromMeals(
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
  if (input.includeLogisticsBuffer && groceryItems.length > 0) {
    const food = recalculateGroceryTotals(groceryItems, input.totalBudget);
    groceryItems = appendLogistics(groceryItems, planId, input.userId, food.estimatedMinTotal, food.estimatedMaxTotal);
  }
  const totals = recalculateGroceryTotals(groceryItems, input.totalBudget);
  const over = Math.max(0, totals.estimatedMaxTotal - input.totalBudget);

  const plan: Plan = {
    id: planId,
    userId: input.userId,
    title: input.title || `${totalDays}-Day ${input.marketName.split('(')[0].trim()} Plan`,
    totalBudget: input.totalBudget,
    durationDays: totalDays,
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
    isOverBudget: over > 0,
    overBudgetByMax: over,
    rescueOptions: [],
    noCompatibleMeals: false,
    requestedPlanFits: over === 0,
    minimumBudgetNeeded: over > 0 ? totals.estimatedMaxTotal : 0,
    budgetMessage: null,
    cuisineNote: null,
    healthNote: null,
    relaxedRules: [],
    varietyNote: null,
  };
}
