import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { fromRow, supabase, throwDbError, toRow } from '../lib/supabase';
import {
  canonicalItemName,
  categoryFor,
  defaultExpiry,
  defaultUnitFor,
  groupStock,
  stockOnHand,
  todayISO,
  useFirstItems,
  type StockGroup,
  type StockItem,
} from '../lib/kitchenStock';
import type { GroceryItem } from '../types/chowkart';

const GUEST_STOCK_KEY = 'chowkart_guest_stock';
const STAMPS = ['createdAt', 'updatedAt'];

export interface NewStockInput {
  itemName: string;
  quantity: number;
  unit?: string;
  purchasedOn?: string;
  expiresOn?: string | null;
  lowStockAt?: number | null;
  notes?: string;
}

interface StockContextValue {
  stock: StockItem[];
  groups: StockGroup[];
  loading: boolean;
  /** Foods needing attention, for the Home page. */
  alerts: { expired: StockGroup[]; expiring: StockGroup[]; low: StockGroup[] };
  addStock: (input: NewStockInput) => Promise<StockItem>;
  updateStock: (id: string, patch: Partial<Omit<StockItem, 'id' | 'userId'>>) => Promise<void>;
  removeStock: (id: string) => Promise<void>;
  /** Set several batches' quantities at once (used when cooking). */
  setQuantities: (updates: Array<{ id: string; quantity: number }>) => Promise<void>;
  /** Market Mode: an item was bought, so put it in stock (once per grocery item). */
  addFromPurchase: (planId: string, item: GroceryItem) => Promise<void>;
  /** Market Mode: a purchase was un-ticked, so take its stock back out. */
  removeFromPurchase: (planId: string, itemId: string) => Promise<void>;
  /** What the planner needs: food on hand and food to use first. */
  plannerStock: () => { stockOnHand: Record<string, number>; useFirst: string[] };
}

const StockContext = createContext<StockContextValue | null>(null);

const newId = () => `stk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
const purchaseRef = (planId: string, itemId: string) => `${planId}:${itemId}`;
const purchaseId = (planId: string, itemId: string) => `stk_mk_${planId}_${itemId}`.slice(0, 160);

export const StockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest } = useAuth();
  const [stock, setStock] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const stockRef = useRef(stock);
  stockRef.current = stock;

  const signedIn = Boolean(user) && !isGuest;

  // Load stock: from Supabase when signed in, from this device for guests.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    if (!signedIn) {
      try {
        const raw = isGuest ? localStorage.getItem(GUEST_STOCK_KEY) : null;
        setStock(raw ? (JSON.parse(raw) as StockItem[]) : []);
      } catch {
        setStock([]);
      }
      setLoading(false);
      return;
    }
    supabase
      .from('kitchen_stock')
      .select('*')
      .order('item_name')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.error('Could not load kitchen stock', error.message);
        else setStock((data || []).map((r) => fromRow<StockItem>(r)));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, isGuest, user?.uid]);

  // Guests: keep stock on this device.
  useEffect(() => {
    if (!isGuest || loading) return;
    try {
      localStorage.setItem(GUEST_STOCK_KEY, JSON.stringify(stock));
    } catch {
      // storage full or blocked: stock still works for this visit
    }
  }, [isGuest, loading, stock]);

  /** Apply a change on screen first, then save it; undo the screen change if saving fails. */
  const commit = useCallback(
    async (next: StockItem[], save: () => Promise<void>) => {
      const previous = stockRef.current;
      setStock(next);
      if (!signedIn) return;
      try {
        await save();
      } catch (err) {
        setStock(previous);
        throw err;
      }
    },
    [signedIn]
  );

  const addStock = useCallback(
    async (input: NewStockInput) => {
      const itemName = canonicalItemName(input.itemName);
      const purchasedOn = input.purchasedOn || todayISO();
      const item: StockItem = {
        id: newId(),
        userId: user?.uid || 'guest',
        itemName,
        category: categoryFor(itemName),
        quantity: Math.max(0, Math.round(input.quantity * 100) / 100),
        unit: input.unit || defaultUnitFor(itemName),
        purchasedOn,
        expiresOn: input.expiresOn === undefined ? defaultExpiry(itemName, purchasedOn) : input.expiresOn,
        lowStockAt:
          input.lowStockAt === undefined
            ? stockRef.current.find((s) => s.itemName === itemName && s.lowStockAt !== null)?.lowStockAt ?? null
            : input.lowStockAt,
        source: 'manual',
        sourceRef: null,
        notes: (input.notes || '').slice(0, 300),
      };
      await commit([...stockRef.current, item], async () => {
        const { error } = await supabase.from('kitchen_stock').insert(toRow(item, ['userId', ...STAMPS]));
        throwDbError(error, 'save', 'kitchen_stock');
      });
      return item;
    },
    [commit, user?.uid]
  );

  const updateStock = useCallback(
    async (id: string, patch: Partial<Omit<StockItem, 'id' | 'userId'>>) => {
      const next = stockRef.current.map((s) => (s.id === id ? { ...s, ...patch } : s));
      await commit(next, async () => {
        const { error } = await supabase.from('kitchen_stock').update(toRow(patch, STAMPS)).eq('id', id);
        throwDbError(error, 'update', 'kitchen_stock');
      });
    },
    [commit]
  );

  const removeStock = useCallback(
    async (id: string) => {
      await commit(
        stockRef.current.filter((s) => s.id !== id),
        async () => {
          const { error } = await supabase.from('kitchen_stock').delete().eq('id', id);
          throwDbError(error, 'delete', 'kitchen_stock');
        }
      );
    },
    [commit]
  );

  const setQuantities = useCallback(
    async (updates: Array<{ id: string; quantity: number }>) => {
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.id, u.quantity]));
      const next = stockRef.current.map((s) => (byId.has(s.id) ? { ...s, quantity: byId.get(s.id)! } : s));
      await commit(next, async () => {
        const results = await Promise.all(
          updates.map((u) => supabase.from('kitchen_stock').update({ quantity: u.quantity }).eq('id', u.id))
        );
        for (const r of results) throwDbError(r.error, 'update', 'kitchen_stock');
      });
    },
    [commit]
  );

  const addFromPurchase = useCallback(
    async (planId: string, item: GroceryItem) => {
      if (item.isCustom && item.unit === 'reserve') return; // the transport/logistics buffer isn't food
      const ref = purchaseRef(planId, item.id);
      const today = todayISO();
      const stocked: StockItem = {
        id: purchaseId(planId, item.id),
        userId: user?.uid || 'guest',
        itemName: canonicalItemName(item.name),
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        purchasedOn: today,
        expiresOn: defaultExpiry(item.name, today),
        lowStockAt:
          stockRef.current.find((s) => s.itemName === canonicalItemName(item.name) && s.lowStockAt !== null)
            ?.lowStockAt ?? null,
        source: 'market',
        sourceRef: ref,
        notes: '',
      };
      const next = [...stockRef.current.filter((s) => s.sourceRef !== ref), stocked];
      await commit(next, async () => {
        const { error } = await supabase
          .from('kitchen_stock')
          .upsert(toRow(stocked, ['userId', ...STAMPS]), { onConflict: 'id' });
        throwDbError(error, 'save', 'kitchen_stock');
      });
    },
    [commit, user?.uid]
  );

  const removeFromPurchase = useCallback(
    async (planId: string, itemId: string) => {
      const ref = purchaseRef(planId, itemId);
      if (!stockRef.current.some((s) => s.sourceRef === ref)) return;
      await commit(
        stockRef.current.filter((s) => s.sourceRef !== ref),
        async () => {
          const { error } = await supabase.from('kitchen_stock').delete().eq('source_ref', ref);
          throwDbError(error, 'delete', 'kitchen_stock');
        }
      );
    },
    [commit]
  );

  const plannerStock = useCallback(
    () => ({ stockOnHand: stockOnHand(stockRef.current), useFirst: useFirstItems(stockRef.current) }),
    []
  );

  const groups = useMemo(() => groupStock(stock), [stock]);
  const alerts = useMemo(
    () => ({
      expired: groups.filter((g) => g.status === 'expired'),
      expiring: groups.filter((g) => g.status === 'expiring'),
      low: groups.filter((g) => g.status === 'low'),
    }),
    [groups]
  );

  return (
    <StockContext.Provider
      value={{
        stock,
        groups,
        loading,
        alerts,
        addStock,
        updateStock,
        removeStock,
        setQuantities,
        addFromPurchase,
        removeFromPurchase,
        plannerStock,
      }}
    >
      {children}
    </StockContext.Provider>
  );
};

export function useStock() {
  const ctx = useContext(StockContext);
  if (!ctx) throw new Error('useStock must be used inside StockProvider');
  return ctx;
}
