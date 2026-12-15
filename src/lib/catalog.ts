/**
 * The live food & recipe catalogue.
 *
 * The core foods and recipes ship in code (nigerianCatalog.ts). Everything
 * else lives in the database (catalog_foods / catalog_recipes):
 *   - the Nigerian starter set and anything admins add (status "approved"),
 *   - each user's own foods and recipes (status "private" — only they see them —
 *     or "submitted" for an admin to publish, or "rejected").
 *
 * applyCatalog() merges what the signed-in user can see into the shared
 * FOOD_CATALOG / SAMPLE_MEAL_TEMPLATES / SAMPLE_MARKET_PRICES / FOOD_GROUPS
 * lists, so the planner, grocery list, stock, nutrition and Chowie all use
 * the same foods. A published database item with the same name as a core
 * item replaces it (that is how admins edit the core recipes).
 */
import {
  FOOD_CATALOG,
  SAMPLE_MARKET_PRICES,
  SAMPLE_MEAL_TEMPLATES,
  buildSamplePrices,
} from '../data/nigerianCatalog';
import type {
  DietType,
  FoodCatalogItem,
  GroceryCategory,
  MealIngredientSpec,
  MealPeriod,
  MealTemplate,
} from '../types/chowkart';
import { FOOD_GROUPS, type FoodGroup } from './nutrition';
import { baseDishName, withPortions } from './mealPortions';
import { isRecipeEligibleForPlanning } from './recipeQuality';

export type CatalogStatus = 'private' | 'submitted' | 'approved' | 'rejected';

export const CATALOG_STATUS_LABEL: Record<CatalogStatus, string> = {
  private: 'Only you',
  submitted: 'Waiting for review',
  approved: 'Published',
  rejected: 'Not published',
};

export const GROCERY_CATEGORIES: GroceryCategory[] = [
  'Grains & Staples', 'Proteins', 'Vegetables', 'Fruits', 'Oils & Seasonings', 'Other Essentials',
];

/** Market units people can pick for a new food. */
export const MARKET_UNITS = [
  'derica', 'mudu', 'paint rubber', 'heap', 'bunch', 'cups', 'pieces', 'tuber', 'pack', 'sachet', 'bottle',
  'tin', 'kg', 'litre', 'wrap', 'basket', 'bag', 'half bag', 'keg', 'crate',
];

export const FOOD_GROUP_LABEL: Record<FoodGroup, string> = {
  energy: 'Energy (rice, yam, garri…)',
  protein: 'Protein (beans, fish, meat, eggs…)',
  vegetables: 'Vegetables',
  fruit: 'Fruit',
  fats: 'Oils & fats',
};

export const ALLERGEN_TAGS = ['nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'gluten', 'soy'];

export interface CatalogFoodRow {
  id: string;
  ownerId: string | null;
  status: CatalogStatus;
  name: string;
  localAliases: string[];
  category: GroceryCategory;
  defaultUnit: string;
  supportedUnits: string[];
  unitMultipliers: Record<string, number>;
  allergenTags: string[];
  dietaryExclusion: DietType[];
  foodGroups: FoodGroup[];
  shelfLifeDays: number;
  priceMin: number | null;
  priceMax: number | null;
  notes: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogRecipeRow {
  id: string;
  ownerId: string | null;
  status: CatalogStatus;
  name: string;
  periods: MealPeriod[];
  baseServings: number;
  ingredients: MealIngredientSpec[];
  cookingSteps: string[];
  dietTags: DietType[];
  allergenTags: string[];
  dislikeTags: string[];
  budgetTier: 'budget' | 'moderate' | 'rich';
  prepMinutes: number | null;
  batchFriendly: boolean;
  region: string | null;
  cuisine?: string | null;
  staple?: boolean;
  imageUrl?: string | null;
  notes: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Milk-tin cups in one derica of dry grains, beans, garri or flour. */
export const CUPS_PER_DERICA = 4;

/**
 * Dry grains and staples sold by the derica can also be measured in cups
 * (a small milk tin): 4 cups make 1 derica. Adds `cups` to such a food when it
 * doesn't already have its own cup size.
 */
export function withCupUnit(food: FoodCatalogItem): FoodCatalogItem {
  if (food.category !== 'Grains & Staples') return food;
  const hasUnit = (u: string) => food.supportedUnits.some((x) => x.trim().toLowerCase() === u);
  if (!hasUnit('derica') || hasUnit('cups') || hasUnit('cup')) return food;
  const derica = food.unitMultipliers.derica ?? (food.defaultUnit === 'derica' ? 1 : undefined);
  if (!derica) return food;
  const at = food.supportedUnits.findIndex((x) => x.trim().toLowerCase() === 'derica');
  const supportedUnits = [...food.supportedUnits];
  supportedUnits.splice(at + 1, 0, 'cups');
  return {
    ...food,
    supportedUnits,
    unitMultipliers: { ...food.unitMultipliers, cups: derica / CUPS_PER_DERICA },
  };
}

/** Kilograms in a full and a half bag of grains, beans or garri as markets sell them. */
export const BAG_KG = 50;
export const HALF_BAG_KG = 25;
/** Litres in a keg of cooking oil. */
export const KEG_LITRES = 25;

function addUnits(food: FoodCatalogItem, extra: Record<string, number>): FoodCatalogItem {
  const has = new Set(food.supportedUnits.map((u) => u.trim().toLowerCase()));
  const fresh = Object.entries(extra).filter(([u, m]) => !has.has(u) && Number.isFinite(m) && m > 0);
  if (fresh.length === 0) return food;
  return {
    ...food,
    supportedUnits: [...food.supportedUnits, ...fresh.map(([u]) => u)],
    unitMultipliers: { ...food.unitMultipliers, ...Object.fromEntries(fresh) },
  };
}

/**
 * Bulk units people buy in: a bag (50 kg) and half bag (25 kg) for staples that have a kg size,
 * and a litre and a 25-litre keg for oil sold in 75cl bottles. Each converts back to the food's
 * own unit (derica, bottle), so stock and the list can mix them.
 */
export function withBulkUnits(food: FoodCatalogItem): FoodCatalogItem {
  const perKg = food.unitMultipliers.kg;
  if (food.category === 'Grains & Staples' && perKg && perKg > 0 && food.defaultUnit !== 'kg') {
    return addUnits(food, { 'half bag': HALF_BAG_KG * perKg, bag: BAG_KG * perKg });
  }
  const bottleLitres = /\b75\s*cl\b/i.test(food.name) ? 0.75 : undefined;
  if (bottleLitres && food.defaultUnit === 'bottle') {
    const round = (n: number) => Math.round(n * 10000) / 10000;
    return addUnits(food, { litre: round(1 / bottleLitres), keg: round(KEG_LITRES / bottleLitres) });
  }
  return food;
}

export function foodFromRow(row: CatalogFoodRow): FoodCatalogItem {
  const units = row.supportedUnits.length ? row.supportedUnits : [row.defaultUnit];
  return withBulkUnits(withCupUnit({
    id: `db_${row.id}`,
    name: row.name,
    localAliases: row.localAliases,
    category: row.category,
    defaultUnit: row.defaultUnit,
    supportedUnits: units.includes(row.defaultUnit) ? units : [row.defaultUnit, ...units],
    unitMultipliers: { [row.defaultUnit]: 1, ...row.unitMultipliers },
    allergenTags: row.allergenTags,
    dietaryExclusion: row.dietaryExclusion,
    shelfLifeDays: row.shelfLifeDays,
  }));
}

export function recipeFromRow(row: CatalogRecipeRow): MealTemplate {
  return {
    id: `db_${row.id}`,
    name: row.name,
    periods: row.periods,
    baseServings: Math.max(1, row.baseServings),
    ingredients: row.ingredients,
    cookingSteps: row.cookingSteps,
    dietTags: row.dietTags,
    allergenTags: row.allergenTags,
    dislikeTags: row.dislikeTags,
    budgetTier: row.budgetTier,
    prepMinutes: row.prepMinutes ?? undefined,
    batchFriendly: row.batchFriendly,
    cuisine: row.cuisine ?? undefined,
    staple: row.staple || undefined,
    imagePath: row.imageUrl ?? undefined,
  };
}

/**
 * Diet and allergen tags for a recipe, worked out from its ingredients so
 * users don't have to get them right by hand. Halal is assumed (no pork in
 * the catalogue).
 */
export function deriveRecipeTags(
  ingredientNames: string[],
  foods: FoodCatalogItem[] = FOOD_CATALOG
): { dietTags: DietType[]; allergenTags: string[] } {
  const allergens = new Set<string>();
  const excluded = new Set<DietType>();
  for (const name of ingredientNames) {
    const food = foods.find((f) => f.name === name);
    if (!food) continue;
    food.allergenTags.forEach((a) => allergens.add(a));
    food.dietaryExclusion.forEach((d) => excluded.add(d));
    if (food.allergenTags.some((a) => a === 'fish' || a === 'shellfish')) {
      excluded.add('vegetarian');
      excluded.add('vegan');
    }
    if (food.allergenTags.some((a) => a === 'dairy' || a === 'eggs')) excluded.add('vegan');
  }
  const dietTags: DietType[] = ['none'];
  for (const d of ['vegetarian', 'vegan', 'pescatarian', 'halal'] as DietType[]) {
    if (!excluded.has(d)) dietTags.push(d);
  }
  return { dietTags, allergenTags: [...allergens].sort() };
}

// ── The registry ───────────────────────────────────────────────────────────

const CORE_FOODS = FOOD_CATALOG.map(withBulkUnits);
const CORE_RECIPES = [...SAMPLE_MEAL_TEMPLATES];
const CORE_PRICES = [...SAMPLE_MARKET_PRICES];
const CORE_GROUPS = { ...FOOD_GROUPS };

let version = 0;

/** Bumps every time the catalogue changes; use it to re-render. */
export function catalogVersion(): number {
  return version;
}

function replaceContents<T>(target: T[], next: T[]) {
  target.splice(0, target.length, ...next);
}

export function isCoreFood(name: string): boolean {
  return CORE_FOODS.some((f) => f.name.toLowerCase() === name.trim().toLowerCase());
}

export function isCoreRecipe(name: string): boolean {
  return CORE_RECIPES.some((r) => r.name.toLowerCase() === name.trim().toLowerCase());
}

export function coreRecipes(): MealTemplate[] {
  return CORE_RECIPES;
}

export function coreFoods(): FoodCatalogItem[] {
  return CORE_FOODS;
}

/**
 * Put the database foods and recipes into the shared lists. Rows the user
 * can't use (rejected ones) are skipped. Call with empty lists to go back to
 * the core catalogue.
 */
export function applyCatalog(foodRows: CatalogFoodRow[], recipeRows: CatalogRecipeRow[]): void {
  const usable = <T extends { status: CatalogStatus }>(rows: T[]) => rows.filter((r) => r.status !== 'rejected');
  // Published rows first, so a user's own item never hides a published one with the same name.
  const ordered = <T extends { status: CatalogStatus }>(rows: T[]) =>
    [...usable(rows)].sort((a, b) => Number(b.status === 'approved') - Number(a.status === 'approved'));

  const foods = [...CORE_FOODS];
  const groups: Record<string, FoodGroup[]> = { ...CORE_GROUPS };
  const priced: CatalogFoodRow[] = [];
  for (const row of ordered(foodRows)) {
    const item = foodFromRow(row);
    const at = foods.findIndex((f) => f.name.toLowerCase() === row.name.toLowerCase());
    if (at >= 0) {
      if (row.status !== 'approved' || !isCoreFood(row.name)) continue; // first one wins
      foods[at] = item; // an admin edit of a core food
    } else {
      foods.push(item);
    }
    groups[row.name] = row.foodGroups;
    if (row.priceMin != null && row.priceMax != null) priced.push(row);
  }

  const recipes = CORE_RECIPES.filter(isRecipeEligibleForPlanning);
  for (const row of ordered(recipeRows)) {
    // Submitted recipes await moderation; private recipes remain usable by their owner only.
    if (row.status === 'submitted' || row.status === 'rejected') continue;
    const item = { ...recipeFromRow(row), ownRecipe: row.status !== 'approved' || undefined };
    // Only fully classified, structurally complete and pairing-valid recipes enter any picker.
    if (!isRecipeEligibleForPlanning(item)) continue;
    const at = recipes.findIndex((r) => r.name.toLowerCase() === row.name.toLowerCase());
    if (at >= 0) {
      if (row.status !== 'approved' || !isCoreRecipe(row.name)) continue;
      recipes[at] = { ...item, imagePath: item.imagePath ?? recipes[at].imagePath };
    } else {
      recipes.push(item);
    }
  }

  // Sample prices for database foods. A published price for a core food replaces the core sample price.
  const pricedNames = new Set(priced.map((r) => r.name));
  const prices = [
    ...CORE_PRICES.filter((p) => !pricedNames.has(p.foodItemName)),
    ...buildSamplePrices(
      priced.map((r) => ({
        item: r.name,
        category: r.category,
        unit: r.defaultUnit,
        min: r.priceMin as number,
        max: r.priceMax as number,
        trend: 'stable' as const,
      })),
      (marketId, i) => `sp_${marketId}_db_${priced[i].id}`,
      'Typical Price'
    ),
  ];

  replaceContents(FOOD_CATALOG, foods);
  replaceContents(SAMPLE_MEAL_TEMPLATES, recipes);
  replaceContents(SAMPLE_MARKET_PRICES, prices);
  for (const k of Object.keys(FOOD_GROUPS)) delete FOOD_GROUPS[k];
  Object.assign(FOOD_GROUPS, groups);

  version += 1;
}

/** The recipe with this name, from the live catalogue. */
export function findRecipe(name: string): MealTemplate | undefined {
  return SAMPLE_MEAL_TEMPLATES.find((t) => t.name === name);
}

/**
 * The recipe a planned meal cooks, by its recipe id first (a meal's name can
 * carry an added protein, e.g. "Rice & Beans + Chicken"), with the meal's
 * protein portions applied.
 */
export function recipeForMeal(meal: { name: string; recipeId?: string | null; tags?: readonly string[] }): MealTemplate | undefined {
  const base =
    (meal.recipeId && SAMPLE_MEAL_TEMPLATES.find((t) => t.id === meal.recipeId)) || findRecipe(meal.name) || findRecipe(baseDishName(meal.name));
  return base ? withPortions(base, meal.tags) : undefined;
}

/** Recipe ingredient amounts typed for a whole pot → per-serving amounts are baseQty / baseServings. */
export function cleanIngredients(rows: MealIngredientSpec[]): MealIngredientSpec[] {
  return rows
    .filter((r) => r.itemName.trim() && r.baseQty > 0)
    .map((r) => ({ itemName: r.itemName.trim(), baseQty: Math.round(r.baseQty * 10000) / 10000, unit: r.unit }));
}
