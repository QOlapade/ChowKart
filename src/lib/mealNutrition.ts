import { FOOD_CATALOG } from '../data/nigerianCatalog.js';
import type { MealIngredientSpec, MealTemplate } from '../types/chowkart';

/**
 * Rough calories and protein for a planned meal, per serving.
 *
 * Nigerian markets sell food by the derica, heap, bunch or piece, not by the
 * gram, so every figure here is an ESTIMATE: each food has a typical weight
 * for one market unit and typical values per 100 g (raw, edible part), taken
 * from common food composition tables. Real amounts change with portion size,
 * how much oil goes in the pot and how the food is cooked, so the app always
 * labels these numbers as estimates and never as advice.
 */

export interface FoodNutrition {
  /** The market unit `grams` refers to (the food's default unit). */
  unit: string;
  /** Typical edible weight of one `unit`, in grams (oil: grams in the bottle). */
  grams: number;
  /** Calories per 100 g. */
  kcal: number;
  /** Protein per 100 g, in grams. */
  protein: number;
}

const n = (unit: string, grams: number, kcal: number, protein: number): FoodNutrition => ({ unit, grams, kcal, protein });

export const FOOD_NUTRITION: Record<string, FoodNutrition> = {
  // Core catalogue
  'Rice (Local / Long Grain)': n('derica', 850, 360, 7),
  'Honey Beans (Oloyin)': n('derica', 800, 340, 23),
  'Garri (Ijebu / Yellow)': n('derica', 650, 360, 1.5),
  'Yam (Medium Tuber)': n('tuber', 2000, 118, 1.5),
  'Ripe Plantain': n('bunch', 1000, 122, 1.3),
  'Spaghetti (500g Pack)': n('pack', 500, 370, 13),
  'Semovita / Wheat Flour (1kg)': n('pack', 1000, 360, 12),
  'Instant Noodles (Super Pack)': n('pieces', 120, 450, 9),
  'Agege / Sliced Bread (Loaf)': n('pieces', 600, 270, 9),
  'Ogi / Akamu (Fresh Pap Wrap)': n('sachet', 200, 165, 1.5),
  'Fresh Tomatoes': n('paint rubber', 4000, 18, 0.9),
  'Tatashe & Rodo (Pepper Mix)': n('heap', 300, 30, 1),
  'Red Onions': n('heap', 500, 40, 1.1),
  'Ugu (Fluted Pumpkin Leaves)': n('bunch', 300, 30, 3.5),
  'Fresh Okro': n('heap', 300, 33, 1.9),
  'Egusi (Ground Melon Seeds)': n('cups', 120, 560, 28),
  'Red Palm Oil (75cl Bottle)': n('bottle', 680, 884, 0),
  'Groundnut / Vegetable Oil (75cl)': n('bottle', 690, 884, 0),
  'Eggs (Fresh Poultry)': n('pieces', 50, 143, 12.6),
  'Titus / Mackerel Fish': n('pieces', 450, 205, 19),
  'Panla / Hake Fish (Budget)': n('pieces', 333, 90, 18),
  'Chicken (Frozen Cuts)': n('kg', 1000, 190, 18),
  'Ground Crayfish': n('cups', 60, 330, 60),
  'Seasoning Cubes & Salt Pack': n('sachet', 10, 100, 5),
  'Tomato Paste (70g Sachet)': n('sachet', 70, 82, 4.3),
  'Roasted Groundnut & Milk Sachet': n('sachet', 60, 560, 25),
  'Sweet Oranges': n('heap', 650, 47, 0.9),
  'Watermelon Slice': n('pieces', 300, 30, 0.6),
  // Starter catalogue: swallows, grains and tubers
  'Amala Flour (Elubo Isu)': n('derica', 600, 340, 3),
  'Poundo Yam Flour (1kg)': n('pack', 1000, 360, 4),
  'Fufu / Akpu (Wet Wrap)': n('pieces', 400, 160, 1),
  'Starch (Usi)': n('cups', 200, 350, 0.2),
  'Ofada Rice (Local)': n('derica', 800, 355, 7.5),
  'Black-Eyed Beans (Drum)': n('derica', 800, 340, 23),
  'Fresh Maize (Cob)': n('pieces', 150, 96, 3.4),
  'Maize Flour (Garin Masara)': n('derica', 650, 360, 8),
  'Cocoyam (Ede / Ede Ofe)': n('heap', 1000, 112, 1.5),
  'Sweet Potatoes': n('heap', 1500, 86, 1.6),
  'Irish Potatoes': n('heap', 1500, 77, 2),
  'Unripe Plantain': n('bunch', 1000, 120, 1.2),
  'Oats (500g Pack)': n('pack', 500, 380, 13),
  'Custard Powder (400g)': n('pack', 400, 355, 0.5),
  'Abacha (Dried Cassava Shreds)': n('cups', 150, 340, 1.5),
  'Millet (Gero / Hura)': n('derica', 700, 378, 11),
  // Leaves and vegetables
  'Efo Shoko / Tete (Spinach)': n('bunch', 300, 23, 2.5),
  'Bitterleaf (Washed)': n('bunch', 150, 40, 4),
  'Oha Leaves': n('bunch', 100, 40, 3),
  'Afang / Okazi Leaves (Sliced)': n('bunch', 100, 60, 5),
  'Waterleaf': n('bunch', 500, 20, 2),
  'Ewedu (Jute Leaves)': n('bunch', 300, 35, 4.5),
  'Scent Leaf (Nchanwu / Efirin)': n('bunch', 50, 25, 3),
  'Garden Egg': n('heap', 400, 25, 1),
  'Cabbage': n('pieces', 1000, 25, 1.3),
  'Carrots': n('heap', 500, 41, 0.9),
  'Green Beans': n('heap', 300, 31, 1.8),
  'Kuka (Baobab Leaf Powder)': n('cups', 60, 280, 13),
  'Pumpkin (Kabewa)': n('pieces', 1500, 26, 1),
  // Soup bases and seasonings
  'Ogbono (Ground)': n('cups', 120, 640, 8),
  'Palm Fruit Concentrate (Banga Tin)': n('tin', 400, 380, 3),
  'Locust Beans (Iru / Dawadawa)': n('pieces', 50, 250, 18),
  'Pepper Soup Spice (Sachet)': n('sachet', 10, 300, 10),
  'Ginger & Garlic': n('heap', 200, 100, 3),
  'Curry & Thyme (Sachets)': n('sachet', 5, 300, 10),
  'Sugar (500g Pack)': n('pack', 500, 400, 0),
  'Tea Bags (Lipton, 25-Pack)': n('pack', 50, 0, 0),
  // Fruits
  'Bananas (Hand)': n('bunch', 1000, 89, 1.1),
  'Pawpaw': n('pieces', 1200, 43, 0.5),
  'Pineapple': n('pieces', 1000, 50, 0.5),
  'Mango (Seasonal)': n('heap', 800, 60, 0.8),
  'Coconut': n('pieces', 400, 354, 3.3),
  // Proteins (meat and fish weighed with bone, so values are per 100 g bought)
  'Beef (With Bone)': n('kg', 1000, 180, 17),
  'Goat Meat': n('kg', 1000, 90, 16),
  'Ponmo (Cow Skin)': n('pieces', 100, 150, 32),
  'Stockfish (Okporoko)': n('pieces', 50, 350, 78),
  'Smoked Catfish (Dried)': n('pieces', 150, 350, 60),
  'Fresh Catfish': n('kg', 1000, 95, 15),
  'Periwinkle (Shelled)': n('cups', 150, 80, 15),
  'Sardines (Tin)': n('tin', 125, 210, 25),
  'Evaporated Milk (Small Tin)': n('tin', 160, 135, 6.8),
  'Wara (Local Soft Cheese)': n('pieces', 150, 160, 13),
  'Groundnut (Raw, Shelled)': n('cups', 150, 567, 26),
};

/** Units of a food, in its reference unit: how many reference units one `unit` holds. */
function toReferenceUnits(itemName: string, qty: number, unit: string, ref: FoodNutrition): number | null {
  if (unit === ref.unit) return qty;
  const food = FOOD_CATALOG.find((f) => f.name === itemName);
  const mult = food?.unitMultipliers;
  if (!food || !mult) return null;
  // Multipliers count the food's default units in one of `unit`.
  const perUnit = unit === food.defaultUnit ? 1 : mult[unit];
  const perRef = ref.unit === food.defaultUnit ? 1 : mult[ref.unit];
  if (!perUnit || !perRef) return null;
  return (qty * perUnit) / perRef;
}

export interface MealNutritionEstimate {
  /** Calories per serving, rounded to the nearest 10. */
  kcal: number;
  /** Protein per serving, in whole grams. */
  protein: number;
}

/**
 * Estimated calories and protein for one serving of a recipe (with the meal's
 * protein portions already applied, as recipeForMeal returns it). Returns null
 * when any ingredient has no nutrition figure or no way to convert its unit,
 * so a half-known estimate is never shown.
 */
export function estimateServingNutrition(
  template: Pick<MealTemplate, 'ingredients' | 'baseServings'> | undefined
): MealNutritionEstimate | null {
  if (!template || template.ingredients.length === 0) return null;
  const servings = Math.max(1, template.baseServings);
  let kcal = 0;
  let protein = 0;
  for (const ing of template.ingredients as MealIngredientSpec[]) {
    const ref = FOOD_NUTRITION[ing.itemName];
    if (!ref) return null;
    const refQty = toReferenceUnits(ing.itemName, ing.baseQty, ing.unit, ref);
    if (refQty === null || !Number.isFinite(refQty)) return null;
    const grams = (refQty * ref.grams) / servings;
    kcal += (grams * ref.kcal) / 100;
    protein += (grams * ref.protein) / 100;
  }
  if (kcal <= 0) return null;
  return { kcal: Math.round(kcal / 10) * 10, protein: Math.round(protein) };
}

/** "About 640 kcal · 25 g protein" */
export function formatNutrition(est: MealNutritionEstimate): string {
  return `About ${est.kcal.toLocaleString('en-NG')} kcal · ${est.protein} g protein`;
}
