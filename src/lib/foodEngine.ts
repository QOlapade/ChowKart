/**
 * The food engine: builds a varied Nigerian timetable for the whole period,
 * then sizes the meat and fish to the budget.
 *
 * Rules (see the "ChowKart food intelligence engine spec"):
 *  - Breakfast is light (bread and egg, akara and pap, oats, yam and egg…),
 *    never a rice, spaghetti or swallow main.
 *  - Every lunch and dinner has meat or fish. A dish without any gets a side
 *    (chicken, beef or fish), unless the person's diet rules meat or fish out.
 *  - No main dish twice within 7 days; at most 4 times in 30 days.
 *  - Proteins, staples, swallows and soups rotate.
 *  - A tighter budget shrinks the meat portion (150 g down to 50 g a person)
 *    before cheaper dishes and cheaper cuts (ponmo, panla) are used.
 *  - The list aims for 85 to 95% of the budget at the top of the price range.
 *  - Kitchen stock comes off the list, and the money it saves goes back into
 *    the plan: bigger meat portions first, then better dishes (Quadri, 5 Dec).
 *
 * Returns null when even the cheapest version does not fit; the caller then
 * plans fewer days with the engine and says what the full period needs.
 */

import type { GroceryItem, MarketPrice, MealPeriod, MealTemplate, PlannedMeal } from '../types/chowkart';
import { checkFoodSafety, type SafetyProfile } from './dietarySafety.js';
import { isLimitedDish } from './healthConditions.js';
import { annotateStockPantry, appendLogistics, type RelaxedRule } from './listFirst.js';
import { mealFamily, mealProtein, type MealFamily } from './mealFamily.js';
import { mealPlate } from './nutrition.js';
import { isRecipeEligibleForPlanning } from './recipeQuality.js';
import { inferMealSuitability, mealSuitabilityAdjustment } from './fuzzyMealSuitability.js';
import { findBestMarketPrice } from './marketPrices.js';
import { isLeftover, leftoverSourceId, makeLeftover, potFriendly, potTag } from './potMode.js';
import { mainMealsPlural, mainMealsSingular, wantedMealPeriods } from './mealPeriods.js';
import { isPortionTag, portionTag, type PortionOverride } from './mealPortions.js';
import {
  buildGroceryFromMeals,
  fitsSlot,
  householdServings,
  isSwallowMeal,
  lookupItemPrice,
  mealFieldsFromTemplate,
  recalculateGroceryTotals,
  type GeneratedPlanResult,
  type PlannerInput,
} from './plannerEngine.js';

export const MIN_PORTION_GRAMS = 50;
/** A usual piece of meat or fish per person at lunch or dinner. */
export const NORMAL_PORTION_GRAMS = 100;

/**
 * Tells the user when meat and fish portions were cut below a usual piece to fit
 * the budget, so a small amount of chicken on the list isn't a surprise.
 */
export function portionNote(grams: number, mainsWithMeat: number): string | null {
  // Within a fifth of a usual piece is close enough not to mention.
  if (mainsWithMeat <= 0 || grams >= NORMAL_PORTION_GRAMS * 0.8) return null;
  const shown = Math.max(MIN_PORTION_GRAMS, Math.round(grams / 5) * 5);
  return `Meat and fish portions are about ${shown} g per person, smaller than the usual ${NORMAL_PORTION_GRAMS} g, so the list fits the budget.`;
}

function joinNotes(...notes: (string | null | undefined)[]): string | null {
  const kept = notes.filter((n): n is string => Boolean(n));
  return kept.length ? kept.join(' ') : null;
}
export const MAX_PORTION_GRAMS = 150;
/** Share of the budget meant for meat and fish; used for the first portion guess. */
export const PROTEIN_BUDGET_SHARE = 0.4;
export const BUDGET_TARGET_LOW = 0.85;
export const BUDGET_TARGET_HIGH = 0.95;

/** Not realistic for most households (Quadri, 5 Dec). */
const UNREALISTIC = /pancake|\bapple|prawn|shrimp/i;

export type ProteinKind = 'chicken' | 'beef' | 'goat' | 'fish' | 'assorted';

/** Meat and fish that make a main meal, with grams per market unit. Stockfish, crayfish and periwinkle are flavour. */
const MAIN_PROTEINS: Record<string, { kind: ProteinKind; grams: Record<string, number> }> = {
  'Chicken (Frozen Cuts)': { kind: 'chicken', grams: { kg: 1000 } },
  'Beef (With Bone)': { kind: 'beef', grams: { kg: 1000 } },
  'Goat Meat': { kind: 'goat', grams: { kg: 1000 } },
  'Fresh Catfish': { kind: 'fish', grams: { kg: 1000 } },
  'Titus / Mackerel Fish': { kind: 'fish', grams: { pieces: 450 } },
  'Panla / Hake Fish (Budget)': { kind: 'fish', grams: { pieces: 400 } },
  'Smoked Catfish (Dried)': { kind: 'fish', grams: { pieces: 200 } },
  'Ponmo (Cow Skin)': { kind: 'assorted', grams: { pieces: 100 } },
  'Sardines (Tin)': { kind: 'fish', grams: { tin: 125 } },
};

interface SideProtein {
  itemName: string;
  unit: string;
  grams: number;
  kind: ProteinKind;
  label: string;
}

const SIDES: SideProtein[] = [
  { itemName: 'Chicken (Frozen Cuts)', unit: 'kg', grams: 1000, kind: 'chicken', label: 'Chicken' },
  { itemName: 'Beef (With Bone)', unit: 'kg', grams: 1000, kind: 'beef', label: 'Beef' },
  { itemName: 'Titus / Mackerel Fish', unit: 'pieces', grams: 450, kind: 'fish', label: 'Fish' },
];

/** Cheaper cuts used when even 50 g of the usual meat does not fit. */
const CHEAP_SIDES: SideProtein[] = [
  { itemName: 'Ponmo (Cow Skin)', unit: 'pieces', grams: 100, kind: 'assorted', label: 'Ponmo' },
  { itemName: 'Panla / Hake Fish (Budget)', unit: 'pieces', grams: 400, kind: 'fish', label: 'Panla Fish' },
  { itemName: 'Chicken (Frozen Cuts)', unit: 'kg', grams: 1000, kind: 'chicken', label: 'Chicken' },
];

const MAIN_KINDS: ProteinKind[] = ['chicken', 'beef', 'fish', 'assorted', 'goat'];
function inferredMainProtein(itemName: string, unit: string): { kind: ProteinKind; grams: Record<string, number> } | undefined {
  const known = MAIN_PROTEINS[itemName];
  if (known) return known;
  const name = itemName.toLowerCase();
  if (/stockfish|crayfish|periwinkle|seasoning|flavour/.test(name)) return undefined;
  if (!/chicken|turkey|poultry|beef|goat|lamb|pork|meat|catfish|mackerel|titus|fish|hake|panla|sardine|ponmo|cow skin|snail|prawn|shrimp|croaker|tilapia|stockfish/i.test(name)) return undefined;
  const kind: ProteinKind = /chicken|turkey|poultry/.test(name) ? 'chicken'
    : /goat/.test(name) ? 'goat'
    : /fish|catfish|mackerel|titus|hake|panla|sardine|croaker|tilapia|prawn|shrimp/.test(name) ? 'fish'
    : /ponmo|cow skin|assorted/.test(name) ? 'assorted' : 'beef';
  const u = unit.trim().toLowerCase();
  const grams = u === 'kg' ? 1000 : u === 'g' || u === 'gram' || u === 'grams' ? 1
    : /piece|pieces|pc|pcs/.test(u) ? (/ponmo|cow skin/.test(name) ? 100 : kind === 'fish' ? 350 : 250)
    : 0;
  return grams > 0 ? { kind, grams: { [u]: grams } } : undefined;
}


interface OwnProteinLine {
  itemName: string;
  unit: string;
  /** Quantity per serving, in `unit`. */
  qty: number;
  grams: number;
}

interface Dish {
  t: MealTemplate;
  family: MealFamily;
  own: OwnProteinLine[];
  ownGrams: number;
  ownKind: ProteinKind | null;
  /** Top-of-range cost per serving of everything except the dish's own meat and fish. */
  baseCost: number;
  /** Top-of-range ₦ per gram of the dish's own meat and fish. */
  ownPricePerGram: number;
  egg: boolean;
  /** The fruit in a breakfast, so fruits rotate (Quadri's rule 18). */
  fruit: string | null;
  /** Has vegetables or fruit (rule 17). */
  veg: boolean;
  /** Has a protein food (meat, fish, egg, beans, milk or groundnut), as the balance check counts it. */
  protein: boolean;
  /** Rules 10 and 20: rotate cooking methods, not too many fried meals. */
  fried: boolean;
  limited: boolean;
  /** Uses food from the kitchen that should be cooked first. */
  useFirst: boolean;
  bonus: number;
}

interface Slot {
  dayIndex: number;
  period: MealPeriod;
  dish: Dish;
  side: SideProtein | null;
  /** Pot mode: this meal is cooked big enough to cover the next main meal too. */
  pot?: boolean;
  /** Pot mode: this meal is the leftover of an earlier pot. */
  leftoverOf?: Slot;
}

const BREAKFAST_FAMILIES = new Set<MealFamily>(['bread', 'pap', 'yam', 'sweet-potato', 'plantain', 'beans', 'garri', 'other']);
const FRUIT = /banana|orange|pawpaw|pineapple|mango|watermelon/i;

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function unrealistic(t: MealTemplate): boolean {
  return UNREALISTIC.test(t.name) ||
    t.ingredients.some((i) => UNREALISTIC.test(i.itemName)) ||
    !isRecipeEligibleForPlanning(t);
}

function analyse(
  t: MealTemplate,
  input: PlannerInput,
  allPrices: MarketPrice[],
  preferCuisines: Set<string>,
  useFirst: Set<string>
): Dish {
  const base = Math.max(1, t.baseServings);
  // Pantry staples and kitchen stock count as free when choosing dishes, so the plan cooks what is
  // already at home (the list still buys anything the stock runs short of).
  const pantry = new Set([
    ...input.pantryItems.map((p) => p.toLowerCase()),
    
  ]);
  const own: OwnProteinLine[] = [];
  let baseCost = 0;
  let ownCost = 0;
  for (const ing of t.ingredients) {
    const qty = ing.baseQty / base;
    const meta = inferredMainProtein(ing.itemName, ing.unit);
    const gramsPerUnit = meta?.grams[ing.unit.trim().toLowerCase()];
    const price = pantry.has(ing.itemName.toLowerCase())
      ? 0
      : lookupItemPrice(ing.itemName, input.marketId, ing.unit, allPrices).unitPriceMax;
    if (meta && gramsPerUnit) {
      own.push({ itemName: ing.itemName, unit: ing.unit, qty, grams: qty * gramsPerUnit });
      ownCost += qty * price;
    } else {
      baseCost += qty * price;
    }
  }
  const ownGrams = own.reduce((s, l) => s + l.grams, 0);
  const biggest = [...own].sort((a, b) => b.grams - a.grams)[0];
  const names = t.ingredients.map((i) => i.itemName);
  const wantQuick = input.cookingStyle === 'quick' || input.focusMode === 'quick_student';
  return {
    t,
    family: mealFamily(t),
    own,
    ownGrams,
    ownKind: biggest ? (inferredMainProtein(biggest.itemName, biggest.unit)?.kind ?? 'assorted') : null,
    baseCost,
    ownPricePerGram: ownGrams > 0 ? ownCost / ownGrams : 0,
    egg: names.some((n) => /^eggs\b/i.test(n)),
    fruit: names.find((n) => FRUIT.test(n)) ?? null,
    veg: mealPlate(names).has('vegFruit'),
    protein: ownGrams > 0 || mealPlate(names).has('protein'),
    fried: /fried|fry|dodo|akara|kosai|dan wake|chips/i.test(t.name),
    limited: isLimitedDish(t, input.healthConditions),
    useFirst: names.some((n) => useFirst.has(n)),
    bonus:
      (wantQuick ? ((t.prepMinutes ?? 35) <= 25 ? 12 : -5) : 0) +
      (input.cookingStyle === 'batch' ? (potFriendly(t, mealFamily(t)) ? 4 : -3) + (t.batchFriendly ? 2 : 0) : 0) +
      (t.ownRecipe ? 3 : 0) +
      (t.cuisine && preferCuisines.has(t.cuisine) ? 4.5 : 0) +
      (names.some((n) => useFirst.has(n)) ? 2 : 0),
  };
}

function fuzzyAdjustment(dish: Dish, costZ: number, useCount: number, repeatedFamily: boolean, preferred: boolean, budgetPriority = false): number {
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  const prep = dish.t.prepMinutes;
  const result = inferMealSuitability({
    nutritionFit: 30 + (dish.protein ? 40 : 0) + (dish.veg ? 30 : 0),
    budgetFit: clamp(50 - costZ * 25),
    varietyFit: clamp(100 - useCount * 28 - (repeatedFamily ? 20 : 0)),
    preferenceFit: preferred ? 90 : dish.t.ownRecipe ? 70 : 50,
    convenienceFit: prep == null ? 50 : clamp(100 - Math.max(0, prep - 15) * 1.5),
  });
  const adjustment = mealSuitabilityAdjustment(result.score);
  // During a budget-first pass, fuzzy suitability may penalise a costly option,
  // but must never add a positive bonus that can displace a cheaper meal.
  return budgetPriority ? Math.min(0, adjustment) : adjustment;
}

function sidePricePerGram(side: SideProtein, input: PlannerInput, allPrices: MarketPrice[]): number {
  return lookupItemPrice(side.itemName, input.marketId, side.unit, allPrices).unitPriceMax / side.grams;
}

function allowedSides(list: SideProtein[], input: PlannerInput, allPrices: MarketPrice[]): SideProtein[] {
  const safety: SafetyProfile = {
    dietType: input.dietType,
    allergies: input.allergies,
    dislikes: input.dislikes,
    healthConditions: input.healthConditions,
  };
  return list.filter(
    (s) =>
      findBestMarketPrice(s.itemName, input.marketId, s.unit, allPrices) !== null &&
      checkFoodSafety(s.itemName, safety).safe &&
      !(input.dietType === 'vegetarian' || input.dietType === 'vegan') &&
      !(input.dietType === 'pescatarian' && s.kind !== 'fish')
  );
}

interface PickOptions {
  /** -4 (cheapest dishes) … +4 (richest dishes). */
  tilt: number;
  sides: SideProtein[];
  portionGuess: number;
  /** 0: no main dish twice in 7 days, 4 times a month at most. 1 and 2 loosen this for tight budgets. */
  varietyLevel: 0 | 1 | 2 | 3;
  /** Share of side-protein mains that get their side; below 1 only when meat in every main does not fit. */
  meatShare: number;
}

/** A household with children, or three or more adults, cooks family meals. */
export function isFamilyHousehold(input: Pick<PlannerInput, 'householdAdults' | 'householdChildren'>): boolean {
  return (input.householdChildren || 0) > 0 || (input.householdAdults || 0) >= 3;
}

/** Family households: soup and swallow lunches each week (Funke's Rivers family week had none). */
export const FAMILY_SWALLOWS_PER_WEEK = 3;
/** With home cuisines picked: about one main a day from them. */
export const HOME_DISHES_PER_WEEK = 7;

const VARIETY = [
  { window: 7, perWeek: 1 },
  { window: 5, perWeek: 1.5 },
  { window: 3, perWeek: 1.6 },
  { window: 2, perWeek: 3.5 },
] as const;

function pickTimetable(
  days: number,
  breakfasts: Dish[],
  mains: Dish[],
  opts: PickOptions,
  input: PlannerInput,
  allPrices: MarketPrice[],
  rand: () => number
): { slots: Slot[]; relaxed: RelaxedRule[] } {
  const slots: Slot[] = [];
  const relaxed = new Set<RelaxedRule['rule']>();
  const wanted = wantedMealPeriods(input.mealPeriods);
  const mainPeriods = (['Lunch', 'Dinner'] as const).filter((p) => wanted.includes(p));
  // The last main meal of the day is the last chance for protein.
  const lastMain = mainPeriods[mainPeriods.length - 1];
  const familyMeals = isFamilyHousehold(input);
  const homeCuisines = new Set(input.preferCuisines ?? []);
  const isHomeDish = (d: Dish) => Boolean(d.t.cuisine && homeCuisines.has(d.t.cuisine));
  // How far a weekly target is behind at this day (counted over the last 7 days).
  const behind = (day: number, perWeek: number, count: (s: Slot) => boolean) => {
    const week = slots.filter((s) => day - s.dayIndex < 7 && count(s)).length;
    return week < Math.ceil((perWeek * Math.min(7, day + 1)) / 7);
  };
  const potMode = input.cookingStyle === 'batch';
  const uses = new Map<string, number>();
  const lastDay = new Map<string, number>();
  const kindUses = new Map<ProteinKind, number>(MAIN_KINDS.map((k) => [k, 0]));
  let limitedUses = 0;

  const variety = VARIETY[opts.varietyLevel];
  const weeksWorth = (days / 7) * variety.perWeek;
  // A hard monthly ceiling applies at every budget level. Budget pressure may
  // relax spacing and cuisine mix, but it must not allow one main recipe to
  // dominate the month.
  const maxMainUses = Math.max(1, Math.ceil((days * 7) / 30));
  const maxBreakfastUses = Math.min(6, Math.max(1, Math.ceil(days / 5)));

  const sidePrice = new Map(opts.sides.map((s) => [s.itemName, sidePricePerGram(s, input, allPrices)]));
  const mainCost = (d: Dish, side: SideProtein | null) =>
    d.baseCost +
    (d.ownGrams > 0 ? d.ownPricePerGram * opts.portionGuess : side ? (sidePrice.get(side.itemName) || 0) * opts.portionGuess : 0);
  const costs = mains.map((d) => mainCost(d, d.ownGrams > 0 ? null : opts.sides[0] ?? null));
  const mean = costs.reduce((s, c) => s + c, 0) / Math.max(1, costs.length);
  const sd = Math.sqrt(costs.reduce((s, c) => s + (c - mean) ** 2, 0) / Math.max(1, costs.length)) || 1;
  const bCosts = breakfasts.map((d) => d.baseCost + d.ownPricePerGram * d.ownGrams);
  const bMean = bCosts.reduce((s, c) => s + c, 0) / Math.max(1, bCosts.length);
  const bSd = Math.sqrt(bCosts.reduce((s, c) => s + (c - bMean) ** 2, 0) / Math.max(1, bCosts.length)) || 1;

  let sideSlots = 0;
  const sideDue = () => Math.floor((sideSlots + 1) * opts.meatShare + 1e-9) > Math.floor(sideSlots * opts.meatShare + 1e-9);
  const chooseSide = (d: Dish, avoidKind: ProteinKind | null, needProtein = false): SideProtein | null => {
    if (d.ownGrams > 0 || opts.sides.length === 0) return null;
    // When meat cannot go in every main, a day with no other protein gets it first.
    if (opts.meatShare < 1 && !needProtein && !sideDue()) return null;
    const ranked = [...opts.sides].sort(
      (a, b) =>
        (kindUses.get(a.kind) || 0) + (a.kind === avoidKind ? 2 : 0) -
          ((kindUses.get(b.kind) || 0) + (b.kind === avoidKind ? 2 : 0)) ||
        rand() - 0.5
    );
    return ranked[0];
  };

  const recentlyUsed = (d: Dish, day: number, window: number) => {
    const last = lastDay.get(d.t.id);
    return last !== undefined && day - last < window;
  };

  for (let day = 0; day < days; day += 1) {
    // Breakfast
    const recentBreakfasts = slots.filter((s) => s.period === 'Breakfast' && day - s.dayIndex < 7);
    const eggBreakfasts = recentBreakfasts.filter((s) => s.dish.egg).length;
    const fruitBreakfasts = recentBreakfasts.filter((s) => s.dish.fruit).length;
    const lastFruit = [...slots].reverse().find((s) => s.period === 'Breakfast' && s.dish.fruit)?.dish.fruit ?? null;
    const breakfastTiers: Array<(d: Dish) => boolean> = [
      (d) => !recentlyUsed(d, day, 5) && (uses.get(d.t.id) || 0) < maxBreakfastUses && !(d.egg && eggBreakfasts >= 3),
      (d) => !recentlyUsed(d, day, 4) && !(d.egg && eggBreakfasts >= 3),
      (d) => !recentlyUsed(d, day, 2) && !(d.egg && eggBreakfasts >= 4),
      (d) => !recentlyUsed(d, day, 1),
      () => true,
    ];
    let bPool: Dish[] = [];
    for (const [i, ok] of (wanted.includes('Breakfast') ? breakfastTiers : []).entries()) {
      bPool = breakfasts.filter(ok);
      if (bPool.length) {
        // Breakfast has a separate, lighter rotation policy. Do not report its
        // fallback as a relaxed lunch/dinner main-recipe constraint.
        break;
      }
    }
    if (bPool.length) {
      const prevB = slots.filter((s) => s.period === 'Breakfast').slice(-2).map((s) => s.dish.family);
      const scored = bPool.map((d, i) => {
        const z = (bCosts[breakfasts.indexOf(d)] - bMean) / bSd;
        const streak = prevB.length === 2 && prevB.every((f) => f === d.family) ? 4 : prevB[1] === d.family ? 1 : 0;
        const score =
          -streak +
          rand() * 1.2 +
          d.bonus +
          (d.fruit && fruitBreakfasts < 3 ? (d.fruit === lastFruit ? 0.5 : 1.5) : 0) -
          (uses.get(d.t.id) || 0) * 0.7 +
          (d.useFirst && !(uses.get(d.t.id) || 0) && day <= 1 ? 12 : 0) +
          Math.min(0, opts.tilt) * 1.2 * z +
          fuzzyAdjustment(d, z, uses.get(d.t.id) || 0, prevB.includes(d.family), Boolean(d.t.cuisine && homeCuisines.has(d.t.cuisine)), opts.tilt < 0);
        return { d, score, i };
      });
      scored.sort((a, b) => b.score - a.score || a.i - b.i);
      const d = scored[0].d;
      slots.push({ dayIndex: day, period: 'Breakfast', dish: d, side: null });
      uses.set(d.t.id, (uses.get(d.t.id) || 0) + 1);
      lastDay.set(d.t.id, day);
    }

    // Lunch, then dinner
    const breakfastSlot = slots.find((s) => s.dayIndex === day && s.period === 'Breakfast');
    const breakfastFamily = breakfastSlot?.dish.family ?? null;
    let dayHasProtein = Boolean(breakfastSlot?.dish.protein);
    let todayFamily: MealFamily | null = null;
    let todayKind: ProteinKind | null = null;
    let todaySwallow = false;
    let todayFried = false;
    const yesterdayFried = slots.some((s) => s.dayIndex === day - 1 && s.period !== 'Breakfast' && s.dish.fried);
    for (const period of mainPeriods) {
      // Pot mode: yesterday's pot for this meal covers it today, so cook days and rest days alternate.
      const pot = potMode ? slots.find((s) => s.dayIndex === day - 1 && s.period === period && s.pot) : undefined;
      if (pot) {
        const kind = pot.dish.ownKind ?? pot.side?.kind ?? null;
        slots.push({ dayIndex: day, period, dish: pot.dish, side: pot.side, leftoverOf: pot });
        if (kind) kindUses.set(kind, (kindUses.get(kind) || 0) + 1);
        todayFamily = pot.dish.family;
        todayKind = kind;
        dayHasProtein = dayHasProtein || pot.dish.protein || Boolean(pot.side);
        todaySwallow = todaySwallow || pot.dish.family === 'swallow';
        todayFried = todayFried || pot.dish.fried;
        continue;
      }
      const yesterday = slots.find((s) => s.dayIndex === day - 1 && s.period === period);
      // Hard rules, most important first; each applies only while something still fits.
      const usedToday = new Set(slots.filter((s) => s.dayIndex === day).map((s) => s.dish.t.id));
      const twoBack = slots.find((s) => s.dayIndex === day - 2 && s.period === period);
      const oneBack = slots.find((s) => s.dayIndex === day - 1 && s.period === period);
      const streakFamily = twoBack && oneBack && twoBack.dish.family === oneBack.dish.family ? oneBack.dish.family : null;
      const beansToday = breakfastFamily === 'beans' || todayFamily === 'beans';
      const narrow = (list: Dish[], keep: (d: Dish) => boolean, rule: RelaxedRule['rule'] = 'daily-repeats') => {
        const kept = list.filter(keep);
        if (kept.length) return kept;
        if (list.length) relaxed.add(rule);
        return list;
      };
      let fits = mains.filter((d) => fitsSlot(d.t, period));
      fits = narrow(fits, (d) => !usedToday.has(d.t.id), 'daily-repeats'); // avoid the same dish twice in a day
      fits = narrow(fits, (d) => !(beansToday && d.family === 'beans'), 'daily-repeats'); // one beans meal a day
      fits = narrow(fits, (d) => d.family !== streakFamily, 'staple-protein-runs'); // avoid staple three days running
      fits = narrow(fits, (d) => !todayFamily || d.family !== todayFamily, 'daily-repeats'); // lunch and dinner differ
      const tiers: Array<[(d: Dish) => boolean, RelaxedRule['rule'] | null]> = [
        [
          (d) => !recentlyUsed(d, day, variety.window) && (uses.get(d.t.id) || 0) < maxMainUses && !(d.limited && limitedUses >= 2),
          opts.varietyLevel > 0 ? 'recipe-rotation' : null,
        ],
        [(d) => !recentlyUsed(d, day, 4) && (uses.get(d.t.id) || 0) < maxMainUses, 'recipe-rotation'],
        [(d) => !recentlyUsed(d, day, 1) && (uses.get(d.t.id) || 0) < maxMainUses, 'dish-caps'],
        [(d) => (uses.get(d.t.id) || 0) < maxMainUses, 'dish-caps'],
      ];
      const homeTargetBehind = homeCuisines.size > 0 && behind(
        day,
        HOME_DISHES_PER_WEEK,
        (s) => s.period !== 'Breakfast' && isHomeDish(s.dish)
      );
      const swallowTargetBehind =
        familyMeals &&
        period === 'Lunch' &&
        behind(day, FAMILY_SWALLOWS_PER_WEEK, (s) => s.period === 'Lunch' && isSwallowMeal(s.dish.t));
      // Treat family swallow lunches and selected home cuisine as candidate priorities,
      // not merely small scoring bonuses. When both targets are due, prefer a swallow
      // from the selected cuisine, then another swallow, then a home-cuisine main.
      // Each priority still passes through the same eligibility and repetition tiers.
      const priorityPools: Dish[][] = [];
      if (swallowTargetBehind && homeTargetBehind) {
        priorityPools.push(fits.filter((d) => isHomeDish(d) && isSwallowMeal(d.t)));
      }
      if (swallowTargetBehind) priorityPools.push(fits.filter((d) => isSwallowMeal(d.t)));
      if (homeTargetBehind) priorityPools.push(fits.filter(isHomeDish));
      priorityPools.push(fits);
      const candidateSets = priorityPools.filter((pool) => pool.length > 0);
      let pool: Dish[] = [];
      for (const candidates of candidateSets) {
        for (const [ok, rule] of tiers) {
          pool = candidates.filter(ok);
          if (pool.length) {
            if (rule) relaxed.add(rule);
            break;
          }
        }
        if (pool.length) break;
      }
      if (!pool.length) {
        // A period with no eligible recipe is not a valid plan. Do not silently omit the meal.
        continue;
      }
      const minKind = Math.min(...[...kindUses.values()]);
      const scored = pool.map((d, i) => {
        // Dinner is the last chance for a protein today: a dish without one gets the meat side.
        const needProtein = period === lastMain && !dayHasProtein && !d.protein;
        const side = chooseSide(d, todayKind, needProtein);
        const kind = d.ownKind ?? side?.kind ?? null;
        const z = (mainCost(d, side) - mean) / sd;
        let score = rand() * 1.2 + d.bonus + opts.tilt * 1.5 * z;
        // Food that is about to go off is cooked on the first days.
        if (d.useFirst && !(uses.get(d.t.id) || 0) && day <= 1) score += 12;
        if (d.ownGrams > 0) score += 1;
        if (d.limited) score -= 5;
        if (period === lastMain && !dayHasProtein && (d.protein || side)) score += 3;
        // Family soups and swallows: a family household gets a few each week, home cuisine first.
        if (familyMeals && period === 'Lunch' && isSwallowMeal(d.t) && behind(day, FAMILY_SWALLOWS_PER_WEEK, (s) => s.period === 'Lunch' && isSwallowMeal(s.dish.t)))
          score += isHomeDish(d) ? 5 : 3.5;
        // Keep the selected home cuisine represented even under tight budgets.
        // Cost ranking still chooses the cheapest feasible dish within that cuisine.
        if (homeCuisines.size && isHomeDish(d) && !recentlyUsed(d, day, 7) && behind(day, HOME_DISHES_PER_WEEK, (s) => s.period !== 'Breakfast' && isHomeDish(s.dish))) score += 3;
        // Pot mode: a cook-day pot also feeds tomorrow, so it should keep well.
        if (potMode && day < days - 1) score += potFriendly(d.t, d.family) ? 3 : -3;
        // Spread repeats out rather than cycling the same few dishes every few days.
        const last = lastDay.get(d.t.id);
        if (last !== undefined && day - last <= 4) score -= 2.5 - 0.5 * (day - last - 1);
        if (d.veg) score += 0.8;
        if (d.fried && (todayFried || yesterdayFried)) score -= 1.5;
        if (todayFamily && d.family === todayFamily) score -= 3;
        if (d.family === 'beans' && (breakfastFamily === 'beans' || todayFamily === 'beans')) score -= 4;
        if (yesterday && yesterday.dish.family === d.family) score -= 1;
        const twoAgo = slots.find((s) => s.dayIndex === day - 2 && s.period === period);
        if (yesterday && twoAgo && yesterday.dish.family === d.family && twoAgo.dish.family === d.family) score -= 4;
        if (kind && kind === todayKind) score -= 2;
        if (kind) score -= (opts.varietyLevel >= 2 ? 0.5 : 1.5) * ((kindUses.get(kind) || 0) - minKind);
        if (todaySwallow && d.family === 'swallow') score -= 3;
        score -= (uses.get(d.t.id) || 0) * 0.5;
        score += fuzzyAdjustment(
          d,
          z,
          uses.get(d.t.id) || 0,
          todayFamily === d.family || Boolean(yesterday && yesterday.dish.family === d.family),
          Boolean(d.t.cuisine && homeCuisines.has(d.t.cuisine)),
          opts.tilt < 0
        );
        return { d, side, kind, score, i };
      });
      scored.sort((a, b) => b.score - a.score || a.i - b.i);
      const best = scored[0];
      const cookPot = potMode && day < days - 1 && potFriendly(best.d.t, best.d.family);
      slots.push({ dayIndex: day, period, dish: best.d, side: best.side, ...(cookPot ? { pot: true } : {}) });
      uses.set(best.d.t.id, (uses.get(best.d.t.id) || 0) + 1);
      lastDay.set(best.d.t.id, day);
      if (best.kind) kindUses.set(best.kind, (kindUses.get(best.kind) || 0) + 1);
      if (best.d.limited) limitedUses += 1;
      if (best.d.ownGrams === 0) sideSlots += 1;
      todayFamily = best.d.family;
      todayKind = best.kind;
      dayHasProtein = dayHasProtein || best.d.protein || Boolean(best.side);
      todaySwallow = todaySwallow || best.d.family === 'swallow';
      todayFried = todayFried || best.d.fried;
    }
  }
  return { slots, relaxed: [...relaxed].map((rule) => ({ rule, count: 1 }) as RelaxedRule) };
}

function portionsFor(slot: Slot, grams: number): PortionOverride[] {
  if (slot.period === 'Breakfast') return [];
  if (slot.dish.ownGrams > 0) {
    const scale = grams / slot.dish.ownGrams;
    return slot.dish.own.map((l) => ({ itemName: l.itemName, qty: l.qty * scale, unit: l.unit }));
  }
  if (slot.side) return [{ itemName: slot.side.itemName, qty: grams / slot.side.grams, unit: slot.side.unit }];
  return [];
}

function buildMeals(
  slots: Slot[],
  grams: number,
  input: PlannerInput,
  planId: string,
  dayLabels: string[],
  servings: number,
  allPrices: MarketPrice[]
): PlannedMeal[] {
  const idOf = (slot: Slot) => `meal_${planId}_${slot.dayIndex}_${slot.period.toLowerCase()}`;
  const covered = new Map<Slot, Slot[]>();
  for (const slot of slots) {
    if (slot.leftoverOf) covered.set(slot.leftoverOf, [...(covered.get(slot.leftoverOf) ?? []), slot]);
  }
  const cooked = new Map<Slot, PlannedMeal>();
  const meals = slots.map((slot): PlannedMeal | null => {
    if (slot.leftoverOf) return null;
    const leftovers = covered.get(slot) ?? [];
    const tags = portionsFor(slot, grams).map(portionTag);
    // A pot is cooked for its own meal and every meal it covers.
    const fields = mealFieldsFromTemplate(slot.dish.t, servings * (1 + leftovers.length), input.pantryItems, input.marketId, allPrices, tags);
    const meal: PlannedMeal = {
      id: idOf(slot),
      planId,
      userId: input.userId,
      dayIndex: slot.dayIndex,
      dayLabel: dayLabels[slot.dayIndex] || `Day ${slot.dayIndex + 1}`,
      period: slot.period,
      ...fields,
      name: slot.side ? `${slot.dish.t.name} + ${slot.side.label}` : slot.dish.t.name,
      tags: [...fields.tags, ...leftovers.map((l) => potTag(idOf(l), servings))],
    };
    cooked.set(slot, meal);
    return meal;
  });
  return slots.map((slot, i) => {
    const meal = meals[i];
    if (meal) return meal;
    const source = cooked.get(slot.leftoverOf!)!;
    return makeLeftover(
      source,
      { id: idOf(slot), dayIndex: slot.dayIndex, dayLabel: dayLabels[slot.dayIndex] || `Day ${slot.dayIndex + 1}`, period: slot.period },
      servings
    );
  });
}

function priceList(
  meals: PlannedMeal[],
  input: PlannerInput,
  planId: string,
  templates: Map<string, MealTemplate>,
  allPrices: MarketPrice[],
  stockOnHand: Record<string, number>
): { items: GroceryItem[]; max: number } {
  let items = buildGroceryFromMeals(
    planId,
    input.userId,
    meals,
    templates,
    input.pantryItems,
    input.marketId,
    allPrices,
    [],
    stockOnHand
  );
  if (input.includeLogisticsBuffer) {
    const food = recalculateGroceryTotals(items, input.totalBudget);
    items = appendLogistics(items, planId, input.userId, food.estimatedMinTotal, food.estimatedMaxTotal);
  }
  return { items, max: recalculateGroceryTotals(items, input.totalBudget).estimatedMaxTotal };
}

export type FoodEnginePlan = Omit<GeneratedPlanResult, 'plan' | 'healthNote'> & {
  durationDays: number;
  selectedDays: string[];
  /** Meat or fish per person in each lunch and dinner, in grams. */
  portionGrams: number;
  /** Lunches and dinners with meat or fish (all of them unless the budget is too tight). */
  mainsWithMeat: number;
};

function formatNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

function formatThousands(amount: number): string {
  return `₦${(Math.ceil(amount / 5000) * 5000).toLocaleString('en-NG')}`;
}

export function planWithFoodEngine(
  input: PlannerInput,
  allPrices: MarketPrice[],
  planId: string,
  dayLabels: string[],
  days: number,
  pool: MealTemplate[],
  allTemplates: MealTemplate[],
  /** Filled when the engine returns null: its cheapest plan for these days (no meat sides, loosest variety). */
  info?: { cheapest: number }
): FoodEnginePlan | null {
  if (days < 1 || pool.length === 0) return null;
  const servings = householdServings(input.householdAdults, input.householdChildren, input.householdChildAges);
  const prefer = new Set(input.preferCuisines ?? []);
  const useFirst = new Set(input.useFirst ?? []);
  const usable = pool.filter((t) => !unrealistic(t));
  const dishes = usable.map((t) => analyse(t, input, allPrices, prefer, useFirst));

  let breakfasts = dishes.filter(
    (d) => fitsSlot(d.t, 'Breakfast') && BREAKFAST_FAMILIES.has(d.family) && d.ownGrams <= 60
  );
  if (!breakfasts.length) breakfasts = dishes.filter((d) => fitsSlot(d.t, 'Breakfast'));
  let mains = dishes.filter(
    (d) =>
      (d.t.periods.includes('Lunch') || d.t.periods.includes('Dinner')) &&
      mealProtein(d.t) !== 'egg' &&
      d.family !== 'bread' &&
      d.family !== 'pap'
  );
  if (mains.length < 4) mains = dishes.filter((d) => d.t.periods.includes('Lunch') || d.t.periods.includes('Dinner'));
  const wanted = wantedMealPeriods(input.mealPeriods);
  const mainsPerDay = wanted.filter((p) => p !== 'Breakfast').length;
  if ((wanted.includes('Breakfast') && !breakfasts.length) || (mainsPerDay > 0 && !mains.length)) return null;

  const normalSides = allowedSides(SIDES, input, allPrices);
  const cheapSides = allowedSides(CHEAP_SIDES, input, allPrices);
  const templates = new Map<string, MealTemplate>();
  for (const t of allTemplates) {
    templates.set(t.id, t);
    templates.set(t.name, t);
  }

  const hasMeatOrFish = (meal: PlannedMeal, meals: readonly PlannedMeal[]): boolean => {
    // A leftover has what its pot has.
    if (isLeftover(meal)) {
      const source = meals.find((m) => m.id === leftoverSourceId(meal));
      return source ? hasMeatOrFish(source, meals) : false;
    }
    if (meal.tags.some(isPortionTag)) return true;
    const template = templates.get(meal.recipeId ?? '');
    return template ? ['poultry', 'meat', 'fish'].includes(mealProtein(template)) : false;
  };

  const budget = input.totalBudget;
  // "Stretch my budget" keeps a fifth of the money back.
  const targetHigh = input.focusMode === 'stretch_budget' ? 0.8 : BUDGET_TARGET_HIGH;
  const targetLow = input.focusMode === 'stretch_budget' ? 0.7 : BUDGET_TARGET_LOW;
  const stock = input.stockOnHand || {};
  const seed = hashSeed(planId);
  const tryPlan = (
    tilt: number,
    sides: SideProtein[],
    portionGuess: number,
    varietyLevel: 0 | 1 | 2 | 3,
    meatShare = 1,
    reroll = 0,
    pools: { breakfasts: Dish[]; mains: Dish[] } = { breakfasts, mains },
  ) =>
    pickTimetable(days, pools.breakfasts, pools.mains, { tilt, sides, portionGuess, varietyLevel, meatShare }, input, allPrices, seededRandom(seed + reroll * 7919));
  const costOf = (slots: Slot[], g: number) => {
    const complete = slots.length === days * wanted.length &&
      dayLabels.slice(0, days).every((_, day) => wanted.every((period) =>
        slots.some((slot) => slot.dayIndex === day && slot.period === period)
      ));
    const meals = complete ? buildMeals(slots, g, input, planId, dayLabels, servings, allPrices) : [];
    const priced = priceList(meals, input, planId, templates, allPrices, stock);
    return { g, meals, ...priced, max: complete ? priced.max : Number.POSITIVE_INFINITY };
  };

  let tilt = input.focusMode === 'stretch_budget' ? -1 : 0;
  let varietyLevel: 0 | 1 | 2 | 3 = 0;
  let sides = normalSides;
  let wentDown = false;
  let wentUp = false;
  let minimumSeen = Number.POSITIVE_INFINITY;
  let cheapestVaried = Number.POSITIVE_INFINITY;
  // The last plan that fit while stepping up to richer dishes: if the next step overshoots, use it.
  let lastFit: { meals: PlannedMeal[]; g: number; relaxed: RelaxedRule[]; floor: number } | null = null;
  for (let round = 0; round < 14; round += 1) {
    const portionGuess = sides === normalSides ? 100 : MIN_PORTION_GRAMS;
    const { slots, relaxed } = tryPlan(tilt, sides, portionGuess, varietyLevel);
    const cost = (g: number) => costOf(slots, g);
    const low = cost(MIN_PORTION_GRAMS);
    minimumSeen = Math.min(minimumSeen, low.max);
    if (low.max > budget) {
      if (wentUp) return lastFit ? finish(lastFit.meals, lastFit.g, lastFit.relaxed, lastFit.floor) : null;
      wentDown = true;
      if (tilt > -4) tilt -= 1;
      else if (sides !== cheapSides && cheapSides.length) sides = cheapSides;
      else if (varietyLevel < 3) varietyLevel = (varietyLevel + 1) as 1 | 2 | 3;
      else break;
      continue;
    }
    const high = cost(MAX_PORTION_GRAMS);
    if (high.max <= budget * targetLow && tilt < 4 && !wentDown) {
      wentUp = true;
      lastFit = { meals: high.meals, g: MAX_PORTION_GRAMS, relaxed, floor: low.max };
      tilt += 1;
      continue;
    }
    let best = high.max <= budget * targetHigh ? high : low;
    if (best === low) {
      let lo = MIN_PORTION_GRAMS;
      let hi = MAX_PORTION_GRAMS;
      for (let i = 0; i < 7; i += 1) {
        const mid = Math.round((lo + hi) / 2);
        const c = cost(mid);
        if (c.max <= budget * targetHigh) {
          best = c;
          lo = mid;
        } else {
          hi = mid;
        }
        if (hi - lo <= 2) break;
      }
    }
    return finish(best.meals, best.g, relaxed, low.max);
  }

  // Meat in every main does not fit: give meat to as many mains as fit (50 g each),
  // the rest keep the dish's own beans or egg protein (Quadri's choice, 5 Dec).
  if (wentUp) return lastFit ? finish(lastFit.meals, lastFit.g, lastFit.relaxed, lastFit.floor) : null;
  const cheapest = cheapSides.length ? cheapSides : normalSides;
  // Meat coverage is not monotonic in the share (dish choice shifts with it), so try a grid
  // and keep the plan that fits with the most meat-or-fish mains.
  // Try the normal relaxed variety first, then the loosest; at each, skip the grid when even
  // no-meat does not fit.
  type Fit = { meals: PlannedMeal[]; relaxed: RelaxedRule[]; max: number; withMeat: number };
  let fit = null as Fit | null;
  // Very tight budgets: rotate a small set of cheap dishes that share ingredients, so the
  // list buys fewer different things, rather than repeat the same two or three all month.
  const servingCost = (d: Dish) => d.baseCost + d.ownPricePerGram * Math.min(d.ownGrams, MIN_PORTION_GRAMS);
  const haveAlready = new Set([
    ...input.pantryItems.map((p) => p.toLowerCase()),
    ...Object.keys(stock).filter((k) => (stock[k] || 0) > 0).map((k) => k.toLowerCase()),
  ]);
  const firstBuy = (itemName: string, unit: string) =>
    lookupItemPrice(itemName, input.marketId, unit, allPrices).unitPriceMax;
  const frugalPools = (nBreakfast: number, nMain: number) => {
    const bought = new Set(haveAlready);
    const pick = (list: Dish[], n: number, slotsToFill: number) => {
      const chosen: Dish[] = [];
      const usesEach = slotsToFill / Math.max(1, Math.min(n, list.length));
      while (chosen.length < Math.min(n, list.length)) {
        let best: Dish | null = null;
        let bestScore = Number.POSITIVE_INFINITY;
        for (const d of list) {
          if (chosen.includes(d)) continue;
          let extra = 0;
          for (const ing of d.t.ingredients) if (!bought.has(ing.itemName.toLowerCase())) extra += firstBuy(ing.itemName, ing.unit);
          // Keep the staples varied: each dish already chosen from the same family costs 35% more.
          const sameFamily = chosen.filter((c) => c.family === d.family).length;
          const score = (servingCost(d) * servings * usesEach + extra) * (1 + 0.35 * sameFamily) * (d.limited ? 4 : 1);
          if (score < bestScore) {
            bestScore = score;
            best = d;
          }
        }
        if (!best) break;
        chosen.push(best);
        for (const ing of best.t.ingredients) bought.add(ing.itemName.toLowerCase());
      }
      return chosen;
    };
    const b = pick(breakfasts, nBreakfast, days);
    const m = pick(mains, nMain, days * mainsPerDay);
    for (const d of [...breakfasts, ...mains]) {
      if (d.useFirst && !b.includes(d) && !m.includes(d)) (breakfasts.includes(d) ? b : m).push(d);
    }
    const minimumRecipesPerPeriod = Math.ceil(days / maxUsesPerMain);
    for (const period of (['Lunch', 'Dinner'] as const).filter((p) => wanted.includes(p))) {
      // Keep enough distinct candidates for this meal period to respect the monthly repeat cap.
      // Two recipes are not sufficient for a 30-day plan capped at seven uses per recipe.
      const spare = [...mains].filter((d) => fitsSlot(d.t, period) && !m.includes(d)).sort((x, y) => servingCost(x) - servingCost(y));
      while (m.filter((d) => fitsSlot(d.t, period)).length < minimumRecipesPerPeriod && spare.length) m.push(spare.shift()!);
    }
    return { breakfasts: b, mains: m };
  };
  // Then the widest rotation of cheap dishes that still covers the whole period. Every option
  // is priced and the most varied one that fits wins; below about nine mains the caps loosen
  // and the plan says dishes repeat more than usual.
  type Pools = { breakfasts: Dish[]; mains: Dish[] };
  const capBreakfasts = Math.ceil(days / Math.min(6, Math.max(1, Math.ceil(days / 5))));
  const options: { level: 2 | 3; pools: Pools }[] = [{ level: 2, pools: { breakfasts, mains } }];
  // Quadri (5 Dec): a small budget mixes meat days and cheaper days, it does not repeat the same
  // few dishes. So the pool never shrinks below what the weekly caps need; if even that does not
  // fit, the caller plans fewer days (kitchen stock often closes the gap).
  const maxUsesPerMain = Math.max(1, Math.ceil((days / 7) * VARIETY[2].perWeek - 1e-9));
  const minimumUniqueAcrossAllMains = Math.ceil((days * mainsPerDay) / maxUsesPerMain);
  const minimumUniquePerMealPeriod = wanted.filter((p) => p !== 'Breakfast').length * Math.ceil(days / maxUsesPerMain);
  const minMains = Math.max(minimumUniqueAcrossAllMains, minimumUniquePerMealPeriod);
  for (const n of [14, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3].filter((k) => k >= minMains)) {
    const level: 2 | 3 = 2;
    // Enough breakfasts that none repeats past its cap.
    options.push({ level, pools: frugalPools(Math.max(capBreakfasts, Math.min(6, Math.round(n / 2))), n) });
  }
  const variety = (o: { level: 2 | 3; pools: Pools }) =>
    Math.min(o.pools.mains.length, 30) * 3 + Math.min(o.pools.breakfasts.length, 8) + (o.level === 2 ? 6 : 0) -
    [...o.pools.mains, ...o.pools.breakfasts].filter((d) => d.limited).length * 4;
  const fitting: { level: 2 | 3; pools: Pools; floor: number; shift?: number }[] = [];
  for (const o of options) {
    const floor = costOf(tryPlan(-4, cheapest, MIN_PORTION_GRAMS, o.level, 0, 0, o.pools).slots, MIN_PORTION_GRAMS).max;
    cheapestVaried = Math.min(cheapestVaried, floor);
    if (floor <= budget) fitting.push({ ...o, floor });
  }
  fitting.sort((x, y) => variety(y) - variety(x) || x.floor - y.floor);
  // Protein coverage is the primary objective in constrained budgets; diversity remains a tie-breaker.
  // Quadri (5 Dec): people would rather have a small piece of meat than none, but not the same
  // few dishes all the time. Each rotation's best plan scores one point per main with meat and
  // one per different main for every 14 mains (one week), so a week trades meat for variety one
  // for one and a month weighs variety about four times as much. Ties keep the more varied option.
  const mainCount = days * mainsPerDay;
  const planScore = (f: Fit) =>
    f.withMeat * 5.5 + new Set(f.meals.filter((m) => m.period !== 'Breakfast').filter((m) => m.recipeId).map((m) => m.recipeId)).size * (mainCount / 14);
  // The four most varied rotations are enough; trying every one made plans slow to build on phones.
  for (const { level, pools, shift = 0 } of fitting.slice(0, 4)) {
    let best = null as Fit | null;
    const rerolls = pools.mains === mains ? 4 : 2;
    for (let attempt = 0; attempt < 41 * rerolls; attempt += 1) {
      const step = attempt % 41;
      const reroll = Math.floor(attempt / 41);
      if (reroll > 0 && best && best.withMeat >= best.meals.filter((m) => m.period !== 'Breakfast').length * 0.9) break;
      const { slots, relaxed } = tryPlan(-4, cheapest, MIN_PORTION_GRAMS, level, step / 40, reroll + shift, pools);
      const c = costOf(slots, MIN_PORTION_GRAMS);
      if (c.max > budget) continue;
      const withMeat = c.meals.filter((m) => m.period !== 'Breakfast' && hasMeatOrFish(m, c.meals)).length;
      if (!best || withMeat > best.withMeat || (withMeat === best.withMeat && c.max > best.max)) {
        best = { meals: c.meals, relaxed, max: c.max, withMeat };
      }
    }
    if (best && (!fit || planScore(best) > planScore(fit))) fit = best;
    // Later rotations are less varied, so once every main has meat none of them can do better.
    if (fit && fit.withMeat >= mainCount) break;
  }
  if (!fit) {
    if (info) info.cheapest = cheapestVaried;
    return null;
  }
  const plan = finish(fit.meals, MIN_PORTION_GRAMS, fit.relaxed, fit.max);
  const mainMeals = fit.meals.filter((m) => m.period !== 'Breakfast');
  plan.relaxedRules = [...plan.relaxedRules.filter((r) => r.rule !== 'main-protein'), { rule: 'main-protein', count: mainMeals.length - plan.mainsWithMeat }];
  const repeats = plan.relaxedRules.some((r) => r.rule !== 'main-protein');
  plan.varietyNote = mainMeals.length === 0 ? plan.varietyNote : plan.mainsWithMeat >= mainMeals.length
      ? `Every ${mainMealsSingular(wanted)} has meat or fish. To stay within ${formatNaira(budget)}, ` +
        (repeats ? 'some dishes repeat more than usual' : 'the dishes are simpler than usual') +
        `; about ${formatThousands(minimumSeen)} gives more variety.`
      : `To stay within ${formatNaira(budget)}, ${plan.mainsWithMeat} of ${mainMeals.length} ${mainMealsPlural(wanted)} have meat or fish; the rest are beans, egg or meatless dishes` +
        (repeats ? ', and some dishes repeat more than usual' : '') +
        `. About ${formatThousands(minimumSeen)} covers meat in every one. A higher budget gives more variety.`;
  plan.varietyNote = joinNotes(plan.varietyNote, portionNote(MIN_PORTION_GRAMS, plan.mainsWithMeat));
  return plan;

  function finish(meals: PlannedMeal[], grams: number, relaxed: RelaxedRule[], cheapest: number): FoodEnginePlan {
    if (Object.keys(stock).length) {
      annotateStockPantry(meals, templates, input.pantryItems, stock, input.marketId, allPrices);
    }
    const { items } = priceList(meals, input, planId, templates, allPrices, stock);
    // Name the loosened cap whenever a dish exceeds the hard seven-use monthly ceiling.
    const recipeUses = new Map<string, number>();
    // The seven-use monthly cap is a main-meal rule. Breakfast has its own
    // rotation limit and must not be counted against the lunch/dinner cap.
    for (const m of meals) {
      if (m.period !== 'Breakfast' && m.recipeId) {
        recipeUses.set(m.recipeId, (recipeUses.get(m.recipeId) || 0) + 1);
      }
    }
    const overCap = [...recipeUses].some(([, n]) => n > Math.max(1, Math.ceil((days * 7) / 30)));
    if (overCap && !relaxed.some((r) => r.rule === 'dish-caps')) relaxed = [...relaxed, { rule: 'dish-caps', count: 1 } as RelaxedRule];
    const withMeat = meals.filter((m) => m.period !== 'Breakfast' && hasMeatOrFish(m, meals)).length;
    return {
      groceryItems: items,
      meals,
      isOverBudget: false,
      overBudgetByMax: 0,
      rescueOptions: [],
      noCompatibleMeals: false,
      requestedPlanFits: true,
      minimumBudgetNeeded: Math.min(cheapest, minimumSeen, cheapestVaried),
      budgetMessage: null,
      cuisineNote: null,
      relaxedRules: relaxed,
      varietyNote: joinNotes(
        relaxed.length
          ? `To stay within ${formatNaira(input.totalBudget)}, some dishes repeat more than usual. A higher budget gives more variety.`
          : null,
        portionNote(grams, withMeat)
      ),
      durationDays: days,
      selectedDays: dayLabels.slice(0, days),
      portionGrams: grams,
      mainsWithMeat: withMeat,
    };
  }
}
