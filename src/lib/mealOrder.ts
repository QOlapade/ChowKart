import type { MealPeriod } from '../types/chowkart.js';

const PERIOD_RANK: Record<MealPeriod, number> = { Breakfast: 0, Lunch: 1, Dinner: 2 };

/** Day first, then Breakfast, Lunch, Dinner. */
export function compareMeals(
  a: { dayIndex: number; period: MealPeriod },
  b: { dayIndex: number; period: MealPeriod }
): number {
  return a.dayIndex - b.dayIndex || PERIOD_RANK[a.period] - PERIOD_RANK[b.period];
}
