// Run: npm run test:recipes. Keeps recipe portions realistic for production.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { generatePlan, lookupItemPrice, roundPracticalQty } from '../src/lib/plannerEngine.ts';

/** Grams (or ml) in one market unit; must match the comment above SAMPLE_MEAL_TEMPLATES. */
const GRAMS: Record<string, number> = {
  'Rice (Local / Long Grain)': 850, 'Honey Beans (Oloyin)': 800, 'Garri (Ijebu / Yellow)': 650, 'Yam (Medium Tuber)': 2000,
  'Spaghetti (500g Pack)': 500, 'Semovita / Wheat Flour (1kg)': 1000, 'Agege / Sliced Bread (Loaf)': 600,
  'Fresh Tomatoes': 4000, 'Tatashe & Rodo (Pepper Mix)': 300, 'Red Onions': 500, 'Ugu (Fluted Pumpkin Leaves)': 300,
  'Fresh Okro': 300, 'Egusi (Ground Melon Seeds)': 120, 'Red Palm Oil (75cl Bottle)': 750, 'Groundnut / Vegetable Oil (75cl)': 750,
  'Titus / Mackerel Fish': 450, 'Panla / Hake Fish (Budget)': 600, 'Chicken (Frozen Cuts)': 1000, 'Ground Crayfish': 60,
  'Tomato Paste (70g Sachet)': 70,
};
const STARCH = new Set(['Rice (Local / Long Grain)', 'Honey Beans (Oloyin)', 'Garri (Ijebu / Yellow)', 'Yam (Medium Tuber)', 'Spaghetti (500g Pack)', 'Semovita / Wheat Flour (1kg)', 'Agege / Sliced Bread (Loaf)']);
const FLESH = new Set(['Titus / Mackerel Fish', 'Panla / Hake Fish (Budget)', 'Chicken (Frozen Cuts)']);
const OIL = new Set(['Red Palm Oil (75cl Bottle)', 'Groundnut / Vegetable Oil (75cl)']);

test('recipes are written per person', () => {
  for (const m of SAMPLE_MEAL_TEMPLATES) assert.equal(m.baseServings, 1, m.name);
});

test('every ingredient uses the food’s own unit', () => {
  for (const m of SAMPLE_MEAL_TEMPLATES)
    for (const i of m.ingredients) {
      const f = FOOD_CATALOG.find((x) => x.name === i.itemName);
      assert.ok(f, `${m.name}: unknown food ${i.itemName}`);
      assert.equal(i.unit, f!.defaultUnit, `${m.name}: ${i.itemName}`);
    }
});

test('portions per person are realistic', () => {
  for (const m of SAMPLE_MEAL_TEMPLATES) {
    let starch = 0;
    for (const i of m.ingredients) {
      const g = GRAMS[i.itemName] ? i.baseQty * GRAMS[i.itemName] : null;
      if (g === null) continue;
      if (STARCH.has(i.itemName)) starch += g;
      if (FLESH.has(i.itemName)) assert.ok(g >= 80 && g <= 200, `${m.name}: ${i.itemName} ${g} g`);
      if (OIL.has(i.itemName)) assert.ok(g <= 40, `${m.name}: ${i.itemName} ${g} ml`);
      if (i.itemName === 'Red Onions') assert.ok(g <= 40, `${m.name}: onions ${g} g`);
      if (i.itemName === 'Fresh Tomatoes') assert.ok(g <= 150, `${m.name}: tomatoes ${g} g`);
    }
    if (starch > 0) assert.ok(starch >= 70 && starch <= 350, `${m.name}: starch ${Math.round(starch)} g`);
    const eggs = m.ingredients.find((i) => i.itemName === 'Eggs (Fresh Poultry)')?.baseQty ?? 0;
    assert.ok(eggs <= 2, `${m.name}: ${eggs} eggs`);
    const seasoning = m.ingredients.find((i) => i.itemName === 'Seasoning Cubes & Salt Pack')?.baseQty ?? 0;
    assert.ok(seasoning <= 0.1, `${m.name}: ${seasoning * 10} cubes`);
  }
});

test('one person-meal costs a realistic amount at sample prices', () => {
  for (const m of SAMPLE_MEAL_TEMPLATES) {
    const cost = m.ingredients.reduce((sum, i) => {
      const p = lookupItemPrice(i.itemName, 'mkt_mile12_lagos', i.unit);
      return sum + i.baseQty * (p.unitPriceMin + p.unitPriceMax) / 2;
    }, 0);
    assert.ok(cost >= 150 && cost <= 1800, `${m.name}: ₦${Math.round(cost)} per person`);
  }
});

test('market rounding: whole pieces, half dericas, quarter heaps', () => {
  assert.equal(roundPracticalQty(2.1, 'pieces'), 3);
  assert.equal(roundPracticalQty(3, 'pieces'), 3);
  assert.equal(roundPracticalQty(0.7, 'derica'), 1);
  assert.equal(roundPracticalQty(0.3, 'derica'), 0.5);
  assert.equal(roundPracticalQty(0.3, 'heap'), 0.5);
  assert.equal(roundPracticalQty(0.1, 'bunch'), 0.25);
  assert.equal(roundPracticalQty(0.05, 'bottle'), 0.25);
});

test('a 7-day family week costs a believable amount (not demo-sized)', () => {
  const r = generatePlan({
    userId: 'u', totalBudget: 60000, durationDays: 7, selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    householdAdults: 2, householdChildren: 1, locationArea: 'x', marketId: 'mkt_mile12_lagos', marketName: 'M',
    dietType: 'none', allergies: [], dislikes: [], pantryItems: [],
  }, undefined, 'p');
  assert.ok(r.plan.estimatedMaxTotal >= 30000 && r.plan.estimatedMaxTotal <= 80000, `₦${r.plan.estimatedMaxTotal}`);
  const qty = (name: string) => r.groceryItems.find((g) => g.name === name)?.quantity ?? 0;
  assert.ok(qty('Fresh Tomatoes') <= 1.5, `tomatoes ${qty('Fresh Tomatoes')} paint rubber`);
  assert.ok(qty('Red Onions') <= 4, `onions ${qty('Red Onions')} heaps`);
  assert.ok(qty('Seasoning Cubes & Salt Pack') <= 3, `seasoning ${qty('Seasoning Cubes & Salt Pack')} packs`);
});
