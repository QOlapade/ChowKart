import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { assertDbMutation, fromRow, supabase, throwDbError, toRow } from '../lib/supabase';
import {
  createAccountGuard,
  isOwnedByScope,
  resolveAccountScope,
  type AccountScope,
} from '../lib/accountScope';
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
import { clampStockQuantity } from '../lib/figureInput';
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
  /** Change one batch by a step, from the latest on-screen amount. */
  adjustQuantity: (id: string, delta: number) => Promise<void>;
  removeStock: (id: string) => Promise<void>;
  /** Set several batches' quantities at once (used when cooking). */
  setQuantities: (updates: Array<{ id: string; quantity: number }>) => Promise<void>;
  /** Market Mode: an item was bought, so put it in stock (once per grocery item). */
  addFromPurchase: (planId: string, item: GroceryItem) => Promise<void>;
  /** Market Mode: a purchase was un-ticked, so take its stock back out. */
  removeFromPurchase: (planId: string, itemId: string) => Promise<void>;
  /** What the planner needs: food on hand and food to use first. With a plan id, that plan's own purchases are left out. */
  plannerStock: (planId?: string) => { stockOnHand: Record<string, number>; useFirst: string[] };
  /** Resolves once the latest stock load has finished and its rows are in place. */
  stockLoaded: () => Promise<void>;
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
  const loadRef = useRef<Promise<void>>(Promise.resolve());

  const signedIn = Boolean(user) && !isGuest;
  const scopeKey = resolveAccountScope(user, isGuest);
  const stockGuardRef = useRef(createAccountGuard(scopeKey));
  const stockOwnerRef = useRef<AccountScope>(null);

  // Load stock: from Supabase when signed in, from this device for guests.
  // Immediately clears previous account data and drops stale in-flight responses.
  useEffect(() => {
    let cancelled = false;
    stockGuardRef.current.setScope(scopeKey);
    stockOwnerRef.current = null;
    setStock([]);
    setLoading(true);

    if (!scopeKey) {
      setLoading(false);
      loadRef.current = Promise.resolve();
      return;
    }

    if (scopeKey === 'guest') {
      try {
        const raw = localStorage.getItem(GUEST_STOCK_KEY);
        const parsed = raw ? (JSON.parse(raw) as StockItem[]) : [];
        const safe = Array.isArray(parsed)
          ? parsed.filter((item) => !item.userId || item.userId === 'guest')
          : [];
        stockOwnerRef.current = 'guest';
        stockRef.current = safe;
        setStock(safe);
      } catch {
        stockOwnerRef.current = 'guest';
        stockRef.current = [];
        setStock([]);
      }
      setLoading(false);
      loadRef.current = Promise.resolve();
      return;
    }

    const uid = scopeKey;
    const ticket = stockGuardRef.current.beginLoad(uid);
    loadRef.current = Promise.resolve(
      supabase
      .from('kitchen_stock')
      .select('*')
      .eq('user_id', uid)
      .order('item_name')
      .then(({ data, error }) => {
        if (cancelled || !stockGuardRef.current.isLatestLoad(ticket)) return;
        if (error) {
          console.error('Could not load kitchen stock', error.message);
          stockRef.current = [];
          setStock([]);
        } else {
          const rows = (data || [])
            .map((r) => fromRow<StockItem>(r))
            .filter((item) => isOwnedByScope(item.userId, uid));
          stockOwnerRef.current = uid;
          stockRef.current = rows;
          setStock(rows);
        }
        setLoading(false);
      })
    );

    return () => {
      cancelled = true;
    };
  }, [scopeKey]);

  // Guests: keep stock on this device (only when state actually belongs to guest).
  useEffect(() => {
    if (scopeKey !== 'guest' || loading || stockOwnerRef.current !== 'guest') return;
    try {
      localStorage.setItem(GUEST_STOCK_KEY, JSON.stringify(stock));
    } catch {
      // storage full or blocked: stock still works for this visit
    }
  }, [scopeKey, loading, stock]);

  /** Apply a change on screen first, then save it; roll back only if still on the same account. */
  const commit = useCallback(
    async (
      next: StockItem[],
      save: () => Promise<void>,
      /** Undo just this change on failure, so a quick later edit isn't lost with it. */
      revert?: (current: StockItem[]) => StockItem[]
    ) => {
      const ticket = stockGuardRef.current.captureAccount();
      if (!ticket.scope || ticket.scope !== scopeKey) return;
      const previous = stockRef.current;
      stockOwnerRef.current = scopeKey;
      // Show the change at once and let the next tap build on it, before the save finishes.
      stockRef.current = next;
      setStock(next);
      if (!signedIn) return;
      try {
        await save();
      } catch (err) {
        if (stockGuardRef.current.isSameAccount(ticket)) {
          const rolledBack = revert ? revert(stockRef.current) : previous;
          stockRef.current = rolledBack;
          setStock(rolledBack);
        }
        throw err;
      }
    },
    [scopeKey, signedIn]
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
        quantity: clampStockQuantity(input.quantity),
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
      await commit(
        [...stockRef.current, item],
        async () => {
          const { error } = await supabase.from('kitchen_stock').insert(toRow(item, ['userId', ...STAMPS]));
          throwDbError(error, 'save', 'kitchen_stock');
        },
        (current) => current.filter((s) => s.id !== item.id)
      );
      return item;
    },
    [commit, user?.uid]
  );

  const updateStock = useCallback(
    async (id: string, patch: Partial<Omit<StockItem, 'id' | 'userId'>>) => {
      const uid = user?.uid;
      if (patch.quantity !== undefined) patch = { ...patch, quantity: clampStockQuantity(patch.quantity) };
      const before = stockRef.current.find((s) => s.id === id);
      const next = stockRef.current.map((s) => (s.id === id ? { ...s, ...patch } : s));
      const sent = patch;
      await commit(
        next,
        async () => {
          const q = supabase.from('kitchen_stock').update(toRow(sent, STAMPS)).eq('id', id);
          const res = await (uid ? q.eq('user_id', uid) : q).select('id');
          assertDbMutation(res, 'update', 'kitchen_stock', { exactRows: 1 });
        },
        (current) => (before ? current.map((s) => (s.id === id ? before : s)) : current)
      );
    },
    [commit, user?.uid]
  );

  const removeStock = useCallback(
    async (id: string) => {
      const uid = user?.uid;
      const removed = stockRef.current.find((s) => s.id === id);
      await commit(
        stockRef.current.filter((s) => s.id !== id),
        async () => {
          const q = supabase.from('kitchen_stock').delete().eq('id', id);
          const res = await (uid ? q.eq('user_id', uid) : q).select('id');
          assertDbMutation(res, 'delete', 'kitchen_stock', { exactRows: 1 });
        },
        (current) => (removed && !current.some((s) => s.id === id) ? [...current, removed] : current)
      );
    },
    [commit, user?.uid]
  );

  /** Add or take away from one batch, starting from what is on screen now (safe for quick taps). */
  const adjustQuantity = useCallback(
    async (id: string, delta: number) => {
      const current = stockRef.current.find((s) => s.id === id);
      if (!current) return;
      await updateStock(id, { quantity: clampStockQuantity(current.quantity + delta) });
    },
    [updateStock]
  );

  const setQuantities = useCallback(
    async (updates: Array<{ id: string; quantity: number }>) => {
      if (updates.length === 0) return;
      const uid = user?.uid;
      const byId = new Map(updates.map((u) => [u.id, u.quantity]));
      const next = stockRef.current.map((s) => (byId.has(s.id) ? { ...s, quantity: byId.get(s.id)! } : s));
      await commit(next, async () => {
        const results = await Promise.all(
          updates.map((u) => {
            const q = supabase.from('kitchen_stock').update({ quantity: u.quantity }).eq('id', u.id);
            return (uid ? q.eq('user_id', uid) : q).select('id');
          })
        );
        for (const r of results) assertDbMutation(r, 'update', 'kitchen_stock', { exactRows: 1 });
      });
    },
    [commit, user?.uid]
  );

  const addFromPurchase = useCallback(
    async (planId: string, item: GroceryItem) => {
      if (item.isCustom && item.unit === 'reserve') return; // the transport/logistics buffer isn't food
      const ref = purchaseRef(planId, item.id);
      const today = todayISO();
      // Re-saving a line after an edit keeps the dates of the original purchase.
      const earlier = stockRef.current.find((s) => s.sourceRef === ref);
      const stocked: StockItem = {
        id: purchaseId(planId, item.id),
        userId: user?.uid || 'guest',
        itemName: canonicalItemName(item.name),
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        purchasedOn: earlier?.purchasedOn ?? today,
        expiresOn: earlier ? earlier.expiresOn : defaultExpiry(item.name, today),
        lowStockAt:
          stockRef.current.find((s) => s.itemName === canonicalItemName(item.name) && s.lowStockAt !== null)
            ?.lowStockAt ?? null,
        source: 'market',
        sourceRef: ref,
        notes: '',
      };
      const next = [...stockRef.current.filter((s) => s.sourceRef !== ref), stocked];
      await commit(next, async () => {
        const res = await supabase
          .from('kitchen_stock')
          .upsert(toRow(stocked, ['userId', ...STAMPS]), { onConflict: 'id' })
          .select('id');
        assertDbMutation(res, 'save', 'kitchen_stock', { exactRows: 1 });
      });
    },
    [commit, user?.uid]
  );

  const removeFromPurchase = useCallback(
    async (planId: string, itemId: string) => {
      const uid = user?.uid;
      const ref = purchaseRef(planId, itemId);
      if (!stockRef.current.some((s) => s.sourceRef === ref)) return;
      await commit(
        stockRef.current.filter((s) => s.sourceRef !== ref),
        async () => {
          const q = supabase.from('kitchen_stock').delete().eq('source_ref', ref);
          const res = await (uid ? q.eq('user_id', uid) : q).select('id');
          assertDbMutation(res, 'delete', 'kitchen_stock', { minRows: 1 });
        }
      );
    },
    [commit, user?.uid]
  );

  const plannerStock = useCallback(
    (planId?: string) => {
      // A plan's bought lines are already on its list, so its stock copies of them are not "already in the kitchen".
      const stock = planId
        ? stockRef.current.filter((s) => !s.sourceRef?.startsWith(planId + ':'))
        : stockRef.current;
      // eslint-disable-next-line react-hooks/rules-of-hooks -- useFirstItems is a pure kitchen-stock helper, not a React hook
      return { stockOnHand: stockOnHand(stock), useFirst: useFirstItems(stock) };
    },
    []
  );

  const stockLoaded = useCallback(() => loadRef.current, []);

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
        adjustQuantity,
        removeStock,
        setQuantities,
        addFromPurchase,
        removeFromPurchase,
        plannerStock,
        stockLoaded,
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
