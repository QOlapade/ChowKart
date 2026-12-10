import type { GroceryItem, PlannedMeal } from '../types/chowkart';
import { LOGISTICS_ITEM_NAME } from './listFirst.js';
import { formatNaira } from './plannerEngine.js';

const range = (min: number, max: number) => `${formatNaira(min)}–${formatNaira(max)}`;

/**
 * Why the Meals prices add up to less than the grocery basket: a meal is priced by the food it uses,
 * while the basket is what you pay at the market (whole packs, plus the transport and gas reserve).
 * Only adds up figures already on the meals and list lines.
 */
export function basketNote(meals: PlannedMeal[], items: GroceryItem[]): string | null {
  if (meals.length === 0 || items.length === 0) return null;
  const sum = (rows: { min: number; max: number }[]) =>
    rows.reduce((t, r) => ({ min: t.min + r.min, max: t.max + r.max }), { min: 0, max: 0 });
  const used = sum(meals.map((m) => ({ min: m.estimatedCostMin, max: m.estimatedCostMax })));
  const basket = sum(items.map((i) => ({ min: i.lineTotalMin, max: i.lineTotalMax })));
  if (basket.max <= used.max) return null;
  const reserve = sum(items.filter((i) => i.name === LOGISTICS_ITEM_NAME).map((i) => ({ min: i.lineTotalMin, max: i.lineTotalMax })));
  return `Each meal's price is only the food that meal uses (${range(used.min, used.max)} in all). Your grocery basket is ${range(basket.min, basket.max)} because you buy whole packs${
    reserve.max > 0 ? ` and keep a ${range(reserve.min, reserve.max)} transport and gas reserve` : ''
  }.`;
}
