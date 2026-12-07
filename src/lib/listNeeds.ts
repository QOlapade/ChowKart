import type { MealTemplate } from '../types/chowkart';
import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog.js';
import { availableQty, convertQty, type StockItem } from './kitchenStock.js';
import { baseDishName, withPortions } from './mealPortions.js';

/** Recipes keyed by id and by name: meals look theirs up by id, and by name only when saved without one. */
export function recipeIndex(recipes: MealTemplate[] = SAMPLE_MEAL_TEMPLATES): Map<string, MealTemplate> {
  return new Map(recipes.flatMap((r) => [[r.name, r], [r.id, r]] as [string, MealTemplate][]));
}

export interface ListLine {
  name: string;
  quantity: number;
  unit: string;
}

export interface LineNeed {
  /** What all the plan's meals use, in the line's unit. */
  needed: number;
  /** Usable kitchen stock of this food, in the line's unit. */
  inKitchen: number;
  /** Still missing after buying what the line says: 0 means the line covers the meals. */
  shortBy: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * For each grocery line: what the meals need, what is in the kitchen, and how
 * far the line falls short. Lists are built net of stock, so `quantity` is what
 * to buy, not what the meals use. Lines in a unit we can't convert are skipped.
 */
export function lineNeeds(
  lines: ListLine[],
  meals: { name: string; recipeId?: string | null; servings: number; tags?: readonly string[] }[],
  recipes: MealTemplate[],
  stock: StockItem[],
  today: string
): Map<string, LineNeed> {
  const byName = recipeIndex(recipes);
  const out = new Map<string, LineNeed>();
  for (const line of lines) {
    let needed = 0;
    let convertible = true;
    for (const m of meals) {
      const baseRecipe = (m.recipeId && byName.get(m.recipeId)) || byName.get(m.name) || byName.get(baseDishName(m.name));
      const recipe = baseRecipe ? withPortions(baseRecipe, m.tags) : undefined;
      const ing = recipe?.ingredients.find((i) => i.itemName === line.name);
      if (!recipe || !ing) continue;
      const q = convertQty(line.name, (ing.baseQty * m.servings) / Math.max(1, recipe.baseServings), ing.unit, line.unit);
      if (q === null) convertible = false;
      else needed += q;
    }
    if (!convertible || needed <= 0) continue;
    const inKitchen = availableQty(stock, line.name, line.unit, today);
    out.set(line.name, {
      needed: round2(needed),
      inKitchen,
      shortBy: round2(Math.max(0, needed - inKitchen - line.quantity)),
    });
  }
  return out;
}

/** The plan's meals as "dish × count", so Chowie sees every day without one row per meal. */
export function mealCounts(meals: { name: string }[]): { meal: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const m of meals) counts.set(m.name, (counts.get(m.name) || 0) + 1);
  return [...counts].map(([meal, count]) => ({ meal, count })).sort((a, b) => b.count - a.count);
}

export interface ListCoverage {
  /** Planned dishes whose recipe can't be found, so none of their ingredients could be counted. */
  unresolvedMeals: string[];
  /** Recipe ingredients that are not on the list, not in the pantry and not fully in kitchen stock. */
  missingIngredients: string[];
}

/** Checks that every ingredient of every planned meal is on the list, in the pantry, or in kitchen stock. */
export function listCoverage(
  lines: { name: string }[],
  meals: { name: string; recipeId?: string | null; servings: number; tags?: readonly string[] }[],
  recipes: MealTemplate[],
  pantryItems: string[],
  stock: StockItem[],
  today: string
): ListCoverage {
  const byName = recipeIndex(recipes);
  const onList = new Set(lines.map((l) => l.name));
  const pantry = new Set(pantryItems.map((p) => p.toLowerCase()));
  const unresolved = new Set<string>();
  const needed = new Map<string, { qty: number; unit: string }>();
  for (const m of meals) {
    const baseRecipe = (m.recipeId && byName.get(m.recipeId)) || byName.get(m.name) || byName.get(baseDishName(m.name));
    const recipe = baseRecipe ? withPortions(baseRecipe, m.tags) : undefined;
    if (!recipe) {
      unresolved.add(m.name);
      continue;
    }
    for (const ing of recipe.ingredients) {
      if (onList.has(ing.itemName) || pantry.has(ing.itemName.toLowerCase())) continue;
      const qty = (ing.baseQty * m.servings) / Math.max(1, recipe.baseServings);
      const prev = needed.get(ing.itemName);
      const into = prev ? convertQty(ing.itemName, qty, ing.unit, prev.unit) : qty;
      needed.set(ing.itemName, prev ? { qty: prev.qty + (into ?? Infinity), unit: prev.unit } : { qty, unit: ing.unit });
    }
  }
  const missingIngredients = [...needed]
    .filter(([name, n]) => availableQty(stock, name, n.unit, today) < n.qty - 0.05)
    .map(([name]) => name)
    .sort();
  return { unresolvedMeals: [...unresolved].sort(), missingIngredients };
}
