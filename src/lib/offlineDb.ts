import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { GroceryItem, MarketPrice, Plan, PlannedMeal } from '../types/chowkart';

export interface OfflinePlanSnapshot {
  key: string;
  plan: Plan;
  groceryItems: GroceryItem[];
  meals: PlannedMeal[];
  syncedAt: string;
}

export type PendingSyncOp = 'toggle_purchase' | 'upsert_item' | 'delete_item';

export interface PendingMarketAction {
  id: string;
  userId: string;
  planId: string;
  itemId: string;
  /** Defaults to 'toggle_purchase' for legacy queued records. */
  op?: PendingSyncOp;
  isPurchased: boolean;
  actualPaid: number | null;
  /** Full item snapshot for offline add/edit/replace sync. */
  item?: GroceryItem;
  queuedAt: string;
}

interface ChowKartDB extends DBSchema {
  savedPlans: {
    key: string;
    value: OfflinePlanSnapshot;
  };
  pendingSync: {
    key: string;
    value: PendingMarketAction;
  };
  marketPricesCache: {
    key: string;
    value: { key: string; prices: MarketPrice[]; updatedAt: string };
  };
}

let dbPromise: Promise<IDBPDatabase<ChowKartDB>> | null = null;

function getOfflineDb() {
  if (!dbPromise) {
    dbPromise = openDB<ChowKartDB>('chowkart-offline-v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('savedPlans')) {
          db.createObjectStore('savedPlans', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('pendingSync')) {
          db.createObjectStore('pendingSync', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('marketPricesCache')) {
          db.createObjectStore('marketPricesCache', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function cachePlanOffline(
  scopeKey: string,
  plan: Plan,
  groceryItems: GroceryItem[],
  meals: PlannedMeal[]
): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('savedPlans', {
      key: scopeKey,
      plan,
      groceryItems,
      meals,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Failed to cache plan in IndexedDB:', err);
  }
}

export async function getOfflinePlan(scopeKey: string): Promise<OfflinePlanSnapshot | null> {
  try {
    const db = await getOfflineDb();
    return (await db.get('savedPlans', scopeKey)) || null;
  } catch {
    return null;
  }
}

export async function queuePendingMarketAction(action: PendingMarketAction): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('pendingSync', action);
  } catch (err) {
    console.warn('Failed to queue offline market action:', err);
  }
}

export async function getPendingMarketAction(id: string): Promise<PendingMarketAction | null> {
  try {
    const db = await getOfflineDb();
    return (await db.get('pendingSync', id)) || null;
  } catch {
    return null;
  }
}

export async function getPendingMarketActions(userId: string): Promise<PendingMarketAction[]> {
  try {
    const db = await getOfflineDb();
    const all = await db.getAll('pendingSync');
    return all
      .filter((a) => a.userId === userId)
      .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  } catch {
    return [];
  }
}

export async function clearPendingMarketAction(id: string): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.delete('pendingSync', id);
  } catch {
    // ignore
  }
}

export async function cacheMarketPricesOffline(prices: MarketPrice[]): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('marketPricesCache', {
      key: 'latest',
      prices,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // ignore
  }
}

export async function getOfflineMarketPrices(): Promise<MarketPrice[]> {
  try {
    const db = await getOfflineDb();
    const row = await db.get('marketPricesCache', 'latest');
    return row?.prices || [];
  } catch {
    return [];
  }
}

/** Erase all locally cached plans, pending sync actions, and price caches (used on account deletion). */
export async function clearAllOfflineData(): Promise<void> {
  try {
    const db = await getOfflineDb();
    await Promise.all([
      db.clear('savedPlans'),
      db.clear('pendingSync'),
      db.clear('marketPricesCache'),
    ]);
  } catch {
    // ignore if IndexedDB is unavailable
  }
}
