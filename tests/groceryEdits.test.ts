// Run: npm run test:listedits
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLE_MARKET_PRICES, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { removeGroceryLine, replaceGroceryLine, updateGroceryLine } from '../src/lib/groceryEdits.ts';
import { lineNeeds, mealCounts } from '../src/lib/listNeeds.ts';
import { recalculateGroceryTotals } from '../src/lib/plannerEngine.ts';
import type { GroceryItem } from '../src/types/chowkart';
import type { StockItem } from '../src/lib/kitchenStock.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const line = (id: string, name: string, quantity: number, unit: string, min: number, max: number): GroceryItem => ({
  id, planId: 'p', userId: 'u', name, category: 'Proteins', quantity, unit,
  unitPriceMin: min, unitPriceMax: max, lineTotalMin: quantity * min, lineTotalMax: quantity * max,
  priceSource: 'Sample Price', priceUpdatedAt: '2026-12-01', isPurchased: false, actualPaid: null,
  linkedMealIds: [], isCustom: false,
});

const LIST = [
  line('a', 'Titus / Mackerel Fish', 1, 'pieces', 1800, 2400),
  line('b', 'Yam (Medium Tuber)', 7, 'tuber', 2200, 3000),
  line('c', 'Eggs (Fresh Poultry)', 52, 'pieces', 200, 250),
  line('d', 'Red Onions', 7.5, 'heap', 500, 800),
];

test('three list edits applied in a row all land, and totals follow the lines', () => {
  let items = LIST;
  items = replaceGroceryLine(items, 'a', {
    name: 'Panla / Hake Fish (Budget)', category: 'Proteins', quantity: 1, unit: 'pieces', unitPriceMin: 900, unitPriceMax: 1200,
  });
  items = updateGroceryLine(items, 'b', { quantity: 5 }, 'mkt_mile1_ph', SAMPLE_MARKET_PRICES);
  items = removeGroceryLine(items, 'd');

  assert.deepEqual(items.map((i) => [i.name, i.quantity]), [
    ['Panla / Hake Fish (Budget)', 1],
    ['Yam (Medium Tuber)', 5],
    ['Eggs (Fresh Poultry)', 52],
  ]);
  const totals = recalculateGroceryTotals(items, 100000);
  assert.equal(totals.estimatedMinTotal, 900 + 5 * 2200 + 52 * 200);
  assert.equal(totals.estimatedMaxTotal, 1200 + 5 * 3000 + 52 * 250);
});

test('PlanContext edits start from the latest list, not the render-time copy', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/context/PlanContext.tsx'), 'utf8');
  for (const fn of ['updateGroceryItem', 'addCustomGroceryItem', 'removeGroceryItem', 'replaceGroceryItem']) {
    const start = src.indexOf(`const ${fn} = useCallback(`);
    const body = src.slice(start, src.indexOf('\n  );\n', start));
    assert.ok(body.includes('itemsRef.current'), `${fn} reads the latest list`);
    assert.ok(!/\bgroceryItems\b/.test(body), `${fn} does not use the render-time list`);
    assert.ok(!body.includes('setGroceryItems('), `${fn} sets the list through setItems`);
  }
});

const stockRow = (itemName: string, quantity: number, unit: string): StockItem => ({
  id: itemName, userId: 'u', itemName, category: 'Grains & Staples', quantity, unit,
  purchasedOn: '2026-12-01', expiresOn: '2027-06-01', lowStockAt: null, source: 'market', sourceRef: null, notes: '',
});

test('Chowie sees what the meals need, what is in the kitchen and what the list lacks', () => {
  const bean = SAMPLE_MEAL_TEMPLATES.find((t) => t.ingredients.some((i) => i.itemName === 'Honey Beans (Oloyin)'))!;
  const perServing = bean.ingredients.find((i) => i.itemName === 'Honey Beans (Oloyin)')!;
  const unit = perServing.unit;
  const meals = Array.from({ length: 40 }, () => ({ name: bean.name, servings: 2 }));
  const need = (perServing.baseQty * 2 * 40) / Math.max(1, bean.baseServings);
  const stock = [stockRow('Honey Beans (Oloyin)', 3.5, unit)];
  const got = (qty: number) =>
    lineNeeds([{ name: 'Honey Beans (Oloyin)', quantity: qty, unit }], meals, SAMPLE_MEAL_TEMPLATES, stock, '2026-12-04').get('Honey Beans (Oloyin)')!;

  const covered = got(Math.max(0, need - 3.5));
  assert.equal(covered.inKitchen, 3.5);
  assert.equal(covered.shortBy, 0);
  // Dropping the line, as the old "double-buy" advice did, leaves the plan short by what stock doesn't cover.
  assert.equal(got(0).shortBy, Math.round((need - 3.5) * 100) / 100);
});

test('mealCounts summarises every meal by dish', () => {
  const counts = mealCounts([{ name: 'A' }, { name: 'B' }, { name: 'A' }]);
  assert.deepEqual(counts, [{ meal: 'A', count: 2 }, { meal: 'B', count: 1 }]);
});

test('Chowie totals come from the grocery lines, not the stored plan row', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/chowieContext.ts'), 'utf8');
  assert.ok(src.includes('Number(activePlan.total_budget) - listMax'));
  assert.ok(!src.includes('- Number(activePlan.estimated_max_total)'));
});

test('changing only the unit keeps the same amount of food', () => {
  const rice = line('r', 'Rice (Local / Long Grain)', 2, 'mudu', 1500, 1800);
  const [after] = updateGroceryLine([rice], 'r', { unit: 'derica' }, 'mkt_mile1_ph', SAMPLE_MARKET_PRICES);
  assert.equal(after.unit, 'derica');
  assert.equal(after.quantity, 2.8, '2 mudu is 2.8 derica');
  assert.equal(after.lineTotalMin, Math.round(2.8 * after.unitPriceMin));
  assert.equal(after.lineTotalMax, Math.round(2.8 * after.unitPriceMax));
});

test('a unit change with a typed quantity keeps the typed quantity', () => {
  const rice = line('r', 'Rice (Local / Long Grain)', 2, 'mudu', 1500, 1800);
  const [after] = updateGroceryLine([rice], 'r', { unit: 'derica', quantity: 3 }, 'mkt_mile1_ph', SAMPLE_MARKET_PRICES);
  assert.equal(after.quantity, 3);
});

test('units that cannot be converted leave the number as it was', () => {
  const fish = line('f', 'Titus / Mackerel Fish', 2, 'pieces', 1800, 2400);
  const [after] = updateGroceryLine([fish], 'f', { unit: 'derica' }, 'mkt_mile1_ph', SAMPLE_MARKET_PRICES);
  assert.equal(after.quantity, 2);
});

test('the add-item form fills known foods and warns before going over budget', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/GroceryListPage.tsx'), 'utf8');
  assert.ok(src.includes('handleCustomNameChange(e.target.value)'), 'typing a known food fills its unit and price');
  assert.ok(src.includes('customOverBudget > 0'), 'the form warns when the item would push the list over budget');
});
