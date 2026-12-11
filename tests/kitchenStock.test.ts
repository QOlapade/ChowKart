// Run: npm run test:stock
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  availableQty, convertQty, defaultExpiry, groupStock, planCooking, restoreCooking,
  stockOnHand, takeFromStock, useFirstItems, canonicalItemName, staplesBeyondStock, type StockItem,
} from '../src/lib/kitchenStock.ts';
import { generatePlan } from '../src/lib/plannerEngine.ts';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';

const TODAY = '2026-12-01';
const RICE = 'Rice (Local / Long Grain)';
let n = 0;
const batch = (p: Partial<StockItem>): StockItem => ({
  id: `s${++n}`, userId: 'u', itemName: RICE, category: 'Grains & Staples', quantity: 1, unit: 'derica',
  purchasedOn: '2026-11-20', expiresOn: '2027-05-01', lowStockAt: null, source: 'manual', sourceRef: null, notes: '', ...p,
});

test('unit conversion uses catalog sizes', () => {
  assert.equal(convertQty(RICE, 1, 'mudu', 'derica'), 1.4);
  assert.equal(convertQty(RICE, 2, 'derica', 'derica'), 2);
  assert.equal(convertQty(RICE, 1, 'derica', 'bottle'), null);
});

test('local names map to catalog names', () => {
  assert.equal(canonicalItemName('ewa'), 'Honey Beans (Oloyin)');
  assert.equal(canonicalItemName('Something new'), 'Something new');
});

test('default expiry comes from shelf life', () => {
  assert.equal(defaultExpiry(RICE, '2026-12-01'), '2027-05-30'); // 180 days
});

test('expired and empty batches do not count as available', () => {
  const stock = [batch({ quantity: 2 }), batch({ quantity: 5, expiresOn: '2026-11-30' }), batch({ quantity: 0 }), batch({ quantity: 1, unit: 'mudu' })];
  assert.equal(availableQty(stock, RICE, 'derica', TODAY), 3.4);
});

test('taking stock uses the soonest use-by date first', () => {
  const late = batch({ quantity: 2, expiresOn: '2027-03-01' });
  const soon = batch({ quantity: 1, expiresOn: '2026-12-05' });
  const r = takeFromStock([late, soon], RICE, 1.5, 'derica', TODAY);
  assert.deepEqual(r.taken, [{ stockId: soon.id, quantity: 1 }, { stockId: late.id, quantity: 0.5 }]);
  assert.equal(r.shortfall, 0);
  assert.deepEqual(r.updates, [{ id: soon.id, quantity: 0 }, { id: late.id, quantity: 1.5 }]);
});

test('shortfall is reported when there is not enough', () => {
  const r = takeFromStock([batch({ quantity: 1 })], RICE, 3, 'derica', TODAY);
  assert.equal(r.shortfall, 2);
});

test('cooking then undoing puts the exact amounts back', () => {
  const t = SAMPLE_MEAL_TEMPLATES.find((m) => m.ingredients.some((i) => i.itemName === RICE))!;
  const stock = [batch({ quantity: 10 })];
  const cooked = planCooking(stock, t, t.baseServings, TODAY);
  assert.ok(cooked.taken.length > 0);
  const after = stock.map((s) => ({ ...s, quantity: cooked.updates.find((u) => u.id === s.id)?.quantity ?? s.quantity }));
  assert.ok(after[0].quantity < 10);
  const restored = restoreCooking(after, cooked.taken);
  assert.equal(restored[0].quantity, 10);
});

test('groups show expired, expiring soon and low stock', () => {
  const groups = groupStock([
    batch({ itemName: RICE, quantity: 1, lowStockAt: 2 }),
    batch({ itemName: 'Honey Beans (Oloyin)', quantity: 2, expiresOn: '2026-12-02' }),
    batch({ itemName: 'Garri (Ijebu / Yellow)', quantity: 3, expiresOn: '2026-11-01' }),
  ], TODAY);
  assert.deepEqual(groups.map((g) => [g.itemName, g.status]), [
    ['Garri (Ijebu / Yellow)', 'expired'], ['Honey Beans (Oloyin)', 'expiring'], [RICE, 'low'],
  ]);
});

test('use-first list only has usable food expiring soon', () => {
  const list = useFirstItems([
    batch({ itemName: 'Honey Beans (Oloyin)', expiresOn: '2026-12-04' }),
    batch({ itemName: 'Garri (Ijebu / Yellow)', expiresOn: '2026-11-01' }),
    batch({ itemName: RICE, expiresOn: '2027-01-01' }),
  ], 5, TODAY);
  assert.deepEqual(list, ['Honey Beans (Oloyin)']);
});

const input = {
  userId: 'u', totalBudget: 40000, durationDays: 5, selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  householdAdults: 2, householdChildren: 1, locationArea: 'x', marketId: 'mkt_mile12_lagos', marketName: 'Mile 12',
  dietType: 'none' as const, allergies: [], dislikes: [], pantryItems: [],
};

test('planner buys only what is missing', () => {
  const base = generatePlan(input, undefined, 'p');
  const stapleLine = base.groceryItems.find((g) => g.unit === 'derica');
  assert.ok(stapleLine, 'base plan buys a derica staple');
  const staple = stapleLine!.name;
  const withStock = generatePlan({ ...input, stockOnHand: { [staple]: 1 } }, undefined, 'p');
  const less = withStock.groceryItems.find((g) => g.name === staple);
  assert.ok(!less || less.quantity < stapleLine!.quantity, 'buys less');
  const plenty = generatePlan({ ...input, stockOnHand: { [staple]: 999 } }, undefined, 'p');
  assert.equal(plenty.groceryItems.find((g) => g.name === staple), undefined, 'buys none');
  // The money stock saves goes back into the plan (bigger portions, better dishes), within budget.
  assert.ok(plenty.plan.estimatedMaxTotal <= input.totalBudget, 'stays within budget');
  const riceMeal = plenty.meals.find((m) => m.ingredients.includes(staple))!;
  assert.ok(riceMeal.pantryIngredients.includes(staple), 'meal shows it from your kitchen');
});

test('planner cooks food that is about to expire on the first possible day', () => {
  for (const item of ['Ripe Plantain', 'Ugu (Fluted Pumpkin Leaves)', 'Honey Beans (Oloyin)']) {
    const firstUse = (r: ReturnType<typeof generatePlan>) => r.meals.findIndex((m) => m.ingredients.includes(item));
    const before = firstUse(generatePlan(input, undefined, 'p'));
    const after = firstUse(generatePlan({ ...input, useFirst: [item] }, undefined, 'p'));
    assert.ok(after >= 0 && (before < 0 || after <= before), `${item}: first used at slot ${before} → ${after}`);
    assert.ok(after <= 2, `${item} is used on day 1 (slot ${after})`);
  }
});

test('no stock means the same plan as before', () => {
  const a = generatePlan(input, undefined, 'p');
  const b = generatePlan({ ...input, stockOnHand: {}, useFirst: [] }, undefined, 'p');
  assert.deepEqual(b.groceryItems, a.groceryItems);
});

test('staples already listed as stock on hand are not counted twice', () => {
  const seasoning = 'Seasoning Cubes & Salt Pack';
  assert.deepEqual(staplesBeyondStock([], [seasoning]), [seasoning]);
  assert.deepEqual(staplesBeyondStock([RICE], [seasoning]), [seasoning]);
  assert.deepEqual(staplesBeyondStock([seasoning.toLowerCase()], [seasoning]), []);
  assert.deepEqual(staplesBeyondStock([], [seasoning, seasoning]), [seasoning]);
});
