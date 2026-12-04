import type { GroceryItem, MarketPrice } from '../types/chowkart';
import { lookupItemPrice } from './plannerEngine.js';

export interface GroceryReplacement {
  name: string;
  category: GroceryItem['category'];
  quantity: number;
  unit: string;
  unitPriceMin: number;
  unitPriceMax: number;
}

/** Apply an edit to one list line and re-price it. Pure: callers pass the latest list. */
export function updateGroceryLine(
  items: GroceryItem[],
  itemId: string,
  patch: Partial<GroceryItem>,
  marketId: string,
  marketPrices: MarketPrice[]
): GroceryItem[] {
  return items.map((item) => {
    if (item.id !== itemId) return item;
    const nextUnit = patch.unit ?? item.unit;
    const nextQty = patch.quantity ?? item.quantity;
    const pricing =
      patch.unit && patch.unit !== item.unit
        ? lookupItemPrice(item.name, marketId, nextUnit, marketPrices)
        : {
            unitPriceMin: patch.unitPriceMin ?? item.unitPriceMin,
            unitPriceMax: patch.unitPriceMax ?? item.unitPriceMax,
            priceSource: item.priceSource,
            priceUpdatedAt: item.priceUpdatedAt,
          };
    return {
      ...item,
      ...patch,
      unit: nextUnit,
      quantity: nextQty,
      unitPriceMin: pricing.unitPriceMin,
      unitPriceMax: pricing.unitPriceMax,
      lineTotalMin: Math.round(nextQty * pricing.unitPriceMin),
      lineTotalMax: Math.round(nextQty * pricing.unitPriceMax),
    };
  });
}

export function removeGroceryLine(items: GroceryItem[], itemId: string): GroceryItem[] {
  return items.filter((i) => i.id !== itemId);
}

export function replaceGroceryLine(items: GroceryItem[], itemId: string, replacement: GroceryReplacement): GroceryItem[] {
  const unitPriceMax = Math.max(replacement.unitPriceMin, replacement.unitPriceMax);
  return items.map((i) =>
    i.id !== itemId
      ? i
      : {
          ...i,
          ...replacement,
          unitPriceMax,
          lineTotalMin: Math.round(replacement.quantity * replacement.unitPriceMin),
          lineTotalMax: Math.round(replacement.quantity * unitPriceMax),
        }
  );
}
