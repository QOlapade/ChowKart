import type { Plan } from '../types/chowkart';

/**
 * The plan's budget strategy, cooking rhythm and meals per day live in three columns that the
 * 20261212000100_plan_choices migration adds. Until that migration is applied, saving a plan
 * with them fails with "Could not find the 'focus_mode' column…"; the plan is then saved
 * without them, as before, so merging the code ahead of the migration breaks nothing.
 */
export function isMissingPlanChoiceColumn(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /\b(focus_mode|cooking_style|meal_periods)\b/.test(message) && /column|schema cache/i.test(message);
}

export function withoutPlanChoices(plan: Plan): Plan {
  const rest: Plan = { ...plan };
  delete rest.focusMode;
  delete rest.cookingStyle;
  delete rest.mealPeriods;
  return rest;
}
