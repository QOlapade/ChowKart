import type { GroceryItem } from '../types/chowkart';
import type { PendingMarketAction } from './offlineDb.js';

/**
 * Enforce that unpurchased grocery items never retain a stale `actualPaid` value.
 */
export function normalizePurchasePaid(
  isPurchased: boolean,
  actualPaid: number | null | undefined,
  currentActualPaid: number | null | undefined
): number | null {
  if (!isPurchased) return null;
  if (actualPaid !== undefined) return actualPaid;
  return currentActualPaid ?? null;
}

/**
 * Coalesce two queued offline actions for the same grocery item so an offline
 * purchase toggle never downgrades a queued `upsert_item` (add/edit/replace)
 * into a bare `toggle_purchase` that would lose the item's offline creation or edit.
 */
export function coalescePendingAction(
  existing: PendingMarketAction | null | undefined,
  next: PendingMarketAction
): PendingMarketAction {
  const nextOp = next.op ?? 'toggle_purchase';
  if (nextOp === 'delete_item') {
    return { ...next, op: 'delete_item', item: undefined };
  }
  if (nextOp === 'upsert_item') {
    return { ...next, op: 'upsert_item' };
  }
  // nextOp === 'toggle_purchase'
  if (existing && (existing.op ?? 'toggle_purchase') === 'upsert_item' && existing.item) {
    return {
      ...next,
      op: 'upsert_item',
      item: {
        ...existing.item,
        isPurchased: next.isPurchased,
        actualPaid: next.actualPaid,
      },
    };
  }
  return { ...next, op: 'toggle_purchase' };
}

/**
 * Overlay queued offline actions on top of server-loaded grocery items for `planId`
 * so a remote SELECT completing before `flushPending()` finishes can never wipe
 * local offline tick-offs, edits, additions, or deletions.
 */
export function applyPendingActionsToItems(
  serverItems: GroceryItem[],
  pending: readonly PendingMarketAction[],
  planId: string
): GroceryItem[] {
  const relevant = pending
    .filter((a) => a.planId === planId)
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  if (relevant.length === 0) return serverItems;

  let next = [...serverItems];
  for (const act of relevant) {
    const op = act.op ?? 'toggle_purchase';
    if (op === 'delete_item') {
      next = next.filter((i) => i.id !== act.itemId);
    } else if (op === 'upsert_item' && act.item) {
      const idx = next.findIndex((i) => i.id === act.itemId);
      if (idx >= 0) next[idx] = act.item;
      else next.push(act.item);
    } else {
      next = next.map((i) =>
        i.id === act.itemId
          ? {
              ...i,
              isPurchased: act.isPurchased,
              actualPaid: act.isPurchased ? act.actualPaid : null,
            }
          : i
      );
    }
  }
  return next;
}
