import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  FOOD_CATALOG,
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
  SAMPLE_MEAL_TEMPLATES,
} from '../data/nigerianCatalog';
import { useOnlineStatus } from '../hooks/usePWA';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  cacheMarketPricesOffline,
  cachePlanOffline,
  clearPendingMarketAction,
  getOfflineMarketPrices,
  getOfflinePlan,
  getPendingMarketActions,
  queuePendingMarketAction,
} from '../lib/offlineDb';
import {
  buildGroceryFromMeals,
  generatePlan,
  lookupItemPrice,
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
  setActivePlanId: (planId: string) => void;
  createAndActivatePlan: (input: Omit<PlannerInput, 'userId'>) => Promise<{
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
  replacePlannedMeal: (mealId: string, template: MealTemplate) => Promise<void>;
  updateMealServings: (mealId: string, newServings: number) => Promise<void>;
  removePlannedMeal: (mealId: string) => Promise<void>;
  addManualMeal: (dayIndex: number, dayLabel: string, period: PlannedMeal['period'], template: MealTemplate) => Promise<void>;
  regenerateDayMeals: (dayIndex: number) => Promise<void>;
  regenerateEntirePlan: (overrides?: Partial<Omit<PlannerInput, 'userId'>>) => Promise<void>;
  refreshMarketsAndPrices: () => Promise<void>;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export const PlanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, profile } = useAuth();
  const isOnline = useOnlineStatus();

  const [plans, setPlans] = useState<Plan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [groceryItems, setGroceryItems] = useState<GroceryItem[]>([]);
  const [meals, setMeals] = useState<PlannedMeal[]>([]);
  const [markets, setMarkets] = useState<Market[]>(SAMPLE_MARKETS);
  const [marketPrices, setMarketPrices] = useState<MarketPrice[]>(SAMPLE_MARKET_PRICES);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [syncState, setSyncState] = useState<'synced' | 'syncing' | 'offline-cached'>('synced');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);

  const scopeUserId = user?.uid || (isGuest ? 'guest' : null);

  const activePlan = useMemo(() => {
    if (plans.length === 0) return null;
    if (activePlanId) {
      const found = plans.find((p) => p.id === activePlanId);
      if (found) return found;
    }
    return plans.find((p) => p.status === 'active') || plans[0];
  }, [plans, activePlanId]);

  const refreshMarketsAndPrices = useCallback(async () => {
    if (!isOnline) {
      const cached = await getOfflineMarketPrices();
      if (cached.length > 0) setMarketPrices(cached);
      return;
    }

    try {
      const [mktSnap, priceSnap] = await Promise.all([
        getDocs(collection(db, 'markets')),
        getDocs(collection(db, 'marketPrices')),
      ]);

      if (!mktSnap.empty) {
        const remoteMarkets = mktSnap.docs.map((d) => d.data() as Market);
        const mergedMarkets = [...SAMPLE_MARKETS];
        for (const rm of remoteMarkets) {
          const idx = mergedMarkets.findIndex((m) => m.id === rm.id);
          if (idx >= 0) mergedMarkets[idx] = rm;
          else mergedMarkets.push(rm);
        }
        setMarkets(mergedMarkets);
      }

      if (!priceSnap.empty) {
        const remotePrices = priceSnap.docs.map((d) => d.data() as MarketPrice);
        const mergedPrices = [...SAMPLE_MARKET_PRICES];
        for (const rp of remotePrices) {
          const idx = mergedPrices.findIndex((p) => p.id === rp.id);
          if (idx >= 0) mergedPrices[idx] = rp;
          else mergedPrices.push(rp);
        }
        setMarketPrices(mergedPrices);
        void cacheMarketPricesOffline(mergedPrices);
      } else {
        void cacheMarketPricesOffline(SAMPLE_MARKET_PRICES);
      }
    } catch {
      const cached = await getOfflineMarketPrices();
      if (cached.length > 0) setMarketPrices(cached);
    }
  }, [isOnline]);

  useEffect(() => {
    void refreshMarketsAndPrices();
  }, [refreshMarketsAndPrices]);

  // Hydrate offline plan immediately when offline or booting
  useEffect(() => {
    if (!scopeUserId) {
      setPlans([]);
      setGroceryItems([]);
      setMeals([]);
      setLoadingPlan(false);
      return;
    }

    if (isGuest || !user) {
      setLoadingPlan(true);
      void getOfflinePlan('guest_active').then((snap) => {
        if (snap) {
          setPlans([snap.plan]);
          setActivePlanId(snap.plan.id);
          setGroceryItems(snap.groceryItems);
          setMeals(snap.meals);
        } else {
          setPlans([]);
          setGroceryItems([]);
          setMeals([]);
        }
        setLoadingPlan(false);
      });
      return;
    }

    // Authenticated user: hydrate offline cache first while Firestore listener attaches
    void getOfflinePlan(`user_${user.uid}_active`).then((snap) => {
      if (snap && !isOnline) {
        setPlans([snap.plan]);
        setActivePlanId(snap.plan.id);
        setGroceryItems(snap.groceryItems);
        setMeals(snap.meals);
        setSyncState('offline-cached');
        setLoadingPlan(false);
      }
    });

    const plansPath = `users/${user.uid}/plans`;
    const plansQuery = query(collection(db, 'users', user.uid, 'plans'), orderBy('updatedAt', 'desc'));
    const unsubPlans = onSnapshot(
      plansQuery,
      (snapshot) => {
        const nextPlans = snapshot.docs.map((d) => d.data() as Plan);
        setPlans(nextPlans);
        setLoadingPlan(false);
        setSyncState(isOnline ? 'synced' : 'offline-cached');
      },
      (error) => {
        setLoadingPlan(false);
        handleFirestoreError(error, OperationType.LIST, plansPath);
      }
    );

    return () => unsubPlans();
  }, [scopeUserId, isGuest, user, isOnline]);

  // Listen to active plan's groceryItems & meals
  useEffect(() => {
    if (!user || isGuest || !activePlan) return;

    const itemsPath = `users/${user.uid}/plans/${activePlan.id}/groceryItems`;
    const mealsPath = `users/${user.uid}/plans/${activePlan.id}/meals`;

    let latestItems: GroceryItem[] = [];
    let latestMeals: PlannedMeal[] = [];

    const unsubItems = onSnapshot(
      collection(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems'),
      (snap) => {
        latestItems = snap.docs.map((d) => d.data() as GroceryItem);
        setGroceryItems(latestItems);
        void cachePlanOffline(`user_${user.uid}_active`, activePlan, latestItems, latestMeals);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, itemsPath)
    );

    const unsubMeals = onSnapshot(
      collection(db, 'users', user.uid, 'plans', activePlan.id, 'meals'),
      (snap) => {
        latestMeals = snap.docs
          .map((d) => d.data() as PlannedMeal)
          .sort((a, b) => a.dayIndex - b.dayIndex);
        setMeals(latestMeals);
        void cachePlanOffline(`user_${user.uid}_active`, activePlan, latestItems, latestMeals);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, mealsPath)
    );

    return () => {
      unsubItems();
      unsubMeals();
    };
  }, [user, isGuest, activePlan]);

  // Replay pending offline market mode actions when online
  useEffect(() => {
    if (!isOnline || !user || isGuest) return;
    let active = true;

    async function flushPending() {
      if (!user) return;
      const pending = await getPendingMarketActions(user.uid);
      if (!active) return;
      setPendingSyncCount(pending.length);
      if (pending.length === 0) return;

      setSyncState('syncing');
      for (const act of pending) {
        try {
          await updateDoc(
            doc(db, 'users', act.userId, 'plans', act.planId, 'groceryItems', act.itemId),
            {
              isPurchased: act.isPurchased,
              actualPaid: act.actualPaid,
              updatedAt: serverTimestamp(),
            }
          );
          await clearPendingMarketAction(act.id);
        } catch {
          // leave in queue for next retry
        }
      }
      const remaining = await getPendingMarketActions(user.uid);
      if (active) {
        setPendingSyncCount(remaining.length);
        setSyncState('synced');
      }
    }

    void flushPending();
    return () => {
      active = false;
    };
  }, [isOnline, user, isGuest]);

  const persistPlanTotals = useCallback(
    async (plan: Plan, items: GroceryItem[]) => {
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
        setPlans((prev) => prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)));
        await cachePlanOffline('guest_active', updatedPlan, items, meals);
        return;
      }

      if (!isOnline) {
        setPlans((prev) => prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)));
        await cachePlanOffline(`user_${user.uid}_active`, updatedPlan, items, meals);
        return;
      }

      try {
        await updateDoc(doc(db, 'users', user.uid, 'plans', plan.id), {
          estimatedMinTotal: totals.estimatedMinTotal,
          estimatedMaxTotal: totals.estimatedMaxTotal,
          actualSpentTotal: totals.actualSpentTotal,
          itemCount: items.length,
          purchasedCount: totals.purchasedCount,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/plans/${plan.id}`);
      }
    },
    [isGuest, isOnline, meals, user]
  );

  const createAndActivatePlan = useCallback(
    async (input: Omit<PlannerInput, 'userId'>) => {
      const uid = user?.uid || 'guest';
      const generated = generatePlan({ ...input, userId: uid }, marketPrices);
      if (generated.noCompatibleMeals) {
        throw new Error(
          'No meals match your allergies, diet and dislikes yet. Please adjust your selections and try again.'
        );
      }

      if (isGuest || !user) {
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
      const planRef = doc(db, 'users', user.uid, 'plans', generated.plan.id);
      try {
        // Must create parent plan document BEFORE subcollections so exists() rule passes
        await setDoc(planRef, {
          ...generated.plan,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const batch = writeBatch(db);
        for (const item of generated.groceryItems) {
          batch.set(
            doc(db, 'users', user.uid, 'plans', generated.plan.id, 'groceryItems', item.id),
            {
              ...item,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }
          );
        }
        for (const meal of generated.meals) {
          batch.set(doc(db, 'users', user.uid, 'plans', generated.plan.id, 'meals', meal.id), {
            ...meal,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setActivePlanId(generated.plan.id);
        setUndoStack([]);
        setSyncState('synced');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/plans/${generated.plan.id}`);
      }

      return {
        plan: generated.plan,
        isOverBudget: generated.isOverBudget,
        overBudgetByMax: generated.overBudgetByMax,
      };
    },
    [isGuest, marketPrices, user]
  );

  const pushUndo = useCallback(
    (label: string) => {
      setUndoStack((prev) => [...prev.slice(-9), { label, groceryItems, meals }]);
    },
    [groceryItems, meals]
  );

  const updateGroceryItem = useCallback(
    async (itemId: string, patch: Partial<GroceryItem>, undoDesc?: string) => {
      if (!activePlan) return;
      if (undoDesc) pushUndo(undoDesc);

      const nextItems = groceryItems.map((item) => {
        if (item.id !== itemId) return item;
        const nextUnit = patch.unit ?? item.unit;
        const nextQty = patch.quantity ?? item.quantity;
        const pricing =
          patch.unit && patch.unit !== item.unit
            ? lookupItemPrice(item.name, activePlan.marketId, nextUnit, marketPrices)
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

      setGroceryItems(nextItems);
      const updatedTarget = nextItems.find((i) => i.id === itemId);

      if (!isGuest && user && updatedTarget && isOnline) {
        try {
          await updateDoc(
            doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', itemId),
            {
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
              updatedAt: serverTimestamp(),
            }
          );
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.UPDATE,
            `users/${user.uid}/plans/${activePlan.id}/groceryItems/${itemId}`
          );
        }
      }

      await persistPlanTotals(activePlan, nextItems);
    },
    [activePlan, groceryItems, isGuest, isOnline, marketPrices, persistPlanTotals, pushUndo, user]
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

      const nextItems = [...groceryItems, newItem];
      setGroceryItems(nextItems);

      if (!isGuest && user && isOnline) {
        try {
          await setDoc(
            doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', newItem.id),
            {
              ...newItem,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }
          );
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `users/${user.uid}/plans/${activePlan.id}/groceryItems/${newItem.id}`
          );
        }
      }

      await persistPlanTotals(activePlan, nextItems);
    },
    [activePlan, groceryItems, isGuest, isOnline, persistPlanTotals, pushUndo, user]
  );

  const removeGroceryItem = useCallback(
    async (itemId: string) => {
      if (!activePlan) return;
      const target = groceryItems.find((i) => i.id === itemId);
      if (!target) return;
      pushUndo(`Removed ${target.name}`);

      const nextItems = groceryItems.filter((i) => i.id !== itemId);
      setGroceryItems(nextItems);

      if (!isGuest && user && isOnline) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', itemId));
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.DELETE,
            `users/${user.uid}/plans/${activePlan.id}/groceryItems/${itemId}`
          );
        }
      }

      await persistPlanTotals(activePlan, nextItems);
    },
    [activePlan, groceryItems, isGuest, isOnline, persistPlanTotals, pushUndo, user]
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
      const target = groceryItems.find((i) => i.id === itemId);
      if (!target) return;
      pushUndo(`Replaced ${target.name} with ${replacement.name}`);

      const nextItems = groceryItems.map((i) => {
        if (i.id !== itemId) return i;
        return {
          ...i,
          name: replacement.name,
          category: replacement.category,
          quantity: replacement.quantity,
          unit: replacement.unit,
          unitPriceMin: replacement.unitPriceMin,
          unitPriceMax: Math.max(replacement.unitPriceMin, replacement.unitPriceMax),
          lineTotalMin: Math.round(replacement.quantity * replacement.unitPriceMin),
          lineTotalMax: Math.round(
            replacement.quantity * Math.max(replacement.unitPriceMin, replacement.unitPriceMax)
          ),
        };
      });
      setGroceryItems(nextItems);
      const updated = nextItems.find((i) => i.id === itemId);

      if (!isGuest && user && updated && isOnline) {
        try {
          await updateDoc(
            doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', itemId),
            {
              name: updated.name,
              category: updated.category,
              quantity: updated.quantity,
              unit: updated.unit,
              unitPriceMin: updated.unitPriceMin,
              unitPriceMax: updated.unitPriceMax,
              lineTotalMin: updated.lineTotalMin,
              lineTotalMax: updated.lineTotalMax,
              updatedAt: serverTimestamp(),
            }
          );
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.UPDATE,
            `users/${user.uid}/plans/${activePlan.id}/groceryItems/${itemId}`
          );
        }
      }

      await persistPlanTotals(activePlan, nextItems);
    },
    [activePlan, groceryItems, isGuest, isOnline, persistPlanTotals, pushUndo, user]
  );

  const undoLastGroceryAction = useCallback(async () => {
    if (!activePlan || undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setGroceryItems(last.groceryItems);

    if (!isGuest && user && isOnline) {
      const batch = writeBatch(db);
      for (const cur of groceryItems) {
        if (!last.groceryItems.some((prev) => prev.id === cur.id)) {
          batch.delete(doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', cur.id));
        }
      }
      for (const prevItem of last.groceryItems) {
        batch.set(doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', prevItem.id), {
          ...prevItem,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/plans/${activePlan.id}/groceryItems`);
      }
    }

    await persistPlanTotals(activePlan, last.groceryItems);
  }, [activePlan, groceryItems, isGuest, isOnline, persistPlanTotals, undoStack, user]);

  const toggleMarketPurchase = useCallback(
    async (itemId: string, isPurchased: boolean, actualPaid?: number | null) => {
      if (!activePlan) return;
      const nextItems = groceryItems.map((i) =>
        i.id === itemId
          ? {
              ...i,
              isPurchased,
              actualPaid: actualPaid !== undefined ? actualPaid : isPurchased ? i.actualPaid : null,
            }
          : i
      );
      setGroceryItems(nextItems);

      if (isGuest || !user) {
        await persistPlanTotals(activePlan, nextItems);
        return;
      }

      const nextPaid = actualPaid !== undefined ? actualPaid : isPurchased ? null : null;

      if (!isOnline) {
        await queuePendingMarketAction({
          id: `${activePlan.id}_${itemId}`,
          userId: user.uid,
          planId: activePlan.id,
          itemId,
          isPurchased,
          actualPaid: nextPaid,
          queuedAt: new Date().toISOString(),
        });
        const pending = await getPendingMarketActions(user.uid);
        setPendingSyncCount(pending.length);
        setSyncState('offline-cached');
        await cachePlanOffline(`user_${user.uid}_active`, activePlan, nextItems, meals);
        return;
      }

      try {
        await updateDoc(
          doc(db, 'users', user.uid, 'plans', activePlan.id, 'groceryItems', itemId),
          {
            isPurchased,
            actualPaid: nextPaid,
            updatedAt: serverTimestamp(),
          }
        );
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `users/${user.uid}/plans/${activePlan.id}/groceryItems/${itemId}`
        );
      }
      await persistPlanTotals(activePlan, nextItems);
    },
    [activePlan, groceryItems, isGuest, isOnline, meals, persistPlanTotals, user]
  );

  const syncMealsAndGroceries = useCallback(
    async (plan: Plan, nextMeals: PlannedMeal[]) => {
      const templateMap = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
      const nextItems = buildGroceryFromMeals(
        plan.id,
        plan.userId,
        nextMeals,
        templateMap,
        plan.pantryItems || [],
        plan.marketId,
        marketPrices,
        groceryItems
      );

      setMeals(nextMeals);
      setGroceryItems(nextItems);

      if (!isGuest && user && isOnline) {
        const batch = writeBatch(db);
        // Remove stale meals/items that are no longer present
        for (const oldMeal of meals) {
          if (!nextMeals.some((m) => m.id === oldMeal.id)) {
            batch.delete(doc(db, 'users', user.uid, 'plans', plan.id, 'meals', oldMeal.id));
          }
        }
        for (const oldItem of groceryItems) {
          if (!nextItems.some((gi) => gi.id === oldItem.id)) {
            batch.delete(doc(db, 'users', user.uid, 'plans', plan.id, 'groceryItems', oldItem.id));
          }
        }
        for (const nm of nextMeals) {
          batch.set(doc(db, 'users', user.uid, 'plans', plan.id, 'meals', nm.id), {
            ...nm,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const ni of nextItems) {
          batch.set(doc(db, 'users', user.uid, 'plans', plan.id, 'groceryItems', ni.id), {
            ...ni,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/plans/${plan.id}`);
        }
      }

      await persistPlanTotals(plan, nextItems);
    },
    [groceryItems, isGuest, isOnline, marketPrices, meals, persistPlanTotals, user]
  );

  const replacePlannedMeal = useCallback(
    async (mealId: string, template: MealTemplate) => {
      if (!activePlan) return;
      const pantryLower = new Set((activePlan.pantryItems || []).map((p) => p.toLowerCase()));
      const nextMeals = meals.map((m) => {
        if (m.id !== mealId) return m;
        const scale = m.servings / Math.max(1, template.baseServings);
        let costMin = 0;
        let costMax = 0;
        const pantryIngredients: string[] = [];
        const neededIngredients: string[] = [];
        for (const ing of template.ingredients) {
          if (pantryLower.has(ing.itemName.toLowerCase())) {
            pantryIngredients.push(ing.itemName);
          } else {
            neededIngredients.push(ing.itemName);
            const p = lookupItemPrice(ing.itemName, activePlan.marketId, ing.unit, marketPrices);
            costMin += Math.round(ing.baseQty * scale * p.unitPriceMin);
            costMax += Math.round(ing.baseQty * scale * p.unitPriceMax);
          }
        }
        return {
          ...m,
          name: template.name,
          ingredients: template.ingredients.map((i) => i.itemName),
          pantryIngredients,
          neededIngredients,
          estimatedCostMin: costMin,
          estimatedCostMax: costMax,
          cookingSteps: template.cookingSteps,
          tags: [template.budgetTier, ...template.dietTags.filter((t) => t !== 'none')],
        };
      });

      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, meals, syncMealsAndGroceries]
  );

  const updateMealServings = useCallback(
    async (mealId: string, newServings: number) => {
      if (!activePlan) return;
      const clamped = Math.max(1, Math.min(20, newServings));
      const templateMap = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
      const nextMeals = meals.map((m) => {
        if (m.id !== mealId) return m;
        const tpl = templateMap.get(m.name);
        if (!tpl) return { ...m, servings: clamped };
        const scale = clamped / Math.max(1, tpl.baseServings);
        let costMin = 0;
        let costMax = 0;
        for (const ing of tpl.ingredients) {
          if (m.pantryIngredients.includes(ing.itemName)) continue;
          const p = lookupItemPrice(ing.itemName, activePlan.marketId, ing.unit, marketPrices);
          costMin += Math.round(ing.baseQty * scale * p.unitPriceMin);
          costMax += Math.round(ing.baseQty * scale * p.unitPriceMax);
        }
        return { ...m, servings: clamped, estimatedCostMin: costMin, estimatedCostMax: costMax };
      });
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, meals, syncMealsAndGroceries]
  );

  const removePlannedMeal = useCallback(
    async (mealId: string) => {
      if (!activePlan) return;
      const nextMeals = meals.filter((m) => m.id !== mealId);
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, meals, syncMealsAndGroceries]
  );

  const addManualMeal = useCallback(
    async (dayIndex: number, dayLabel: string, period: PlannedMeal['period'], template: MealTemplate) => {
      if (!activePlan) return;
      const servings = Math.max(1, activePlan.householdAdults + Math.round(activePlan.householdChildren * 0.65));
      const pantryLower = new Set((activePlan.pantryItems || []).map((p) => p.toLowerCase()));
      const scale = servings / Math.max(1, template.baseServings);
      let costMin = 0;
      let costMax = 0;
      const pantryIngredients: string[] = [];
      const neededIngredients: string[] = [];
      for (const ing of template.ingredients) {
        if (pantryLower.has(ing.itemName.toLowerCase())) pantryIngredients.push(ing.itemName);
        else {
          neededIngredients.push(ing.itemName);
          const p = lookupItemPrice(ing.itemName, activePlan.marketId, ing.unit, marketPrices);
          costMin += Math.round(ing.baseQty * scale * p.unitPriceMin);
          costMax += Math.round(ing.baseQty * scale * p.unitPriceMax);
        }
      }
      const newMeal: PlannedMeal = {
        id: `meal_${activePlan.id}_${dayIndex}_${period.toLowerCase()}_${Date.now()}`,
        planId: activePlan.id,
        userId: activePlan.userId,
        dayIndex,
        dayLabel,
        period,
        name: template.name,
        servings,
        ingredients: template.ingredients.map((i) => i.itemName),
        pantryIngredients,
        neededIngredients,
        estimatedCostMin: costMin,
        estimatedCostMax: costMax,
        cookingSteps: template.cookingSteps,
        tags: [template.budgetTier],
      };
      const filtered = meals.filter((m) => !(m.dayIndex === dayIndex && m.period === period));
      const nextMeals = [...filtered, newMeal].sort((a, b) => a.dayIndex - b.dayIndex);
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, meals, syncMealsAndGroceries]
  );

  const regenerateDayMeals = useCallback(
    async (dayIndex: number) => {
      if (!activePlan) return;
      const dayMeals = meals.filter((m) => m.dayIndex === dayIndex);
      const dayLabel = dayMeals[0]?.dayLabel || `Day ${dayIndex + 1}`;
      const fresh = generatePlan(
        {
          userId: activePlan.userId,
          totalBudget: activePlan.totalBudget,
          durationDays: 1,
          selectedDays: [dayLabel],
          householdAdults: activePlan.householdAdults,
          householdChildren: activePlan.householdChildren,
          locationArea: activePlan.locationArea,
          marketId: activePlan.marketId,
          marketName: activePlan.marketName,
          dietType: activePlan.dietType,
          allergies: activePlan.allergies,
          dislikes: activePlan.dislikes,
          pantryItems: activePlan.pantryItems,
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
      const remaining = meals.filter((m) => m.dayIndex !== dayIndex);
      const nextMeals = [...remaining, ...rotatedMeals].sort((a, b) => a.dayIndex - b.dayIndex);
      await syncMealsAndGroceries(activePlan, nextMeals);
    },
    [activePlan, marketPrices, meals, syncMealsAndGroceries]
  );

  const regenerateEntirePlan = useCallback(
    async (overrides?: Partial<Omit<PlannerInput, 'userId'>>) => {
      const base: Omit<PlannerInput, 'userId'> = {
        totalBudget: overrides?.totalBudget ?? activePlan?.totalBudget ?? profile?.defaultBudgetNgn ?? 15000,
        durationDays: overrides?.durationDays ?? activePlan?.durationDays ?? profile?.defaultDurationDays ?? 5,
        selectedDays: overrides?.selectedDays ?? activePlan?.selectedDays ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        householdAdults: overrides?.householdAdults ?? activePlan?.householdAdults ?? profile?.householdAdults ?? 1,
        householdChildren: overrides?.householdChildren ?? activePlan?.householdChildren ?? profile?.householdChildren ?? 0,
        locationArea: overrides?.locationArea ?? activePlan?.locationArea ?? profile?.locationArea ?? 'Ikeja / Ojodu / Berger',
        marketId: overrides?.marketId ?? activePlan?.marketId ?? profile?.preferredMarketId ?? markets[0]?.id ?? 'mkt_mile12_lagos',
        marketName: overrides?.marketName ?? activePlan?.marketName ?? profile?.preferredMarketName ?? markets[0]?.name ?? 'Mile 12 International Market',
        dietType: overrides?.dietType ?? activePlan?.dietType ?? profile?.dietType ?? 'none',
        allergies: overrides?.allergies ?? activePlan?.allergies ?? profile?.allergies ?? [],
        dislikes: overrides?.dislikes ?? activePlan?.dislikes ?? profile?.dislikes ?? [],
        pantryItems: overrides?.pantryItems ?? activePlan?.pantryItems ?? profile?.pantryItems ?? [],
        focusMode: overrides?.focusMode ?? 'balanced',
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
        setActivePlanId,
        createAndActivatePlan,
        updateGroceryItem,
        addCustomGroceryItem,
        removeGroceryItem,
        replaceGroceryItem,
        undoLastGroceryAction,
        toggleMarketPurchase,
        replacePlannedMeal,
        updateMealServings,
        removePlannedMeal,
        addManualMeal,
        regenerateDayMeals,
        regenerateEntirePlan,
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
  const found = FOOD_CATALOG.find((f) => f.name === itemName);
  return found?.supportedUnits || ['pieces', 'derica', 'kg'];
}
