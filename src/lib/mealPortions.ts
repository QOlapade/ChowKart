/**
 * Per-meal protein portions. The food engine sizes the meat or fish in each
 * lunch and dinner to the budget (50 g to 150 g per person) and can add a
 * protein to a dish that has none. Those amounts travel on the meal as tags,
 * so the grocery list, pricing and kitchen stock all use the same quantities.
 *
 * Tag format: `portion:<food name>|<quantity per serving>|<unit>`.
 */

import type { MealIngredientSpec, MealTemplate } from '../types/chowkart';

export const PORTION_TAG_PREFIX = 'portion:';

export interface PortionOverride {
  itemName: string;
  /** Quantity per serving, in `unit`. */
  qty: number;
  unit: string;
}

export function portionTag(o: PortionOverride): string {
  return `${PORTION_TAG_PREFIX}${o.itemName}|${Math.round(o.qty * 10000) / 10000}|${o.unit}`;
}

export function isPortionTag(tag: string): boolean {
  return tag.startsWith(PORTION_TAG_PREFIX);
}

export function portionTagsOf(tags: readonly string[] | undefined): string[] {
  return (tags ?? []).filter(isPortionTag);
}

export function readPortions(tags: readonly string[] | undefined): PortionOverride[] {
  const out: PortionOverride[] = [];
  for (const tag of portionTagsOf(tags)) {
    const [itemName, qtyText, unit] = tag.slice(PORTION_TAG_PREFIX.length).split('|');
    const qty = Number(qtyText);
    if (!itemName || !unit || !Number.isFinite(qty) || qty < 0) continue;
    out.push({ itemName, qty, unit });
  }
  return out;
}

/** The template's ingredients with the meal's portion overrides applied (replaced or added). */
export function ingredientsWithPortions(
  template: Pick<MealTemplate, 'ingredients' | 'baseServings'>,
  tags: readonly string[] | undefined
): MealIngredientSpec[] {
  const overrides = readPortions(tags);
  if (overrides.length === 0) return template.ingredients;
  const base = Math.max(1, template.baseServings);
  const byName = new Map(overrides.map((o) => [o.itemName, o]));
  const out: MealIngredientSpec[] = template.ingredients.map((i) => {
    const o = byName.get(i.itemName);
    return o ? { itemName: i.itemName, baseQty: o.qty * base, unit: o.unit } : i;
  });
  for (const o of overrides) {
    if (!template.ingredients.some((i) => i.itemName === o.itemName)) {
      out.push({ itemName: o.itemName, baseQty: o.qty * base, unit: o.unit });
    }
  }
  return out.filter((i) => i.baseQty > 0);
}

/** The template as this meal cooks it. Returns the same object when the meal has no overrides. */
export function withPortions<T extends MealTemplate>(template: T, tags: readonly string[] | undefined): T {
  if (portionTagsOf(tags).length === 0) return template;
  return { ...template, ingredients: ingredientsWithPortions(template, tags) };
}

/** "Jollof Rice + Chicken" → "Jollof Rice": the recipe name behind a meal that carries a meat or fish side. */
export function baseDishName(mealName: string): string {
  return mealName.replace(/ \+ [^+]+$/, '');
}
