import { FOOD_CATALOG } from '../data/nigerianCatalog.js';
import type { GroceryCategory, MealTemplate } from '../types/chowkart';

/** One batch of food in the user's kitchen (e.g. "3 derica of rice bought 28 Nov"). */
export interface StockItem {
  id: string;
  userId: string;
  itemName: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  purchasedOn: string; // YYYY-MM-DD
  expiresOn: string | null; // YYYY-MM-DD
  /** Warn when the item's total falls to this amount (in this batch's unit). */
  lowStockAt: number | null;
  source: 'manual' | 'market';
  /** For items added from Market Mode: `${planId}:${groceryItemId}`. */
  sourceRef: string | null;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/** What cooking a meal took out of stock, kept so "not cooked" can put it back. */
export interface StockDeduction {
  stockId: string;
  quantity: number;
}

export type StockStatus = 'expired' | 'expiring' | 'low' | 'ok' | 'empty';

/** Items expiring within this many days are "expiring soon" and used first. */
export const EXPIRING_SOON_DAYS = 3;
export const USE_FIRST_DAYS = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

export function todayISO(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(dateISO: string, days: number): string {
  const t = Date.parse(dateISO);
  return new Date((Number.isNaN(t) ? Date.now() : t) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysUntil(dateISO: string | null, today: string = todayISO()): number | null {
  if (!dateISO) return null;
  const a = Date.parse(today);
  const b = Date.parse(dateISO);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / DAY_MS);
}

const catalogItem = (name: string) =>
  FOOD_CATALOG.find((f) => f.name === name) ||
  FOOD_CATALOG.find((f) => f.name.toLowerCase() === name.trim().toLowerCase()) ||
  FOOD_CATALOG.find((f) => f.localAliases.some((a) => a.toLowerCase() === name.trim().toLowerCase()));

/** The catalog name for what the user typed ("ewa" → "Honey Beans (Oloyin)"), or what they typed. */
export function canonicalItemName(name: string): string {
  return catalogItem(name)?.name || name.trim();
}

/** Default use-by date for food bought on `purchasedOn`, from the catalog's shelf life. */
export function defaultExpiry(itemName: string, purchasedOn: string): string | null {
  const food = catalogItem(itemName);
  return food ? addDays(purchasedOn, food.shelfLifeDays) : null;
}

export function defaultUnitFor(itemName: string): string {
  return catalogItem(itemName)?.defaultUnit || 'pieces';
}

export function unitsFor(itemName: string): string[] {
  return catalogItem(itemName)?.supportedUnits || ['pieces', 'kg', 'pack', 'bottle', 'sachet', 'cups'];
}

export function categoryFor(itemName: string): GroceryCategory {
  return catalogItem(itemName)?.category || 'Other Essentials';
}

/**
 * Convert a quantity between two units of the same food using the catalog's
 * unit sizes (e.g. 1 mudu of rice = 1.4 derica). Returns null when the units
 * can't be compared (unknown food or unit).
 */
function unitMultiplierFor(
  multipliers: Record<string, number> | undefined,
  unit: string
): number | undefined {
  if (!multipliers) return undefined;
  if (unit in multipliers) return multipliers[unit];
  const lower = unit.trim().toLowerCase();
  for (const [k, v] of Object.entries(multipliers)) {
    if (k.trim().toLowerCase() === lower) return v;
  }
  return undefined;
}

export function convertQty(itemName: string, qty: number, fromUnit: string, toUnit: string): number | null {
  if (fromUnit.trim().toLowerCase() === toUnit.trim().toLowerCase()) return qty;
  const food = catalogItem(itemName);
  const from = unitMultiplierFor(food?.unitMultipliers, fromUnit);
  const to = unitMultiplierFor(food?.unitMultipliers, toUnit);
  if (!from || !to) return null;
  return (qty * from) / to;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function isUsable(item: StockItem, today: string): boolean {
  if (item.quantity <= 0) return false;
  const d = daysUntil(item.expiresOn, today);
  return d === null || d >= 0;
}

/** Usable (in date, non-empty) amount of a food, in `unit`. Unconvertible batches are skipped. */
export function availableQty(stock: StockItem[], itemName: string, unit: string, today: string = todayISO()): number {
  let total = 0;
  for (const s of stock) {
    if (s.itemName !== itemName || !isUsable(s, today)) continue;
    const q = convertQty(itemName, s.quantity, s.unit, unit);
    if (q !== null) total += q;
  }
  return round2(total);
}

/** Usable stock of every food, in each food's default unit (what the planner works in). */
export function stockOnHand(stock: StockItem[], today: string = todayISO()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const name of new Set(stock.map((s) => s.itemName))) {
    const qty = availableQty(stock, name, defaultUnitFor(name), today);
    if (qty > 0) out[name] = qty;
  }
  return out;
}

/** Foods with usable stock that expires within `withinDays`: the planner cooks these first. */
export function useFirstItems(stock: StockItem[], withinDays = USE_FIRST_DAYS, today: string = todayISO()): string[] {
  const names = new Set<string>();
  for (const s of stock) {
    if (!isUsable(s, today)) continue;
    const d = daysUntil(s.expiresOn, today);
    if (d !== null && d <= withinDays) names.add(s.itemName);
  }
  return [...names];
}

export function batchStatus(item: StockItem, today: string = todayISO()): StockStatus {
  if (item.quantity <= 0) return 'empty';
  const d = daysUntil(item.expiresOn, today);
  if (d !== null && d < 0) return 'expired';
  if (d !== null && d <= EXPIRING_SOON_DAYS) return 'expiring';
  return 'ok';
}

export interface StockGroup {
  itemName: string;
  category: GroceryCategory;
  unit: string;
  /** Usable total in `unit`. */
  total: number;
  batches: StockItem[];
  lowStockAt: number | null;
  status: StockStatus;
  /** Soonest use-by date among usable batches. */
  nextExpiry: string | null;
}

/** Group batches by food for display, with an overall status per food. */
export function groupStock(stock: StockItem[], today: string = todayISO()): StockGroup[] {
  const byName = new Map<string, StockItem[]>();
  for (const s of stock) byName.set(s.itemName, [...(byName.get(s.itemName) || []), s]);

  const groups: StockGroup[] = [];
  for (const [itemName, batches] of byName) {
    const sorted = [...batches].sort(byExpiry);
    const unit = sorted.find((b) => b.quantity > 0)?.unit || defaultUnitFor(itemName);
    const total = availableQty(sorted, itemName, unit, today);
    const lowStockAt = sorted.find((b) => b.lowStockAt !== null)?.lowStockAt ?? null;
    const usable = sorted.filter((b) => isUsable(b, today));
    const nextExpiry = usable.find((b) => b.expiresOn)?.expiresOn ?? null;

    let status: StockStatus = 'ok';
    if (sorted.some((b) => batchStatus(b, today) === 'expired')) status = 'expired';
    else if (usable.some((b) => batchStatus(b, today) === 'expiring')) status = 'expiring';
    else if (total <= 0) status = 'empty';
    else if (lowStockAt !== null && total <= lowStockAt) status = 'low';

    groups.push({ itemName, category: categoryFor(itemName), unit, total, batches: sorted, lowStockAt, status, nextExpiry });
  }
  const rank: Record<StockStatus, number> = { expired: 0, expiring: 1, low: 2, ok: 3, empty: 4 };
  return groups.sort((a, b) => rank[a.status] - rank[b.status] || a.itemName.localeCompare(b.itemName));
}

/** Oldest use-by first; batches without a date last. */
function byExpiry(a: StockItem, b: StockItem): number {
  if (a.expiresOn && b.expiresOn) return a.expiresOn.localeCompare(b.expiresOn);
  if (a.expiresOn) return -1;
  if (b.expiresOn) return 1;
  return a.purchasedOn.localeCompare(b.purchasedOn);
}

/**
 * Take `qty` (in `unit`) of a food out of stock, oldest use-by first, skipping
 * expired batches. Returns the new quantities, what was taken (for undo) and
 * how much was missing.
 */
export function takeFromStock(
  stock: StockItem[],
  itemName: string,
  qty: number,
  unit: string,
  today: string = todayISO()
): { updates: Array<{ id: string; quantity: number }>; taken: StockDeduction[]; shortfall: number } {
  let remaining = qty;
  const updates: Array<{ id: string; quantity: number }> = [];
  const taken: StockDeduction[] = [];
  const batches = stock.filter((s) => s.itemName === itemName && isUsable(s, today)).sort(byExpiry);

  for (const b of batches) {
    if (remaining <= 1e-9) break;
    const haveInNeedUnit = convertQty(itemName, b.quantity, b.unit, unit);
    if (haveInNeedUnit === null) continue;
    const useInNeedUnit = Math.min(haveInNeedUnit, remaining);
    const useInBatchUnit = round2(convertQty(itemName, useInNeedUnit, unit, b.unit) ?? 0);
    if (useInBatchUnit <= 0) continue;
    updates.push({ id: b.id, quantity: round2(Math.max(0, b.quantity - useInBatchUnit)) });
    taken.push({ stockId: b.id, quantity: useInBatchUnit });
    remaining -= useInNeedUnit;
  }
  return { updates, taken, shortfall: round2(Math.max(0, remaining)) };
}

/** What a meal uses, scaled to its servings (in each food's recipe unit). */
export function mealNeeds(template: MealTemplate, servings: number): Array<{ itemName: string; qty: number; unit: string }> {
  const scale = servings / Math.max(1, template.baseServings);
  return template.ingredients.map((i) => ({ itemName: i.itemName, qty: round2(i.baseQty * scale), unit: i.unit }));
}

/**
 * Plan what cooking a meal takes out of stock. Several ingredients can share
 * batches only once each, so updates are merged per batch.
 */
export function planCooking(
  stock: StockItem[],
  template: MealTemplate,
  servings: number,
  today: string = todayISO()
): { updates: Array<{ id: string; quantity: number }>; taken: StockDeduction[]; missing: string[] } {
  let working = stock.map((s) => ({ ...s }));
  const taken: StockDeduction[] = [];
  const changed = new Map<string, number>();
  const missing: string[] = [];

  for (const need of mealNeeds(template, servings)) {
    const res = takeFromStock(working, need.itemName, need.qty, need.unit, today);
    for (const u of res.updates) changed.set(u.id, u.quantity);
    taken.push(...res.taken);
    if (res.shortfall > 0) missing.push(need.itemName);
    working = working.map((s) => (changed.has(s.id) ? { ...s, quantity: changed.get(s.id)! } : s));
  }
  return { updates: [...changed].map(([id, quantity]) => ({ id, quantity })), taken, missing };
}

/** Put back what `planCooking` took (for "not cooked yet"). Batches that no longer exist are skipped. */
export function restoreCooking(stock: StockItem[], taken: StockDeduction[]): Array<{ id: string; quantity: number }> {
  const add = new Map<string, number>();
  for (const t of taken) add.set(t.stockId, (add.get(t.stockId) || 0) + t.quantity);
  return stock.filter((s) => add.has(s.id)).map((s) => ({ id: s.id, quantity: round2(s.quantity + add.get(s.id)!) }));
}

/** Pantry staples the user keeps at home that aren't already listed as stock on hand. */
export function staplesBeyondStock(activeStockNames: string[], pantryItems: string[]): string[] {
  const inStock = new Set(activeStockNames.map((n) => n.toLowerCase()));
  return [...new Set(pantryItems)].filter((p) => !inStock.has(p.toLowerCase()));
}
