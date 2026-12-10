import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog.js';
import { baseDishName } from './mealPortions.js';

/** Shown for dishes with no photo of their own: ingredients, never a different dish. */
export const NEUTRAL_MEAL_IMAGE = '/src/assets/images/atelier_nigerian_table_1795903312032.jpg';

/** The photo of this meal's recipe (by recipe id, then name), or null when it has none. */
export function mealImagePath(meal: string | { name: string; recipeId?: string | null }): string | null {
  const { name, recipeId } = typeof meal === 'string' ? { name: meal, recipeId: null } : meal;
  const recipe =
    (recipeId && SAMPLE_MEAL_TEMPLATES.find((t) => t.id === recipeId)) ||
    SAMPLE_MEAL_TEMPLATES.find((t) => t.name === name) ||
    SAMPLE_MEAL_TEMPLATES.find((t) => t.name === baseDishName(name));
  return recipe?.imagePath || null;
}

export const MEAL_PHOTO_BUCKET = 'meal-images';
const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** Why this file can't be a meal photo, or null when it can. Mirrors the bucket's own limits. */
export function mealPhotoError(file: { type: string; size: number }): string | null {
  if (!PHOTO_TYPES[file.type]) return 'Use a JPG, PNG or WebP photo.';
  if (file.size > MAX_PHOTO_BYTES) return 'The photo is over 5 MB. Pick a smaller one.';
  return null;
}

/** A fresh storage path for a photo, so a new upload never replaces one that other dishes may still show. */
export function mealPhotoPath(file: { type: string }, id: string = crypto.randomUUID()): string {
  return `${id}.${PHOTO_TYPES[file.type] ?? 'jpg'}`;
}
