import type { GroceryItem } from '../types/chowkart';

export interface ListSpend {
  /** What has been paid so far: the price typed when ticking, or the middle of the line's range. */
  spent: number;
  /** Budget minus what has been paid. Negative once the shop has gone over. */
  cashLeft: number;
  /** Price range of the lines not bought yet. */
  toBuyMin: number;
  toBuyMax: number;
  /** How far the whole shop could go over the budget if the rest costs the top of its range. */
  overBy: number;
  /** Bar widths in percent of the budget (or of the projected total when that is bigger). */
  spentPct: number;
  toBuyPct: number;
}

/** Live spend against the budget for the grocery list. Pure, so it moves the moment a line is ticked. */
export function listSpend(items: GroceryItem[], budget: number): ListSpend {
  let spent = 0;
  let toBuyMin = 0;
  let toBuyMax = 0;
  for (const item of items) {
    if (item.isPurchased) {
      spent +=
        item.actualPaid !== null && item.actualPaid !== undefined
          ? item.actualPaid
          : Math.round((item.lineTotalMin + item.lineTotalMax) / 2);
    } else {
      toBuyMin += item.lineTotalMin;
      toBuyMax += item.lineTotalMax;
    }
  }
  const projected = spent + toBuyMax;
  const scale = Math.max(budget, projected, 1);
  const pct = (n: number) => Math.round((n / scale) * 1000) / 10;
  return {
    spent,
    cashLeft: budget - spent,
    toBuyMin,
    toBuyMax,
    overBy: Math.max(0, projected - budget),
    spentPct: pct(spent),
    toBuyPct: pct(toBuyMax),
  };
}
