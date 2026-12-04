import { FOOD_CATALOG, SAMPLE_MARKET_PRICES } from '../data/nigerianCatalog.js';
import type { DietType, FoodCatalogItem, GroceryItem, MarketPrice, MealTemplate, PlannedMeal } from '../types/chowkart';
import { checkFoodSafety } from './dietarySafety.js';
import { lookupItemPrice, roundPracticalQty } from './plannerEngine.js';

/**
 * Balanced eating, the simple way: every day should include
 *  - an ENERGY food (rice, garri, yam, bread…),
 *  - a PROTEIN food (eggs, fish, beans, chicken…), and
 *  - VEGETABLES or FRUIT (ugu, okro, tomatoes, oranges…).
 * This follows the "plate" idea in Nigeria's food-based dietary guidelines.
 * When money is tight we swap to a cheaper food in the SAME group (e.g. chicken
 * → eggs or panla fish), never drop the group.
 */

export type FoodGroup = 'energy' | 'protein' | 'vegetables' | 'fruit' | 'fats';
export type PlateGroup = 'energy' | 'protein' | 'vegFruit';

export const PLATE_LABEL: Record<PlateGroup, string> = {
  energy: 'Energy food',
  protein: 'Protein',
  vegFruit: 'Vegetables or fruit',
};

/** "protein", "energy food and protein", "energy food, protein and vegetables or fruit". */
export function describeMissingGroups(groups: PlateGroup[]): string {
  const labels = groups.map((g) => PLATE_LABEL[g].toLowerCase());
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** Food groups per catalog item. Onions, seasoning and tomato paste only add flavour. */
export const FOOD_GROUPS: Record<string, FoodGroup[]> = {
  'Rice (Local / Long Grain)': ['energy'],
  'Honey Beans (Oloyin)': ['protein', 'energy'],
  'Garri (Ijebu / Yellow)': ['energy'],
  'Yam (Medium Tuber)': ['energy'],
  'Ripe Plantain': ['energy', 'fruit'],
  'Spaghetti (500g Pack)': ['energy'],
  'Semovita / Wheat Flour (1kg)': ['energy'],
  'Instant Noodles (Super Pack)': ['energy'],
  'Agege / Sliced Bread (Loaf)': ['energy'],
  'Ogi / Akamu (Fresh Pap Wrap)': ['energy'],
  'Fresh Tomatoes': ['vegetables'],
  'Tatashe & Rodo (Pepper Mix)': ['vegetables'],
  'Red Onions': [],
  'Ugu (Fluted Pumpkin Leaves)': ['vegetables'],
  'Fresh Okro': ['vegetables'],
  'Egusi (Ground Melon Seeds)': ['protein', 'fats'],
  'Red Palm Oil (75cl Bottle)': ['fats'],
  'Groundnut / Vegetable Oil (75cl)': ['fats'],
  'Eggs (Fresh Poultry)': ['protein'],
  'Titus / Mackerel Fish': ['protein'],
  'Panla / Hake Fish (Budget)': ['protein'],
  'Chicken (Frozen Cuts)': ['protein'],
  'Ground Crayfish': ['protein'],
  'Seasoning Cubes & Salt Pack': [],
  'Tomato Paste (70g Sachet)': [],
  'Roasted Groundnut & Milk Sachet': ['protein', 'fats'],
  'Sweet Oranges / Watermelon Slice': ['fruit'],
};

/** Crayfish is used in small amounts: it adds protein but doesn't make a meal's protein on its own. */
const LIGHT_PROTEIN = new Set(['Ground Crayfish']);

export function groupsOf(
  itemName: string,
  foodGroups: Record<string, FoodGroup[]> = FOOD_GROUPS
): FoodGroup[] {
  return foodGroups[itemName] || [];
}

/** Which plate groups a meal covers. */
export function mealPlate(
  ingredients: string[],
  foodGroups: Record<string, FoodGroup[]> = FOOD_GROUPS
): Set<PlateGroup> {
  const plate = new Set<PlateGroup>();
  for (const name of ingredients) {
    const g = groupsOf(name, foodGroups);
    if (g.includes('energy')) plate.add('energy');
    if (g.includes('protein') && !LIGHT_PROTEIN.has(name)) plate.add('protein');
    if (g.includes('vegetables') || g.includes('fruit')) plate.add('vegFruit');
  }
  return plate;
}

export interface DayBalance {
  dayIndex: number;
  dayLabel: string;
  covered: PlateGroup[];
  missing: PlateGroup[];
  balanced: boolean;
}

const ALL_GROUPS: PlateGroup[] = ['energy', 'protein', 'vegFruit'];

/** Check each planned day for energy, protein and vegetables/fruit. */
export function planBalance(
  meals: Pick<PlannedMeal, 'dayIndex' | 'dayLabel' | 'ingredients'>[],
  foodGroups: Record<string, FoodGroup[]> = FOOD_GROUPS
): DayBalance[] {
  const days = new Map<number, { label: string; plate: Set<PlateGroup> }>();
  for (const m of meals) {
    const d = days.get(m.dayIndex) || { label: m.dayLabel, plate: new Set<PlateGroup>() };
    for (const g of mealPlate(m.ingredients, foodGroups)) d.plate.add(g);
    days.set(m.dayIndex, d);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a - b)
    .map(([dayIndex, d]) => {
      const missing = ALL_GROUPS.filter((g) => !d.plate.has(g));
      return { dayIndex, dayLabel: d.label, covered: ALL_GROUPS.filter((g) => d.plate.has(g)), missing, balanced: missing.length === 0 };
    });
}

// ── Affordable alternatives ───────────────────────────────────────────────

/**
 * A normal adult portion of each food that can stand in for another in its
 * group (main proteins, vegetables, fruit), used to compare value for money.
 * Egusi and groundnut count towards a balanced plate but aren't offered as
 * swaps: they're soup bases and snacks, not a main protein.
 */
const PORTION: Record<string, { qty: number; unit: string; label: string }> = {
  'Eggs (Fresh Poultry)': { qty: 2, unit: 'pieces', label: '2 eggs' },
  'Titus / Mackerel Fish': { qty: 0.5, unit: 'pieces', label: '½ titus fish' },
  'Panla / Hake Fish (Budget)': { qty: 0.5, unit: 'pieces', label: '½ panla fish' },
  'Chicken (Frozen Cuts)': { qty: 0.2, unit: 'kg', label: '200 g chicken' },
  'Honey Beans (Oloyin)': { qty: 0.35, unit: 'derica', label: 'a plate of beans (⅓ derica)' },
  'Ugu (Fluted Pumpkin Leaves)': { qty: 0.25, unit: 'bunch', label: '¼ bunch ugu' },
  'Fresh Okro': { qty: 0.25, unit: 'heap', label: '¼ heap okro' },
  'Fresh Tomatoes': { qty: 0.1, unit: 'paint rubber', label: 'a few tomatoes' },
  'Tatashe & Rodo (Pepper Mix)': { qty: 0.25, unit: 'heap', label: '¼ heap pepper mix' },
  'Sweet Oranges / Watermelon Slice': { qty: 0.25, unit: 'heap', label: '2 oranges' },
  'Ripe Plantain': { qty: 0.2, unit: 'bunch', label: '1 plantain' },
};

/** Affordable staple energy portions for days missing an energy food. */
const ENERGY_PORTION: Record<string, { qty: number; unit: string; label: string }> = {
  'Garri (Ijebu / Yellow)': { qty: 0.25, unit: 'derica', label: '¼ derica garri' },
  'Rice (Local / Long Grain)': { qty: 0.25, unit: 'derica', label: '¼ derica rice' },
  'Ogi / Akamu (Fresh Pap Wrap)': { qty: 1, unit: 'sachet', label: '1 wrap pap (ogi)' },
  'Agege / Sliced Bread (Loaf)': { qty: 0.25, unit: 'pieces', label: 'a few slices of bread' },
  'Yam (Medium Tuber)': { qty: 0.25, unit: 'tuber', label: '¼ tuber yam' },
  'Spaghetti (500g Pack)': { qty: 0.35, unit: 'pack', label: 'a portion of spaghetti' },
};

export interface PortionCost {
  itemName: string;
  group: PlateGroup;
  portion: string;
  /** Mid-range price of one portion at the user's market. */
  costPerPortion: number;
}

/** Can this person eat this food? (diet, allergies, dislikes) */
export function foodAllowed(
  itemName: string,
  dietType: DietType,
  allergies: string[],
  dislikes: string[],
  extraFoods?: readonly FoodCatalogItem[]
): boolean {
  return checkFoodSafety(itemName, { dietType, allergies, dislikes }, extraFoods).safe;
}

/** Energy foods, proteins and vegetables/fruit the person can eat, cheapest portion first, at their market. */
export function affordableChoices(
  marketId: string,
  dietType: DietType,
  allergies: string[],
  dislikes: string[],
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): PortionCost[] {
  const out: PortionCost[] = [];
  const pushChoice = (itemName: string, p: { qty: number; unit: string; label: string }, group: PlateGroup) => {
    if (!foodAllowed(itemName, dietType, allergies, dislikes)) return;
    const price = lookupItemPrice(itemName, marketId, p.unit, allPrices);
    const mid = (price.unitPriceMin + price.unitPriceMax) / 2;
    out.push({ itemName, group, portion: p.label, costPerPortion: Math.round((mid * p.qty) / 10) * 10 });
  };
  for (const [itemName, p] of Object.entries(PORTION)) {
    const groups = groupsOf(itemName);
    const group = groups.includes('protein') ? 'protein' : groups.includes('vegetables') || groups.includes('fruit') ? 'vegFruit' : null;
    if (!group) continue;
    pushChoice(itemName, p, group);
  }
  for (const [itemName, p] of Object.entries(ENERGY_PORTION)) {
    pushChoice(itemName, p, 'energy');
  }
  return out.sort((a, b) => a.costPerPortion - b.costPerPortion);
}

/** Tomatoes and pepper go into the pot as the base of a stew, so they are never swapped for a side vegetable. */
const COOKING_BASES = new Set(['Fresh Tomatoes', 'Tatashe & Rodo (Pepper Mix)']);

/** What a food may be swapped with: protein for protein, fruit for fruit, side vegetable for side vegetable. */
function swapKind(itemName: string): 'protein' | 'fruit' | 'veg' | null {
  if (COOKING_BASES.has(itemName)) return null;
  const groups = groupsOf(itemName);
  if (groups.includes('protein')) return 'protein';
  if (groups.includes('energy')) return null;
  if (groups.includes('fruit')) return 'fruit';
  return groups.includes('vegetables') ? 'veg' : null;
}

export interface SwapSuggestion {
  fromItem: string;
  toItem: string;
  group: 'protein' | 'vegFruit';
  /** Same number of portions, in the new food's unit. */
  quantity: number;
  unit: string;
  unitPriceMin: number;
  unitPriceMax: number;
  saveMin: number;
  saveMax: number;
  why: string;
}

/**
 * For each pricey protein, fruit or side vegetable on a grocery list, the
 * cheapest food of the same kind that gives the same number of portions and saves money.
 */
export function cheaperSwaps(
  items: Pick<GroceryItem, 'name' | 'quantity' | 'unit' | 'lineTotalMin' | 'lineTotalMax' | 'isPurchased'>[],
  marketId: string,
  dietType: DietType,
  allergies: string[],
  dislikes: string[],
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES
): SwapSuggestion[] {
  const choices = affordableChoices(marketId, dietType, allergies, dislikes, allPrices);
  const onList = new Set(items.map((i) => i.name));
  const out: SwapSuggestion[] = [];

  for (const item of items) {
    if (item.isPurchased) continue;
    const from = PORTION[item.name];
    const kind = swapKind(item.name);
    if (!from || !kind || item.unit !== from.unit) continue;
    const group = kind === 'protein' ? 'protein' : 'vegFruit';
    const portions = item.quantity / from.qty;
    const currentPerPortion = (item.lineTotalMin + item.lineTotalMax) / 2 / Math.max(portions, 0.01);

    const best = choices.find(
      (c) => swapKind(c.itemName) === kind && c.itemName !== item.name && !onList.has(c.itemName) && c.costPerPortion < currentPerPortion * 0.8
    );
    if (!best) continue;
    const to = PORTION[best.itemName];
    const qtyRaw = portions * to.qty;
    const quantity = roundPracticalQty(qtyRaw, to.unit);
    const price = lookupItemPrice(best.itemName, marketId, to.unit, allPrices);
    const newMin = Math.round(quantity * price.unitPriceMin);
    const newMax = Math.round(quantity * price.unitPriceMax);
    const saveMin = Math.max(0, item.lineTotalMin - newMin);
    const saveMax = Math.max(0, item.lineTotalMax - newMax);
    if (saveMax < 300) continue;
    out.push({
      fromItem: item.name,
      toItem: best.itemName,
      group,
      quantity,
      unit: to.unit,
      unitPriceMin: price.unitPriceMin,
      unitPriceMax: price.unitPriceMax,
      saveMin,
      saveMax,
      why: `Same number of ${kind === 'veg' ? 'vegetable' : kind} portions (${Math.round(portions)}) for less money.`,
    });
  }
  return out.sort((a, b) => b.saveMax - a.saveMax);
}
