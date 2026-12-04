import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog.js';

/** Shown for dishes with no photo of their own: ingredients, never a different dish. */
export const NEUTRAL_MEAL_IMAGE = '/src/assets/images/atelier_nigerian_table_1795903312032.jpg';

/** The photo of this recipe, or the neutral ingredients picture when it has none. */
export function mealImagePath(mealName: string): string {
  return SAMPLE_MEAL_TEMPLATES.find((t) => t.name === mealName)?.imagePath || NEUTRAL_MEAL_IMAGE;
}
