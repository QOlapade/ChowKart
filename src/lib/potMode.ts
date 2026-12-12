/**
 * Pot mode (plan rank 16): one pot covers two meals.
 *
 * With the "Pot mode" cooking style, each lunch and dinner pot is cooked big enough for the
 * same meal the next day, so cook days and leftover days alternate (breakfast stays daily).
 * Swallows stay at lunch, and lunch and dinner still differ.
 * The cooking meal carries the extra servings, so the grocery list, the price and the
 * kitchen stock it uses all come from that one meal. The meal it covers is a leftover:
 * it has no recipe of its own, nothing to buy and nothing to take from stock.
 *
 * Links live in the meals' tags, so no database change is needed:
 *  - the leftover has `leftover-of:<cooking meal id>`;
 *  - the cooking meal has `pot-for:<leftover id>:<servings>` for each meal it covers.
 * After any edit, tidyPots keeps the two sides in step.
 */

import type { MealPeriod, PlannedMeal } from '../types/chowkart';
import type { MealFamily } from './mealFamily.js';

export const LEFTOVER_PREFIX = 'Leftover: ';
const LEFTOVER_OF = 'leftover-of:';
const POT_FOR = 'pot-for:';

/** Dishes that keep and reheat well: soups with swallow, stews with rice, beans and porridges. */
const POT_FAMILIES = new Set<MealFamily>(['swallow', 'rice', 'beans', 'yam', 'sweet-potato']);
const FRIED = /fried|fry|dodo|akara|kosai|dan wake|chips|suya|salad|sandwich|noodle|indomie|spaghetti/i;

export function potFriendly(dish: { name: string; batchFriendly?: boolean }, family: MealFamily): boolean {
  if (FRIED.test(dish.name)) return Boolean(dish.batchFriendly) && !/salad|sandwich/i.test(dish.name);
  return Boolean(dish.batchFriendly) || POT_FAMILIES.has(family);
}

export function isLeftover(meal: Pick<PlannedMeal, 'tags'>): boolean {
  return (meal.tags ?? []).some((t) => t.startsWith(LEFTOVER_OF));
}

/** The id of the meal whose pot this leftover comes from. */
export function leftoverSourceId(meal: Pick<PlannedMeal, 'tags'>): string | null {
  const tag = (meal.tags ?? []).find((t) => t.startsWith(LEFTOVER_OF));
  return tag ? tag.slice(LEFTOVER_OF.length) : null;
}

/** The meals a cooking meal's pot covers, with the servings set aside for each. */
export function potCovers(meal: Pick<PlannedMeal, 'tags'>): Array<{ mealId: string; servings: number }> {
  return (meal.tags ?? [])
    .filter((t) => t.startsWith(POT_FOR))
    .map((t) => {
      const rest = t.slice(POT_FOR.length);
      const cut = rest.lastIndexOf(':');
      return { mealId: rest.slice(0, cut), servings: Number(rest.slice(cut + 1)) || 0 };
    })
    .filter((c) => c.mealId);
}

export function isPot(meal: Pick<PlannedMeal, 'tags'>): boolean {
  return potCovers(meal).length > 0;
}

export function potTag(mealId: string, servings: number): string {
  return `${POT_FOR}${mealId}:${servings}`;
}

export function withoutPotTags(tags: readonly string[]): string[] {
  return tags.filter((t) => !t.startsWith(POT_FOR) && !t.startsWith(LEFTOVER_OF));
}

/** A swapped pot still covers its leftovers (they take the new dish's name in tidyPots). */
export function withPotLinks(before: PlannedMeal, after: PlannedMeal): PlannedMeal {
  const covers = potCovers(before);
  if (!covers.length) return after;
  return { ...after, tags: [...withoutPotTags(after.tags), ...covers.map((c) => potTag(c.mealId, c.servings))] };
}

/** Servings eaten when the pot is cooked (the rest is kept for later). */
export function servingsNow(meal: PlannedMeal): number {
  return Math.max(1, meal.servings - potCovers(meal).reduce((s, c) => s + c.servings, 0));
}

/** The leftover meal for a slot, from the meal whose pot covers it. */
export function makeLeftover(
  source: PlannedMeal,
  slot: { id: string; dayIndex: number; dayLabel: string; period: MealPeriod },
  servings: number
): PlannedMeal {
  const dishName = source.name.startsWith(LEFTOVER_PREFIX) ? source.name.slice(LEFTOVER_PREFIX.length) : source.name;
  return {
    id: slot.id,
    planId: source.planId,
    userId: source.userId,
    dayIndex: slot.dayIndex,
    dayLabel: slot.dayLabel,
    period: slot.period,
    // No recipe id, and a name no recipe has, so nothing is bought or taken from stock twice.
    name: `${LEFTOVER_PREFIX}${dishName}`,
    recipeId: null,
    servings,
    ingredients: [],
    pantryIngredients: [],
    neededIngredients: [],
    estimatedCostMin: 0,
    estimatedCostMax: 0,
    cookingSteps: [`Warm up what you kept from ${source.dayLabel} ${source.period.toLowerCase()}'s pot until it is hot all the way through.`],
    tags: [`${LEFTOVER_OF}${source.id}`],
  };
}

/** The first cooking step on a pot: how much of it to keep, and for when. */
export function potStep(meal: PlannedMeal, meals: readonly PlannedMeal[]): string | null {
  const covers = potCovers(meal);
  if (!covers.length) return null;
  const later = covers
    .map((c) => meals.find((m) => m.id === c.mealId))
    .filter((m): m is PlannedMeal => Boolean(m))
    .map((m) => `${m.dayLabel} ${m.period.toLowerCase()}`);
  if (!later.length) return null;
  const kept = covers.reduce((s, c) => s + c.servings, 0);
  return `Cook for ${meal.servings}: eat ${servingsNow(meal)} now and keep ${kept} for ${later.join(' and ')}. Cool it quickly and keep it covered.`;
}

/**
 * Keeps pots and leftovers in step after an edit:
 *  - a leftover whose pot is gone, or no longer covers it, is dropped (the slot is free again);
 *  - a leftover follows its pot's dish name if the pot was swapped;
 *  - a pot gives back the servings it kept for a meal that is no longer its leftover (the
 *    meal was swapped, removed or replanned), and keeps aside its leftovers' current servings.
 * `reprice` re-prices a cooking meal for a new number of servings.
 */
export function tidyPots(meals: readonly PlannedMeal[], reprice: (meal: PlannedMeal, servings: number) => PlannedMeal): PlannedMeal[] {
  const byId = new Map(meals.map((m) => [m.id, m]));
  const kept: PlannedMeal[] = [];
  const drop = new Set<string>();
  for (const m of meals) {
    if (!isLeftover(m)) continue;
    const source = byId.get(leftoverSourceId(m) ?? '');
    if (!source || isLeftover(source) || !potCovers(source).some((c) => c.mealId === m.id)) drop.add(m.id);
  }
  for (const m of meals) {
    if (drop.has(m.id)) continue;
    if (isLeftover(m)) {
      const source = byId.get(leftoverSourceId(m)!)!;
      const name = makeLeftover(source, m, m.servings).name;
      kept.push(name === m.name ? m : { ...m, name, cookingSteps: makeLeftover(source, m, m.servings).cookingSteps });
      continue;
    }
    const covers = potCovers(m);
    if (!covers.length) {
      kept.push(m);
      continue;
    }
    const nowServings = servingsNow(m);
    const live = covers
      .map((c) => byId.get(c.mealId))
      .filter((l): l is PlannedMeal => Boolean(l) && !drop.has(l!.id) && leftoverSourceId(l!) === m.id);
    const set = live.reduce((s, l) => s + l.servings, 0);
    const tags = [...withoutPotTags(m.tags), ...live.map((l) => potTag(l.id, l.servings))];
    const servings = nowServings + set;
    const same = servings === m.servings && tags.length === m.tags.length && tags.every((t, i) => t === m.tags[i]);
    if (same) {
      kept.push(m);
      continue;
    }
    const repriced = servings === m.servings ? m : reprice(m, servings);
    kept.push({ ...repriced, servings, tags });
  }
  return kept;
}

export interface CookedPot {
  mealId: string;
  name: string;
  cookedOn: string;
  /** The leftover meals not yet eaten, in plan order. */
  waiting: Array<{ mealId: string; dayLabel: string; period: MealPeriod; servings: number }>;
  servingsLeft: number;
}

/**
 * Pots that were cooked and still have leftovers waiting: what is in the pot right now.
 * A pot drops off once every meal it covers is marked as eaten.
 */
export function cookedPots(meals: readonly PlannedMeal[]): CookedPot[] {
  const byId = new Map(meals.map((m) => [m.id, m]));
  const pots: CookedPot[] = [];
  for (const meal of meals) {
    if (!meal.cookedAt) continue;
    const waiting = potCovers(meal)
      .map((c) => ({ cover: c, leftover: byId.get(c.mealId) }))
      .filter(({ leftover }) => leftover && !leftover.cookedAt)
      .map(({ cover, leftover }) => ({
        mealId: cover.mealId,
        dayLabel: leftover!.dayLabel,
        period: leftover!.period,
        servings: cover.servings,
        dayIndex: leftover!.dayIndex,
      }))
      .sort((a, b) => a.dayIndex - b.dayIndex)
      .map(({ dayIndex: _dayIndex, ...rest }) => rest);
    if (waiting.length === 0) continue;
    pots.push({
      mealId: meal.id,
      name: meal.name,
      cookedOn: `${meal.dayLabel} ${meal.period.toLowerCase()}`,
      waiting,
      servingsLeft: waiting.reduce((n, w) => n + w.servings, 0),
    });
  }
  return pots;
}
