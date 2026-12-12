import type { MealPeriod, PlannedMeal } from '../types/chowkart.js';
import { compareMeals } from './mealOrder.js';

export type PreviewMeal = Pick<PlannedMeal, 'dayIndex' | 'dayLabel' | 'period' | 'name' | 'servings'>;

export interface PreviewDay {
  dayIndex: number;
  dayLabel: string;
  meals: Array<{ period: MealPeriod; name: string; servings: number }>;
}

/** The planner's unsaved meals, one entry per day in order, Breakfast to Dinner within each day. */
export function groupPreviewMeals(meals: readonly PreviewMeal[]): PreviewDay[] {
  const days: PreviewDay[] = [];
  for (const m of [...meals].sort(compareMeals)) {
    let day = days[days.length - 1];
    if (!day || day.dayIndex !== m.dayIndex) {
      day = { dayIndex: m.dayIndex, dayLabel: m.dayLabel, meals: [] };
      days.push(day);
    }
    day.meals.push({ period: m.period, name: m.name, servings: m.servings });
  }
  return days;
}

/** How many days start open: all of a short plan, only the first of a long one. */
export function openPreviewDays(dayCount: number): number {
  return dayCount <= 3 ? dayCount : 1;
}
