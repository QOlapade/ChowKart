import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MARKET_ID,
  FOOD_CATALOG,
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
  SAMPLE_MEAL_TEMPLATES,
} from '../data/nigerianCatalog';
import { useOnlineStatus } from '../hooks/usePWA';
import { assertDbMutation, fromRow, supabase, throwDbError, toRow } from '../lib/supabase';
import {
  createAccountGuard,
  isOwnedByScope,
  resolveAccountScope,
  type AccountScope,
} from '../lib/accountScope';
import { planCooking, restoreCooking } from '../lib/kitchenStock';
import { annotateStockPantry, LOGISTICS_ITEM_NAME } from '../lib/listFirst';
import { preferredCuisines } from '../lib/cuisines';
import { compareMeals } from '../lib/mealOrder';
import { removeGroceryLine, replaceGroceryLine, updateGroceryLine } from '../lib/groceryEdits';
import { mergeMarketPrices } from '../lib/marketPrices';
import { useStock } from './StockContext';
import {
  cacheMarketPricesOffline,
  cachePlanOffline,
  clearPendingMarketAction,
  getOfflineMarketPrices,
  getOfflinePlan,
  getPendingMarketAction,
  getPendingMarketActions,
  queuePendingMarketAction,
  type PendingMarketAction,
} from '../lib/offlineDb';
import {
  applyPendingActionsToItems,
  coalescePendingAction,
  normalizePurchasePaid,
} from '../lib/offlineSync';
import {
  buildGroceryFromMeals,
  generatePlan,
  householdServings,
  lookupItemPrice,
  mealFieldsFromTemplate,
  priceMealTemplate,
  recalculateGroceryTotals,
  type PlannerInput,
} from '../lib/plannerEngine';
import type {
  GroceryItem,
  Market,
  MarketPrice,
  MealTemplate,
  Plan,
  PlannedMeal,
} from '../types/chowkart';
import { useAuth } from './AuthContext';
import { useCatalog } from './CatalogContext';
import { savedHealthConditions } from '../lib/healthConditions';
import { recipeIndex } from '../lib/listNeeds';
import { summariseListSync, type ListSyncSummary } from '../lib/listSync';
import { recipeForMeal } from '../lib/catalog';
import { currentFoodRules } from '../lib/dietarySafety';
import { isMissingPlanChoiceColumn, withoutPlanChoices } from '../lib/planChoices';
import { isLeftover, tidyPots, withPotLinks } from '../lib/potMode';


// ── Database helpers (Supabase) ────────────────────────────────────────────
const STAMPS = ['createdAt', 'updatedAt'];

async function dbUpdate(table: string, match: Record<string, string>, patch: object) {
  const res = await supabase.from(table).update(toRow(patch, STAMPS)).match(match).select('id');
  assertDbMutation(res, 'update', table, { exactRows: 1 });
}

async function dbUpsert(table: string, rows: object[], onConflict: string) {
  if (rows.length === 0) return;
  // Postgres refuses an upsert that names the same conflict key twice
  // ("ON CONFLICT DO UPDATE command cannot affect row a second time"), so keep
  // only the last row for each key before sending.
  const keyCols = onConflict.split(',').map((c) => c.trim());
  const byKey = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    const row = toRow(r, STAMPS) as Record<string, unknown>;
    byKey.set(keyCols.map((c) => String(row[c])).join('::'), row);
  }
  const unique = Array.from(byKey.values());
  const res = await supabase.from(table).upsert(unique, { onConflict }).select('id');
  assertDbMutation(res, 'save', table, { exactRows: unique.length });
}

async function dbDeleteChildren(
  table: 'grocery_items' | 'meals',
  planId: string,
  ids: string[],
  userId?: string
) {
  const uniqueIds = Array.from(new Set(ids));
  if (uniqueIds.length === 0) return;
  let q = supabase.from(table).delete().eq('plan_id', planId).in('id', uniqueIds);
  if (userId) q = q.eq('user_id', userId);
  const res = await q.select('id');
  assertDbMutation(res, 'delete', table, { exactRows: uniqueIds.length });
}

async function fetchPlans(userId: string): Promise<Plan[]> {
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  throwDbError(error, 'read', 'plans');
  return (data || []).map((r) => fromRow<Plan>(r));
}

async function fetchPlanChildren(
  userId: string,
  planId: string
): Promise<{ items: GroceryItem[]; meals: PlannedMeal[] }> {
  const [itemsRes, mealsRes] = await Promise.all([
    supabase
      .from('grocery_items')
      .select('*')
      .eq('user_id', userId)
      .eq('plan_id', planId)
      .order('created_at'),
    supabase
      .from('meals')
      .select('*')
      .eq('user_id', userId)
      .eq('plan_id', planId)
      .order('day_index'),
  ]);
  throwDbError(itemsRes.error, 'read', 'grocery_items');
  throwDbError(mealsRes.error, 'read', 'meals');
  return {
    items: (itemsRes.data || []).map((r) => fromRow<GroceryItem>(r)),
    meals: (mealsRes.data || []).map((r) => fromRow<PlannedMeal>(r)).sort(compareMeals),
  };
}

interface UndoEntry {
  label: string;
  groceryItems: GroceryItem[];
  meals: PlannedMeal[];
}

interface PlanContextValue {
  plans: Plan[];
  activePlan: Plan | null;
  groceryItems: GroceryItem[];
  meals: PlannedMeal[];
  markets: Market[];
  marketPrices: MarketPrice[];
  loadingPlan: boolean;
  syncState: 'synced' | 'syncing' | 'offline-cached';
  pendingSyncCount: number;
  canUndo: boolean;
  undoLabel: string | null;
  planNotice: string | null;
  setActivePlanId: (planId: string) => void;
  createAndActivatePlan: (input: Omit<PlannerInput, 'userId'>, planId?: string) => Promise<{
    plan: Plan;
    isOverBudget: boolean;
    overBudgetByMax: number;
  }>;
  updateGroceryItem: (itemId: string, patch: Partial<GroceryItem>, undoDesc?: string) => Promise<void>;
  addCustomGroceryItem: (item: {
    name: string;
    category: GroceryItem['category'];
    quantity: number;
    unit: string;
    unitPriceMin: number;
    unitPriceMax: number;
  }) => Promise<void>;
  removeGroceryItem: (itemId: string) => Promise<void>;
  replaceGroceryItem: (
    itemId: string,
    replacement: {
      name: string;
      category: GroceryItem['category'];
      quantity: number;
      unit: string;
      unitPriceMin: number;
      unitPriceMax: number;
    }
  ) => Promise<void>;
  undoLastGroceryAction: () => Promise<void>;
  toggleMarketPurchase: (itemId: string, isPurchased: boolean, actualPaid?: number | null) => Promise<void>;
  markMealCooked: (mealId: string) => Promise<{ missing: string[] }>;
  markMealNotCooked: (mealId: string) => Promise<void>;
  replacePlannedMeal: (mealId: string, template: MealTemplate) => Promise<void>;
  updateMealServings: (mealId: string, newServings: number) => Promise<void>;
  removePlannedMeal: (mealId: string) => Promise<void>;
  addManualMeal: (dayIndex: number, dayLabel: string, period: PlannedMeal['period'], template: MealTemplate) => Promise<void>;
  regenerateDayMeals: (dayIndex: number) => Promise<void>;
  regenerateEntirePlan: (overrides?: Partial<Omit<PlannerInput, 'userId'>>) => Promise<void>;
  /** Rebuilds the active list against today's kitchen stock and the staples you always have. */
  syncListWithStock: () => Promise<ListSyncSummary | null>;
  refreshMarketsAndPrices: () => Promise<void>;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export const PlanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, profile } = useAuth();
  const { stock, plannerStock, stockLoaded, setQuantities, addFromPurchase, removeFromPurchase } = useStock();
  const isOnline = useOnlineStatus();

  const [plans, setPlans] = useState<Plan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [groceryItems, setGroceryItems] = useState<GroceryItem[]>([]);
  // The latest list, so edits applied one after another (e.g. several Chowie cards) each start from the previous result.
  const itemsRef = useRef<GroceryItem[]>(groceryItems);
  itemsRef.current = groceryItems;
  const setItems = useCallback((next: GroceryItem[]) => {
    itemsRef.current = next;
    setGroceryItems(next);
  }, []);
  const [meals, setMeals] = useState<PlannedMeal[]>([]);
  // The latest meals, for the same reason: a second meal change in a row must build on the first.
  const mealsRef = useRef<PlannedMeal[]>(meals);
  mealsRef.current = meals;
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [markets, setMarkets] = useState<Market[]>(SAMPLE_MARKETS);
  const [marketPrices, setMarketPrices] = useState<MarketPrice[]>(SAMPLE_MARKET_PRICES);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [syncState, setSyncState] = useState<'synced' | 'syncing' | 'offline-cached'>('synced');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);

  const scopeUserId = resolveAccountScope(user, isGuest);
  const planGuardRef = useRef(createAccountGuard(scopeUserId));
  const childrenGuardRef = useRef(createAccountGuard(null));
  const dataScopeRef = useRef<AccountScope>(null);
  const lastScopeRef = useRef<AccountScope>(scopeUserId);
  const childrenLoadedForRef = useRef<string | null>(null);

  const activePlan = useMemo(() => {
    if (!scopeUserId || plans.length === 0) return null;
    const scoped = plans.filter((p) => isOwnedByScope(p.userId, scopeUserId));
    if (scoped.length === 0) return null;
    if (activePlanId) {
      const found = scoped.find((p) => p.id === activePlanId);
      if (found) return found;
    }
    return scoped.find((p) => p.status === 'active') || scoped[0];
  }, [plans, activePlanId, scopeUserId]);

  // Re-read prices whenever the food catalogue changes (new foods bring their own typical prices).
  const { version: catalogVersion, whenLoaded: catalogLoaded } = useCatalog();
  const refreshMarketsAndPrices = useCallback(async () => {
    if (!isOnline) {
      const cached = await getOfflineMarketPrices();
      const merged = cached.length > 0
        ? mergeMarketPrices(SAMPLE_MARKET_PRICES, cached)
        : [...SAMPLE_MARKET_PRICES];
      setMarketPrices(merged);
      return;
    }

    try {
      const [mktRes, priceRes] = await Promise.all([
        supabase.from('markets').select('*'),
        supabase
          .from('market_prices')
          .select('*')
          .eq('approval_status', 'approved')
          .order('recorded_at', { ascending: false }),
      ]);
      throwDbError(mktRes.error, 'read', 'markets');
      throwDbError(priceRes.error, 'read', 'market_prices');

      if (mktRes.data && mktRes.data.length > 0) {
        const remoteMarkets = mktRes.data.map((r) => fromRow<Market>(r));
        const mergedMarkets = [...SAMPLE_MARKETS];
        for (const rm of remoteMarkets) {
          const idx = mergedMarkets.findIndex((m) => m.id === rm.id);
          if (idx >= 0) mergedMarkets[idx] = rm;
          else mergedMarkets.push(rm);
        }
        setMarkets(mergedMarkets);
      } else {
        setMarkets([...SAMPLE_MARKETS]);
      }

      if (priceRes.data && priceRes.data.length > 0) {
        const remotePrices = priceRes.data.map((r) => fromRow<MarketPrice>(r));
        const mergedPrices = mergeMarketPrices(SAMPLE_MARKET_PRICES, remotePrices);
        setMarketPrices(mergedPrices);
        void cacheMarketPricesOffline(mergedPrices);
      } else {
        setMarketPrices([...SAMPLE_MARKET_PRICES]);
        void cacheMarketPricesOffline(SAMPLE_MARKET_PRICES);
      }
    } catch {
      const cached = await getOfflineMarketPrices();
      if (cached.length > 0) {
        setMarketPrices(mergeMarketPrices(SAMPLE_MARKET_PRICES, cached));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogVersion: SAMPLE_MARKET_PRICES changed
  }, [isOnline, catalogVersion]);

  useEffect(() => {
    void refreshMarketsAndPrices();
  }, [refreshMarketsAndPrices]);

  // Hydrate offline plan / fetch remote plans; immediately clear previous account
  // state on any account switch and drop stale in-flight responses.
  useEffect(() => {
    let cancelled = false;
    const switchedAccount =
      lastScopeRef.current !== scopeUserId ||
      (dataScopeRef.current !== null && dataScopeRef.current !== scopeUserId);

    lastScopeRef.current = scopeUserId;
    if (planGuardRef.current.currentScope() !== scopeUserId) {
      planGuardRef.current.setScope(scopeUserId);
      childrenGuardRef.current.setScope(null);
    }

    if (switchedAccount || !scopeUserId) {
      dataScopeRef.current = null;
      childrenLoadedForRef.current = null;
      setPlans([]);
      setActivePlanId(null);
      setGroceryItems([]);
      setMeals([]);
      setUndoStack([]);
      setPendingSyncCount(0);
    }

    if (!scopeUserId) {
      setLoadingPlan(false);
      return;
    }

    if (scopeUserId === 'guest') {
      setLoadingPlan(true);
      const ticket = planGuardRef.current.beginLoad('guest');
      void getOfflinePlan('guest_active').then((snap) => {
        if (cancelled || !planGuardRef.current.isLatestLoad(ticket)) return;
        dataScopeRef.current = 'guest';
        if (snap && isOwnedByScope(snap.plan.userId, 'guest')) {
          childrenLoadedForRef.current = `guest:${snap.plan.id}`;
          setPlans([snap.plan]);
          setActivePlanId(snap.plan.id);
          setGroceryItems(snap.groceryItems);
          setMeals(snap.meals);
        } else {
          childrenLoadedForRef.current = null;
          setPlans([]);
          setActivePlanId(null);
          setGroceryItems([]);
          setMeals([]);
        }
        setLoadingPlan(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const uid = scopeUserId;
    const ticket = planGuardRef.current.beginLoad(uid);
    setLoadingPlan(true);

    // Authenticated user: hydrate offline cache only when offline and still on the same account.
    const hydrateOfflineSnapshot = async () => {
      const snap = await getOfflinePlan(`user_${uid}_active`);
      if (cancelled || !planGuardRef.current.isLatestLoad(ticket)) return;
      dataScopeRef.current = uid;
      if (snap && isOwnedByScope(snap.plan.userId, uid)) {
        const pending = await getPendingMarketActions(uid);
        if (cancelled || !planGuardRef.current.isLatestLoad(ticket)) return;
        const mergedItems = applyPendingActionsToItems(snap.groceryItems, pending, snap.plan.id);
        childrenLoadedForRef.current = `${uid}:${snap.plan.id}`;
        setPlans([snap.plan]);
        setActivePlanId(snap.plan.id);
        setGroceryItems(mergedItems);
        setMeals(snap.meals);
        setPendingSyncCount(pending.length);
      }
      setSyncState('offline-cached');
    };

    if (!isOnline) {
      void hydrateOfflineSnapshot().finally(() => {
        if (!cancelled && planGuardRef.current.isLatestLoad(ticket)) {
          setLoadingPlan(false);
        }
      });
    } else {
      fetchPlans(uid)
        .then((nextPlans) => {
          if (cancelled || !planGuardRef.current.isLatestLoad(ticket)) return;
          const safePlans = nextPlans.filter((p) => isOwnedByScope(p.userId, uid));
          dataScopeRef.current = uid;
          setPlans(safePlans);
          if (safePlans.length === 0) {
            childrenLoadedForRef.current = null;
            setActivePlanId(null);
            setGroceryItems([]);
            setMeals([]);
          }
          setSyncState('synced');
        })
        .catch(async () => {
          if (!cancelled && planGuardRef.current.isLatestLoad(ticket)) {
            await hydrateOfflineSnapshot();
          }
        })
        .finally(() => {
          if (!cancelled && planGuardRef.current.isLatestLoad(ticket)) {
            setLoadingPlan(false);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [scopeUserId, isOnline]);

  // Load the active plan's grocery items and meals (guarded by both account and plan id)
  const activePlanKey = activePlan?.id ?? null;
  const activePlanOwner = activePlan?.userId ?? null;
  useEffect(() => {
    if (!user || isGuest || !activePlanKey || !isOwnedByScope(activePlanOwner, user.uid) || !isOnline) {
      return;
    }
    let cancelled = false;
    const uid = user.uid;
    const childKey = `${uid}:${activePlanKey}`;
    if (childrenLoadedForRef.current !== childKey) {
      setGroceryItems([]);
      setMeals([]);
    }
    childrenGuardRef.current.setScope(childKey);
    const childTicket = childrenGuardRef.current.beginLoad(childKey);
    const acctTicket = planGuardRef.current.captureAccount();

    Promise.all([fetchPlanChildren(uid, activePlanKey), getPendingMarketActions(uid)])
      .then(([{ items, meals: loadedMeals }, pending]) => {
        if (
          cancelled ||
          !childrenGuardRef.current.isLatestLoad(childTicket) ||
          !planGuardRef.current.isSameAccount(acctTicket)
        ) {
          return;
        }
        const scopedItems = items.filter((i) => i.planId === activePlanKey && isOwnedByScope(i.userId, uid));
        // Overlay any not-yet-flushed offline edits so a fast remote SELECT
        // never wipes offline tick-offs/edits or corrupts the IndexedDB cache.
        const mergedItems = applyPendingActionsToItems(scopedItems, pending, activePlanKey);
        childrenLoadedForRef.current = childKey;
        setGroceryItems(mergedItems);
        setMeals(loadedMeals.filter((m) => m.planId === activePlanKey && isOwnedByScope(m.userId, uid)));
      })
      .catch((err) => {
        if (!cancelled && childrenGuardRef.current.isLatestLoad(childTicket)) {
          console.error(err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, isGuest, activePlanKey, activePlanOwner, isOnline]);

  // Keep the offline copy of the active plan up to date ONLY when plan and its
  // loaded children belong to the currently signed-in account.
  useEffect(() => {
    if (!user || isGuest || !activePlan) return;
    const uid = user.uid;
    const expectedKey = `${uid}:${activePlan.id}`;
    if (
      !isOwnedByScope(activePlan.userId, uid) ||
      dataScopeRef.current !== uid ||
      childrenLoadedForRef.current !== expectedKey ||
      !groceryItems.every((i) => i.planId === activePlan.id) ||
      !meals.every((m) => m.planId === activePlan.id)
    ) {
      return;
    }
    void cachePlanOffline(`user_${uid}_active`, activePlan, groceryItems, meals);
  }, [user, isGuest, activePlan, groceryItems, meals]);

  // Replay pending offline edits & purchase toggles when online (strictly scoped to active account)
  const flushingRef = useRef(false);
  useEffect(() => {
    if (!isOnline || !user || isGuest) return;
    let active = true;
    const uid = user.uid;
    const acctTicket = planGuardRef.current.captureAccount();

    async function flushPending() {
      if (flushingRef.current) return;
      flushingRef.current = true;
      try {
        const pending = await getPendingMarketActions(uid);
        if (!active || !planGuardRef.current.isSameAccount(acctTicket)) return;
        setPendingSyncCount(pending.length);
        if (pending.length === 0) return;

        setSyncState('syncing');
        const touchedPlanIds = new Set<string>();
        for (const act of pending) {
          if (!active || !planGuardRef.current.isSameAccount(acctTicket)) return;
          try {
            const op = act.op ?? 'toggle_purchase';
            if (op === 'delete_item') {
              const delRes = await supabase
                .from('grocery_items')
                .delete()
                .eq('plan_id', act.planId)
                .eq('id', act.itemId)
                .eq('user_id', uid);
              throwDbError(delRes.error, 'delete', 'grocery_items');
            } else if (op === 'upsert_item' && act.item) {
              await dbUpsert('grocery_items', [act.item], 'plan_id,id');
            } else {
              await dbUpdate(
                'grocery_items',
                { plan_id: act.planId, id: act.itemId, user_id: uid },
                { isPurchased: act.isPurchased, actualPaid: act.isPurchased ? act.actualPaid : null }
              );
            }
            await clearPendingMarketAction(act.id);
            touchedPlanIds.add(act.planId);
          } catch {
            // leave in queue for next retry
          }
        }

        // Recalculate and sync plan totals in Supabase for every flushed plan.
        for (const pid of touchedPlanIds) {
          if (!active || !planGuardRef.current.isSameAccount(acctTicket)) return;
          try {
            const [{ items: freshItems }, planRowRes] = await Promise.all([
              fetchPlanChildren(uid, pid),
              supabase.from('plans').select('total_budget').eq('id', pid).eq('user_id', uid).maybeSingle(),
            ]);
            const budget = Number(planRowRes.data?.total_budget) || 0;
            const totals = recalculateGroceryTotals(freshItems, budget);
            await dbUpdate('plans', { id: pid, user_id: uid }, {
              estimatedMinTotal: totals.estimatedMinTotal,
              estimatedMaxTotal: totals.estimatedMaxTotal,
              actualSpentTotal: totals.actualSpentTotal,
              itemCount: freshItems.length,
              purchasedCount: totals.purchasedCount,
            });
          } catch {
            // non-fatal: plan totals will refresh on next online edit
          }
        }

        const remaining = await getPendingMarketActions(uid);
        if (active && planGuardRef.current.isSameAccount(acctTicket)) {
          setPendingSyncCount(remaining.length);
          setSyncState(remaining.length > 0 ? 'offline-cached' : 'synced');
        }
      } finally {
        flushingRef.current = false;
      }
    }

    void flushPending();
    return () => {
      active = false;
    };
  }, [isOnline, user, isGuest]);

  const persistPlanTotals = useCallback(
    async (plan: Plan, items: GroceryItem[]) => {
      const acctTicket = planGuardRef.current.captureAccount();
      const totals = recalculateGroceryTotals(items, plan.totalBudget);
      const updatedPlan: Plan = {
        ...plan,
        estimatedMinTotal: totals.estimatedMinTotal,
        estimatedMaxTotal: totals.estimatedMaxTotal,
        actualSpentTotal: totals.actualSpentTotal,
        itemCount: items.length,
        purchasedCount: totals.purchasedCount,
      };

      if (isGuest || !user) {
        if (!planGuardRef.current.isSameAccount(acctTicket)) return;
        setPlans((prev) => prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)));
        await cachePlanOffline('guest_active', updatedPlan, items, meals);
        return;
      }

      if (!isOwnedByScope(plan.userId, user.uid) || !planGuardRef.current.isSameAccount(acctTicket)) return;

      if (!isOnline) {
        setPlans((prev) => prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)));
        await cachePlanOffline(`user_${user.uid}_active`, updatedPlan, items, meals);
        return;
      }

      let previousPlans: Plan[] | null = null;
      setPlans((prev) => {
        previousPlans = prev;
        return prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p));
      });
      try {
        await dbUpdate('plans', { id: plan.id, user_id: user.uid }, {
          estimatedMinTotal: totals.estimatedMinTotal,
          estimatedMaxTotal: totals.estimatedMaxTotal,
          actualSpentTotal: totals.actualSpentTotal,
          itemCount: items.length,
          purchasedCount: totals.purchasedCount,
        });
      } catch (err) {
        if (previousPlans && planGuardRef.current.isSameAccount(acctTicket)) {
          setPlans(previousPlans);
        }
        throw err;
      }
    },
    [isGuest, isOnline, meals, user]
  );

  const createAndActivatePlan = useCallback(
    async (input: Omit<PlannerInput, 'userId'>, planId?: string) => {
      const acctTicket = planGuardRef.current.captureAccount();
      const uid = user?.uid || 'guest';
      await stockLoaded();
      // Use what's already in the kitchen: buy only the rest, cook food about to expire first.
      const generated = generatePlan({ ...plannerStock(), preferCuisines: preferredCuisines(profile), healthConditions: savedHealthConditions(profile), householdChildAges: profile?.householdChildAges, ...input, userId: uid }, marketPrices, planId);
      setPlanNotice([generated.cuisineNote, generated.varietyNote, generated.healthNote].filter(Boolean).join(' ') || null);
      if (generated.noCompatibleMeals) {
        throw new Error(
          'No meals match your allergies, diet and dislikes yet. Please adjust your selections and try again.'
        );
      }
      if (generated.groceryItems.length === 0 && generated.meals.length === 0) {
        throw new Error(
          generated.budgetMessage ||
            'This budget is too small to build a grocery list or meal plan at current market prices. Increase your budget or shorten the number of days.'
        );
      }

      if (isGuest || !user) {
        if (!planGuardRef.current.isSameAccount(acctTicket)) {
          return {
            plan: generated.plan,
            isOverBudget: generated.isOverBudget,
            overBudgetByMax: generated.overBudgetByMax,
          };
        }
        dataScopeRef.current = 'guest';
        childrenLoadedForRef.current = `guest:${generated.plan.id}`;
        setPlans([generated.plan]);
        setActivePlanId(generated.plan.id);
        setGroceryItems(generated.groceryItems);
        setMeals(generated.meals);
        setUndoStack([]);
        await cachePlanOffline('guest_active', generated.plan, generated.groceryItems, generated.meals);
        return {
          plan: generated.plan,
          isOverBudget: generated.isOverBudget,
          overBudgetByMax: generated.overBudgetByMax,
        };
      }

      setSyncState('syncing');
      try {
        // The plan row must exist before its items and meals (access rules check it).
        try {
          await dbUpsert('plans', [generated.plan], 'id');
        } catch (err) {
          if (!isMissingPlanChoiceColumn(err)) throw err;
          await dbUpsert('plans', [withoutPlanChoices(generated.plan)], 'id');
        }
        await Promise.all([
          dbUpsert('grocery_items', generated.groceryItems, 'plan_id,id'),
          dbUpsert('meals', generated.meals, 'plan_id,id'),
        ]);
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          dataScopeRef.current = uid;
          childrenLoadedForRef.current = `${uid}:${generated.plan.id}`;
          setPlans((prev) => [generated.plan, ...prev.filter((p) => p.id !== generated.plan.id)]);
          setActivePlanId(generated.plan.id);
          setGroceryItems(generated.groceryItems);
          setMeals(generated.meals);
          setUndoStack([]);
          setSyncState('synced');
        }
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setSyncState('synced');
        }
        throw err;
      }

      return {
        plan: generated.plan,
        isOverBudget: generated.isOverBudget,
        overBudgetByMax: generated.overBudgetByMax,
      };
    },
    [isGuest, marketPrices, plannerStock, profile, stockLoaded, user]
  );

  const queueOfflineEdit = useCallback(
    async (action: PendingMarketAction) => {
      const existing = await getPendingMarketAction(action.id);
      const coalesced = coalescePendingAction(existing, action);
      await queuePendingMarketAction(coalesced);
      const pending = await getPendingMarketActions(action.userId);
      setPendingSyncCount(pending.length);
      setSyncState('offline-cached');
    },
    []
  );

  const pushUndo = useCallback(
    (label: string) => {
      setUndoStack((prev) => [...prev.slice(-9), { label, groceryItems: itemsRef.current, meals }]);
    },
    [meals]
  );

  const updateGroceryItem = useCallback(
    async (itemId: string, patch: Partial<GroceryItem>, undoDesc?: string) => {
      if (!activePlan) return;
      const acctTicket = planGuardRef.current.captureAccount();
      const previousItems = itemsRef.current;
      if (undoDesc) pushUndo(undoDesc);

      const nextItems = updateGroceryLine(itemsRef.current, itemId, patch, activePlan.marketId, marketPrices);

      setItems(nextItems);
      const updatedTarget = nextItems.find((i) => i.id === itemId);

      try {
        if (!isGuest && user && updatedTarget) {
          if (isOnline) {
            await dbUpdate('grocery_items', { plan_id: activePlan.id, id: itemId, user_id: user.uid }, {
              name: updatedTarget.name,
              category: updatedTarget.category,
              quantity: updatedTarget.quantity,
              unit: updatedTarget.unit,
              unitPriceMin: updatedTarget.unitPriceMin,
              unitPriceMax: updatedTarget.unitPriceMax,
              lineTotalMin: updatedTarget.lineTotalMin,
              lineTotalMax: updatedTarget.lineTotalMax,
              isPurchased: updatedTarget.isPurchased,
              actualPaid: updatedTarget.actualPaid,
            });
          } else {
            await queueOfflineEdit({
              id: `${activePlan.id}_${itemId}`,
              userId: user.uid,
              planId: activePlan.id,
              itemId,
              op: 'upsert_item',
              isPurchased: updatedTarget.isPurchased,
              actualPaid: updatedTarget.actualPaid,
              item: updatedTarget,
              queuedAt: new Date().toISOString(),
            });
          }
        }
        await persistPlanTotals(activePlan, nextItems);
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setItems(previousItems);
        }
        throw err;
      }

      // A bought line already sits in kitchen stock at its old amount; keep the two in step.
      const before = previousItems.find((i) => i.id === itemId);
      if (
        updatedTarget?.isPurchased &&
        before &&
        (before.quantity !== updatedTarget.quantity || before.unit !== updatedTarget.unit) &&
        planGuardRef.current.isSameAccount(acctTicket)
      ) {
        try {
          await addFromPurchase(activePlan.id, updatedTarget);
        } catch (err) {
          console.error('Could not update kitchen stock', err);
        }
      }
    },
    [activePlan, addFromPurchase, isGuest, isOnline, marketPrices, persistPlanTotals, pushUndo, queueOfflineEdit, setItems, user]
  );

  const addCustomGroceryItem = useCallback(
    async (item: {
      name: string;
      category: GroceryItem['category'];
      quantity: number;
      unit: string;
      unitPriceMin: number;
      unitPriceMax: number;
    }) => {
      if (!activePlan) return;
      const acctTicket = planGuardRef.current.captureAccount();
      const previousItems = itemsRef.current;
      pushUndo(`Added ${item.name}`);

      const newItem: GroceryItem = {
        id: `gi_custom_${Date.now()}`,
        planId: activePlan.id,
        userId: user?.uid || 'guest',
        name: item.name.trim(),
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        unitPriceMin: item.unitPriceMin,
        unitPriceMax: Math.max(item.unitPriceMin, item.unitPriceMax),
        lineTotalMin: Math.round(item.quantity * item.unitPriceMin),
        lineTotalMax: Math.round(item.quantity * Math.max(item.unitPriceMin, item.unitPriceMax)),
        priceSource: 'Community Unverified',
        priceUpdatedAt: new Date().toISOString().slice(0, 10),
        isPurchased: false,
        actualPaid: null,
        linkedMealIds: [],
        isCustom: true,
      };

      const nextItems = [...itemsRef.current, newItem];
      setItems(nextItems);

      try {
        if (!isGuest && user) {
          if (isOnline) {
            await dbUpsert('grocery_items', [newItem], 'plan_id,id');
          } else {
            await queueOfflineEdit({
              id: `${activePlan.id}_${newItem.id}`,
              userId: user.uid,
              planId: activePlan.id,
              itemId: newItem.id,
              op: 'upsert_item',
              isPurchased: false,
              actualPaid: null,
              item: newItem,
              queuedAt: new Date().toISOString(),
            });
          }
        }
        await persistPlanTotals(activePlan, nextItems);
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setItems(previousItems);
        }
        throw err;
      }
    },
    [activePlan, isGuest, isOnline, persistPlanTotals, pushUndo, queueOfflineEdit, setItems, user]
  );

  const removeGroceryItem = useCallback(
    async (itemId: string) => {
      if (!activePlan) return;
      const target = itemsRef.current.find((i) => i.id === itemId);
      if (!target) return;
      const acctTicket = planGuardRef.current.captureAccount();
      const previousItems = itemsRef.current;
      pushUndo(`Removed ${target.name}`);

      const nextItems = removeGroceryLine(itemsRef.current, itemId);
      setItems(nextItems);

      try {
        if (!isGuest && user) {
          if (isOnline) {
            await dbDeleteChildren('grocery_items', activePlan.id, [itemId], user.uid);
          } else {
            await queueOfflineEdit({
              id: `${activePlan.id}_${itemId}`,
              userId: user.uid,
              planId: activePlan.id,
              itemId,
              op: 'delete_item',
              isPurchased: false,
              actualPaid: null,
              queuedAt: new Date().toISOString(),
            });
          }
        }
        await persistPlanTotals(activePlan, nextItems);
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setItems(previousItems);
        }
        throw err;
      }
    },
    [activePlan, isGuest, isOnline, persistPlanTotals, pushUndo, queueOfflineEdit, setItems, user]
  );

  const replaceGroceryItem = useCallback(
    async (
      itemId: string,
      replacement: {
        name: string;
        category: GroceryItem['category'];
        quantity: number;
        unit: string;
        unitPriceMin: number;
        unitPriceMax: number;
      }
    ) => {
      if (!activePlan) return;
      const target = itemsRef.current.find((i) => i.id === itemId);
      if (!target) return;
      const acctTicket = planGuardRef.current.captureAccount();
      const previousItems = itemsRef.current;
      pushUndo(`Replaced ${target.name} with ${replacement.name}`);

      const nextItems = replaceGroceryLine(itemsRef.current, itemId, replacement);
      setItems(nextItems);
      const updated = nextItems.find((i) => i.id === itemId);

      try {
        if (!isGuest && user && updated) {
          if (isOnline) {
            await dbUpdate('grocery_items', { plan_id: activePlan.id, id: itemId, user_id: user.uid }, {
              name: updated.name,
              category: updated.category,
              quantity: updated.quantity,
              unit: updated.unit,
              unitPriceMin: updated.unitPriceMin,
              unitPriceMax: updated.unitPriceMax,
              lineTotalMin: updated.lineTotalMin,
              lineTotalMax: updated.lineTotalMax,
            });
          } else {
            await queueOfflineEdit({
              id: `${activePlan.id}_${itemId}`,
              userId: user.uid,
              planId: activePlan.id,
              itemId,
              op: 'upsert_item',
              isPurchased: updated.isPurchased,
              actualPaid: updated.actualPaid,
              item: updated,
              queuedAt: new Date().toISOString(),
            });
          }
        }
        await persistPlanTotals(activePlan, nextItems);
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setItems(previousItems);
        }
        throw err;
      }
    },
    [activePlan, isGuest, isOnline, persistPlanTotals, pushUndo, queueOfflineEdit, setItems, user]
  );

  const undoLastGroceryAction = useCallback(async () => {
    if (!activePlan || undoStack.length === 0) return;
    const acctTicket = planGuardRef.current.captureAccount();
    const previousItems = groceryItems;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setItems(last.groceryItems);

    try {
      if (!isGuest && user) {
        const staleIds = groceryItems
          .filter((cur) => !last.groceryItems.some((prev) => prev.id === cur.id))
          .map((cur) => cur.id);
        if (isOnline) {
          await dbDeleteChildren('grocery_items', activePlan.id, staleIds, user.uid);
          await dbUpsert('grocery_items', last.groceryItems, 'plan_id,id');
        } else {
          const now = new Date().toISOString();
          for (const staleId of staleIds) {
            await queueOfflineEdit({
              id: `${activePlan.id}_${staleId}`,
              userId: user.uid,
              planId: activePlan.id,
              itemId: staleId,
              op: 'delete_item',
              isPurchased: false,
              actualPaid: null,
              queuedAt: now,
            });
          }
          for (const restored of last.groceryItems) {
            await queueOfflineEdit({
              id: `${activePlan.id}_${restored.id}`,
              userId: user.uid,
              planId: activePlan.id,
              itemId: restored.id,
              op: 'upsert_item',
              isPurchased: restored.isPurchased,
              actualPaid: restored.actualPaid,
              item: restored,
              queuedAt: now,
            });
          }
        }
      }
      await persistPlanTotals(activePlan, last.groceryItems);
    } catch (err) {
      if (planGuardRef.current.isSameAccount(acctTicket)) {
        setGroceryItems(previousItems);
      }
      throw err;
    }
  }, [activePlan, groceryItems, isGuest, isOnline, persistPlanTotals, queueOfflineEdit, setItems, undoStack, user]);

  const toggleMarketPurchase = useCallback(
    async (itemId: string, isPurchased: boolean, actualPaid?: number | null) => {
      if (!activePlan) return;
      const acctTicket = planGuardRef.current.captureAccount();
      const previousItems = groceryItems;
      const target = groceryItems.find((i) => i.id === itemId);
      const nextPaid = normalizePurchasePaid(isPurchased, actualPaid, target?.actualPaid);
      const nextItems = groceryItems.map((i) =>
        i.id === itemId
          ? {
              ...i,
              isPurchased,
              actualPaid: nextPaid,
            }
          : i
      );
      setGroceryItems(nextItems);

      const syncKitchenStock = async () => {
        // Bought food goes into kitchen stock; un-ticking takes it back out.
        if (target && target.isPurchased !== isPurchased) {
          try {
            if (isPurchased) await addFromPurchase(activePlan.id, { ...target, isPurchased });
            else await removeFromPurchase(activePlan.id, itemId);
          } catch (err) {
            console.error('Could not update kitchen stock', err);
          }
        }
      };

      if (isGuest || !user) {
        await syncKitchenStock();
        if (!planGuardRef.current.isSameAccount(acctTicket)) return;
        await persistPlanTotals(activePlan, nextItems);
        return;
      }

      if (!isOnline) {
        await syncKitchenStock();
        if (!planGuardRef.current.isSameAccount(acctTicket)) return;
        await queueOfflineEdit({
          id: `${activePlan.id}_${itemId}`,
          userId: user.uid,
          planId: activePlan.id,
          itemId,
          op: 'toggle_purchase',
          isPurchased,
          actualPaid: nextPaid,
          queuedAt: new Date().toISOString(),
        });
        if (!planGuardRef.current.isSameAccount(acctTicket)) return;
        await persistPlanTotals(activePlan, nextItems);
        return;
      }

      try {
        await dbUpdate(
          'grocery_items',
          { plan_id: activePlan.id, id: itemId, user_id: user.uid },
          { isPurchased, actualPaid: nextPaid }
        );
        if (!planGuardRef.current.isSameAccount(acctTicket)) return;
        await persistPlanTotals(activePlan, nextItems);
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setGroceryItems(previousItems);
        }
        throw err;
      }

      if (!planGuardRef.current.isSameAccount(acctTicket)) return;
      await syncKitchenStock();
    },
    [activePlan, addFromPurchase, groceryItems, isGuest, isOnline, meals, persistPlanTotals, removeFromPurchase, user]
  );

  /** Mark a meal as cooked: its ingredients come out of kitchen stock (oldest use-by first). */
  const markMealCooked = useCallback(
    async (mealId: string): Promise<{ missing: string[] }> => {
      const meal = meals.find((m) => m.id === mealId);
      if (!activePlan || !meal || meal.cookedAt) return { missing: [] };
      const acctTicket = planGuardRef.current.captureAccount();
      const previousMeals = meals;
      const template = recipeForMeal(meal);
      // A leftover was paid for and taken from stock with its pot, so eating it takes nothing more.
      if (!template && !isLeftover(meal)) return { missing: [] };
      const pantryLower = new Set((activePlan.pantryItems || []).map((p) => p.toLowerCase()));
      const cooking = template ? planCooking(stock, template, meal.servings) : { updates: [], taken: [], missing: [] };
      if (cooking.updates.length) await setQuantities(cooking.updates);
      if (!planGuardRef.current.isSameAccount(acctTicket)) return { missing: [] };
      const patch = { cookedAt: new Date().toISOString(), stockDeductions: cooking.taken };
      setMeals((prev) => prev.map((m) => (m.id === mealId ? { ...m, ...patch } : m)));
      try {
        if (!isGuest && user && isOnline) {
          await dbUpdate('meals', { plan_id: activePlan.id, id: mealId, user_id: user.uid }, patch);
        }
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setMeals(previousMeals);
        }
        throw err;
      }
      // Staples the user always keeps (seasoning, salt…) aren't tracked, so don't report them missing.
      return { missing: cooking.missing.filter((n) => !pantryLower.has(n.toLowerCase())) };
    },
    [activePlan, isGuest, isOnline, meals, setQuantities, stock, user]
  );

  /** Undo "cooked": put back exactly what was taken from stock. */
  const markMealNotCooked = useCallback(
    async (mealId: string) => {
      const meal = meals.find((m) => m.id === mealId);
      if (!activePlan || !meal || !meal.cookedAt) return;
      const acctTicket = planGuardRef.current.captureAccount();
      const previousMeals = meals;
      await setQuantities(restoreCooking(stock, meal.stockDeductions || []));
      if (!planGuardRef.current.isSameAccount(acctTicket)) return;
      const patch = { cookedAt: null, stockDeductions: [] };
      setMeals((prev) => prev.map((m) => (m.id === mealId ? { ...m, ...patch } : m)));
      try {
        if (!isGuest && user && isOnline) {
          await dbUpdate('meals', { plan_id: activePlan.id, id: mealId, user_id: user.uid }, patch);
        }
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          setMeals(previousMeals);
        }
        throw err;
      }
    },
    [activePlan, isGuest, isOnline, meals, setQuantities, stock, user]
  );

  const syncMealsAndGroceries = useCallback(
    async (plan: Plan, nextMeals: PlannedMeal[]): Promise<GroceryItem[]> => {
      const acctTicket = planGuardRef.current.captureAccount();
      await catalogLoaded();
      // Read the latest meals and list after the wait, not the ones this render saw.
      const previousMeals = mealsRef.current;
      const previousItems = itemsRef.current;
      const { stockOnHand } = plannerStock(plan.id);
      const templateByName = recipeIndex();
      // Pot mode: keep each pot and its leftovers in step with the edit (lib/potMode).
      const potsInStep = tidyPots(nextMeals, (meal, servings) => {
        const tpl = recipeForMeal(meal);
        return tpl ? { ...meal, ...priceMealTemplate(tpl, servings, plan.pantryItems || [], plan.marketId, marketPrices) } : meal;
      });
      const annotatedMeals = potsInStep.map((m) => ({ ...m, recipeId: m.recipeId || templateByName.get(m.name)?.id }));
      annotateStockPantry(
        annotatedMeals,
        templateByName,
        plan.pantryItems || [],
        stockOnHand,
        plan.marketId,
        marketPrices
      );

      const nextItems = buildGroceryFromMeals(
        plan.id,
        plan.userId,
        annotatedMeals,
        templateByName,
        plan.pantryItems || [],
        plan.marketId,
        marketPrices,
        previousItems,
        stockOnHand
      );

      mealsRef.current = annotatedMeals;
      setMeals(annotatedMeals);
      setItems(nextItems);

      try {
        if (!isGuest && user && isOnline) {
          // Save the new list first, then the meals, and only then remove rows
          // that dropped out. If a save fails, nothing has been deleted yet and
          // the meals still match the saved list, so a reload shows a whole plan.
          await dbUpsert('grocery_items', nextItems, 'plan_id,id');
          await dbUpsert('meals', annotatedMeals, 'plan_id,id');
          await Promise.all([
            dbDeleteChildren(
              'meals',
              plan.id,
              previousMeals.filter((old) => !annotatedMeals.some((m) => m.id === old.id)).map((old) => old.id),
              user.uid
            ),
            dbDeleteChildren(
              'grocery_items',
              plan.id,
              previousItems.filter((old) => !nextItems.some((gi) => gi.id === old.id)).map((old) => old.id),
              user.uid
            ),
          ]);
        }

        await persistPlanTotals(plan, nextItems);
      } catch (err) {
        if (planGuardRef.current.isSameAccount(acctTicket)) {
          mealsRef.current = previousMeals;
          setMeals(previousMeals);
          setItems(previousItems);
        }
        throw err;
      }
      return nextItems;
    },
    [catalogLoaded, isGuest, isOnline, marketPrices, persistPlanTotals, plannerStock, setItems, user]
  );

  // One pantry: the staples you always have (profile) plus today's kitchen stock
  // decide what the active list still needs. The plan keeps a copy of the staples,
  // so it is brought up to date first, then the list is rebuilt from the same meals.
  const syncListWithStock = useCallback(async (): Promise<ListSyncSummary | null> => {
    if (!activePlan) return null;
    const pantryItems = profile?.pantryItems ?? activePlan.pantryItems ?? [];
    const plan: Plan = { ...activePlan, pantryItems };
    const before = groceryItems;
    if (!isGuest && user && isOnline) {
      await dbUpdate('plans', { id: plan.id, user_id: user.uid }, { pantryItems });
    }
    const after = await syncMealsAndGroceries(plan, meals);
    return summariseListSync(before, after);
  }, [activePlan, groceryItems, isGuest, isOnline, meals, profile, syncMealsAndGroceries, user]);

  const replacePlannedMeal = useCallback(
    async (mealId: string, template: MealTemplate) => {
      if (!activePlan) return;
      const nextMeals = mealsRef.current.map((m) =>
        m.id !== mealId
          ? m
          : withPotLinks(m, {
              ...m,
              ...mealFieldsFromTemplate(
                template,
                m.servings,
                activePlan.pantryItems || [],
                activePlan.marketId,
                marketPrices
              ),
            })
      );

      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, syncMealsAndGroceries]
  );

  const updateMealServings = useCallback(
    async (mealId: string, newServings: number) => {
      if (!activePlan) return;
      const clamped = Math.max(1, Math.min(20, newServings));
      const nextMeals = mealsRef.current.map((m) => {
        if (m.id !== mealId) return m;
        const tpl = recipeForMeal(m);
        if (!tpl) return { ...m, servings: clamped };
        return {
          ...m,
          servings: clamped,
          ...priceMealTemplate(tpl, clamped, activePlan.pantryItems || [], activePlan.marketId, marketPrices),
        };
      });
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, syncMealsAndGroceries]
  );

  const removePlannedMeal = useCallback(
    async (mealId: string) => {
      if (!activePlan) return;
      const nextMeals = mealsRef.current.filter((m) => m.id !== mealId);
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, syncMealsAndGroceries]
  );

  const addManualMeal = useCallback(
    async (dayIndex: number, dayLabel: string, period: PlannedMeal['period'], template: MealTemplate) => {
      if (!activePlan) return;
      const servings = householdServings(activePlan.householdAdults, activePlan.householdChildren, profile?.householdChildAges);
      const newMeal: PlannedMeal = {
        id: `meal_${activePlan.id}_${dayIndex}_${period.toLowerCase()}_${Date.now()}`,
        planId: activePlan.id,
        userId: activePlan.userId,
        dayIndex,
        dayLabel,
        period,
        ...mealFieldsFromTemplate(template, servings, activePlan.pantryItems || [], activePlan.marketId, marketPrices),
      };
      const filtered = mealsRef.current.filter((m) => !(m.dayIndex === dayIndex && m.period === period));
      const nextMeals = [...filtered, newMeal].sort(compareMeals);
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, profile?.householdChildAges, syncMealsAndGroceries]
  );

  const regenerateDayMeals = useCallback(
    async (dayIndex: number) => {
      if (!activePlan) return;
      const dayMeals = mealsRef.current.filter((m) => m.dayIndex === dayIndex);
      const dayLabel = dayMeals[0]?.dayLabel || `Day ${dayIndex + 1}`;
      const fresh = generatePlan(
        {
          ...plannerStock(),
          preferCuisines: preferredCuisines(profile),
          healthConditions: savedHealthConditions(profile),
          userId: activePlan.userId,
          // One day's share of the budget, so the fresh day matches the rest of the plan.
          totalBudget: Math.round(activePlan.totalBudget / Math.max(1, activePlan.durationDays)),
          durationDays: 1,
          selectedDays: [dayLabel],
          householdAdults: activePlan.householdAdults,
          householdChildren: activePlan.householdChildren,
          householdChildAges: profile?.householdChildAges,
          locationArea: activePlan.locationArea,
          marketId: activePlan.marketId,
          marketName: activePlan.marketName,
          ...currentFoodRules(profile, activePlan),
          pantryItems: activePlan.pantryItems,
          focusMode: activePlan.focusMode,
          cookingStyle: activePlan.cookingStyle,
          mealPeriods: activePlan.mealPeriods,
        },
        marketPrices,
        activePlan.id
      );
      if (fresh.noCompatibleMeals) return;

      const rotatedMeals = fresh.meals.map((fm, idx) => ({
        ...fm,
        id: `meal_${activePlan.id}_${dayIndex}_${fm.period.toLowerCase()}_${Date.now()}_${idx}`,
        dayIndex,
        dayLabel,
      }));
      const remaining = mealsRef.current.filter((m) => m.dayIndex !== dayIndex);
      const nextMeals = [...remaining, ...rotatedMeals].sort(compareMeals);
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, plannerStock, profile, syncMealsAndGroceries]
  );

  const regenerateEntirePlan = useCallback(
    async (overrides?: Partial<Omit<PlannerInput, 'userId'>>) => {
      // Profile first: the active plan's copy of allergies and dislikes can be stale.
      const rules = currentFoodRules(profile, activePlan);
      const base: Omit<PlannerInput, 'userId'> = {
        totalBudget: overrides?.totalBudget ?? activePlan?.totalBudget ?? profile?.defaultBudgetNgn ?? 15000,
        durationDays: overrides?.durationDays ?? activePlan?.durationDays ?? profile?.defaultDurationDays ?? 5,
        selectedDays: overrides?.selectedDays ?? activePlan?.selectedDays ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        householdAdults: overrides?.householdAdults ?? activePlan?.householdAdults ?? profile?.householdAdults ?? 1,
        householdChildren: overrides?.householdChildren ?? activePlan?.householdChildren ?? profile?.householdChildren ?? 0,
        householdChildAges: overrides?.householdChildAges ?? profile?.householdChildAges,
        locationArea: overrides?.locationArea ?? activePlan?.locationArea ?? profile?.locationArea ?? 'Ikeja / Ojodu / Berger',
        marketId: overrides?.marketId ?? activePlan?.marketId ?? profile?.preferredMarketId ?? markets[0]?.id ?? DEFAULT_MARKET_ID,
        marketName: overrides?.marketName ?? activePlan?.marketName ?? profile?.preferredMarketName ?? markets[0]?.name ?? 'Mile 12 International Market',
        dietType: overrides?.dietType ?? rules.dietType,
        allergies: overrides?.allergies ?? rules.allergies,
        dislikes: overrides?.dislikes ?? rules.dislikes,
        pantryItems: overrides?.pantryItems ?? activePlan?.pantryItems ?? profile?.pantryItems ?? [],
        // Keep the choices the plan was built with (budget strategy, cooking rhythm, meals a day).
        focusMode: overrides?.focusMode ?? activePlan?.focusMode ?? 'balanced',
        cookingStyle: overrides?.cookingStyle ?? activePlan?.cookingStyle ?? 'all',
        mealPeriods: overrides?.mealPeriods ?? activePlan?.mealPeriods,
      };
      await createAndActivatePlan(base);
    },
    [activePlan, createAndActivatePlan, profile]
  );

  return (
    <PlanContext.Provider
      value={{
        plans,
        activePlan,
        groceryItems,
        meals,
        markets,
        marketPrices,
        loadingPlan,
        syncState,
        pendingSyncCount,
        canUndo: undoStack.length > 0,
        undoLabel: undoStack[undoStack.length - 1]?.label || null,
        planNotice,
        setActivePlanId,
        createAndActivatePlan,
        updateGroceryItem,
        addCustomGroceryItem,
        removeGroceryItem,
        replaceGroceryItem,
        undoLastGroceryAction,
        toggleMarketPurchase,
        markMealCooked,
        markMealNotCooked,
        replacePlannedMeal,
        updateMealServings,
        removePlannedMeal,
        addManualMeal,
        regenerateDayMeals,
        regenerateEntirePlan,
        syncListWithStock,
        refreshMarketsAndPrices,
      }}
    >
      {children}
    </PlanContext.Provider>
  );
};

export function usePlan() {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan must be used inside PlanProvider');
  return ctx;
}

export function getSupportedUnitsForItem(itemName: string): string[] {
  if (itemName === LOGISTICS_ITEM_NAME) return ['reserve'];
  const found = FOOD_CATALOG.find((f) => f.name === itemName);
  return found?.supportedUnits || ['pieces', 'derica', 'kg'];
}
