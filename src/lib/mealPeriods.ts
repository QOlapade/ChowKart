import type { MealPeriod } from '../types/chowkart';

/** Breakfast, lunch and dinner, in the order a day runs. */
export const ALL_MEAL_PERIODS: readonly MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];

/**
 * The meals the household cooks each day, in day order. Unset, empty or unknown values
 * mean all three, which is what every plan did before the choice existed.
 */
export function wantedMealPeriods(periods: readonly string[] | null | undefined): MealPeriod[] {
  const picked = ALL_MEAL_PERIODS.filter((p) => periods?.includes(p));
  return picked.length ? picked : [...ALL_MEAL_PERIODS];
}

/** "breakfast, lunch and dinner", "lunch and dinner", "dinner". */
export function describeMealPeriods(periods: readonly MealPeriod[]): string {
  const words = periods.map((p) => p.toLowerCase());
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** "3 meals", "2 meals", "1 meal". */
export function mealCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'meal' : 'meals'}`;
}

/** The main meals in a plan, as a plural: "lunches and dinners", "lunches" or "dinners". */
export function mainMealsPlural(periods: readonly MealPeriod[]): string {
  const lunch = periods.includes('Lunch');
  const dinner = periods.includes('Dinner');
  if (lunch && !dinner) return 'lunches';
  if (dinner && !lunch) return 'dinners';
  return 'lunches and dinners';
}

/** The same, as "lunch and dinner", "lunch" or "dinner", for "every ___". */
export function mainMealsSingular(periods: readonly MealPeriod[]): string {
  const lunch = periods.includes('Lunch');
  const dinner = periods.includes('Dinner');
  if (lunch && !dinner) return 'lunch';
  if (dinner && !lunch) return 'dinner';
  return 'lunch and dinner';
}
