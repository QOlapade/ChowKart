import { estimateBudgetFloor, type PlannerInput } from './plannerEngine.js';
import { clampPlanDays } from './planningDays.js';
import { describeMealPeriods, wantedMealPeriods } from './mealPeriods.js';
import type { MarketPrice } from '../types/chowkart';

/**
 * The planner's own budget figures for Chowie, so the chat quotes the same "needs at least"
 * and "covers N days" numbers the planner shows instead of doing its own sums.
 */
export interface ChowieBudgetCheck {
  budget: number;
  days: number;
  mealsEachDay: string;
  /** The cheapest varied plan for these days, meals and household, at the top of the price range. */
  floor: number;
  coversAllDays: boolean;
  /** How many of the days the budget covers with the same meals each day (the planner's fitted days). */
  fittedDays: number;
  /** How much more the whole period needs; 0 when the budget covers it. */
  shortBy: number;
}

export type ChowieBudgetInput = Omit<
  PlannerInput,
  'userId' | 'marketName' | 'locationArea' | 'selectedDays'
> &
  Partial<Pick<PlannerInput, 'selectedDays'>>;

/** Days the budget covers, the way the planner shortens a plan: days × budget ÷ floor, rounded down. */
export function fittedDaysFor(budget: number, floor: number, days: number): number {
  if (!(floor > 0) || budget >= floor) return days;
  return Math.max(0, Math.min(days - 1, Math.floor((days * Math.max(0, budget)) / floor)));
}

export function chowieBudgetCheck(
  input: ChowieBudgetInput,
  prices?: MarketPrice[],
  estimate: typeof estimateBudgetFloor = estimateBudgetFloor
): ChowieBudgetCheck | null {
  const budget = Number(input.totalBudget);
  if (!Number.isFinite(budget) || budget <= 0) return null;
  const days = clampPlanDays(input.durationDays);
  const { totalBudget: _budget, ...rest } = input;
  let floor: number | null = null;
  try {
    floor = estimate({ ...rest, durationDays: days }, prices);
  } catch (err) {
    console.error('Chowie budget check failed:', err instanceof Error ? err.message : err);
    return null;
  }
  if (floor === null || !(floor > 0)) return null;
  const coversAllDays = budget >= floor;
  return {
    budget,
    days,
    mealsEachDay: describeMealPeriods(wantedMealPeriods(input.mealPeriods)),
    floor,
    coversAllDays,
    fittedDays: fittedDaysFor(budget, floor, days),
    shortBy: coversAllDays ? 0 : Math.round(floor - budget),
  };
}
