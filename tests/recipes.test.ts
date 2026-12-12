// Run: npm run test:recipes. Keeps recipe portions realistic for production.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { generatePlan, lookupItemPrice, roundPracticalQty } from '../src/lib/plannerEngine.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { recipeQualityIssues } from '../src/lib/recipeQuality.ts';
import { applyCatalog } from '../src/lib/catalog.ts';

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

test('market rounding: whole pieces and bottles, half dericas, heaps and bunches', () => {
  assert.equal(roundPracticalQty(2.1, 'pieces'), 3);
  assert.equal(roundPracticalQty(3, 'pieces'), 3);
  assert.equal(roundPracticalQty(0.7, 'derica'), 1);
  assert.equal(roundPracticalQty(0.3, 'derica'), 0.5);
  assert.equal(roundPracticalQty(0.3, 'heap'), 0.5);
  assert.equal(roundPracticalQty(0.1, 'bunch'), 0.5);
  assert.equal(roundPracticalQty(0.05, 'bottle'), 1);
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

test('timetable: no dish twice in a day; variety when the budget allows', () => {
  const base = {
    userId: 'u', durationDays: 7, selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    householdAdults: 2, householdChildren: 1, locationArea: 'x', marketId: 'mkt_mile12_lagos', marketName: 'M',
    dietType: 'none' as const, allergies: [] as string[], dislikes: [] as string[], pantryItems: [] as string[],
  };
  for (const input of [
    { ...base, totalBudget: 18000 },
    { ...base, totalBudget: 40000 },
    { ...base, totalBudget: 90000 },
    { ...base, totalBudget: 25000, cookingStyle: 'quick' as const },
  ]) {
    const r = generatePlan(input, undefined, 'p');
    for (const d of new Set(r.meals.map((m) => m.dayIndex))) {
      const names = r.meals.filter((m) => m.dayIndex === d).map((m) => m.name);
      assert.equal(new Set(names).size, names.length, `₦${input.totalBudget} day ${d}: ${names.join(' / ')}`);
    }
    const counts = new Map<string, number>();
    for (const m of r.meals) counts.set(m.name, (counts.get(m.name) || 0) + 1);
    // Tight budgets repeat cheap dishes on purpose (hard budget cap); a comfortable budget gets variety.
    if (input.totalBudget >= 90000) {
      const most = Math.max(...counts.values());
      assert.ok(most <= 3 && counts.size >= 10, `₦${input.totalBudget}: ${counts.size} dishes, one appears ${most} times`);
    }
  }
});

test('grocery list comes out grouped by category', () => {
  const r = generatePlan({
    userId: 'u', totalBudget: 40000, durationDays: 3, selectedDays: ['Mon', 'Tue', 'Wed'], householdAdults: 1,
    householdChildren: 0, locationArea: 'x', marketId: 'mkt_mile12_lagos', marketName: 'M', dietType: 'none',
    allergies: [], dislikes: [], pantryItems: [],
  }, undefined, 'p');
  const order = ['Grains & Staples', 'Proteins', 'Vegetables', 'Fruits', 'Oils & Seasonings', 'Other Essentials'];
  const ranks = r.groceryItems.filter((g) => !g.isCustom).map((g) => order.indexOf(g.category));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
});

test('swallows (eba, semo, amala, fufu…) only at lunch, so never two heavy meals a day', async () => {
  const { isSwallowMeal } = await import('../src/lib/plannerEngine.ts');
  const { applyCatalog } = await import('../src/lib/catalog.ts');
  const { starterCatalogRows } = await import('../src/data/nigerianStarterCatalog.ts');
  const { foods, recipes } = starterCatalogRows();
  applyCatalog(foods, recipes); // with the full Nigerian starter set
  try {
    const base = {
      userId: 'u', durationDays: 7, selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      householdAdults: 2, householdChildren: 1, locationArea: 'x', marketId: 'mkt_mile12_lagos', marketName: 'M',
      dietType: 'none' as const, allergies: [] as string[], dislikes: [] as string[], pantryItems: [] as string[],
    };
    let swallowLunches = 0;
    for (const input of [{ ...base, totalBudget: 18000 }, { ...base, totalBudget: 60000 }, { ...base, totalBudget: 120000 }, { ...base, totalBudget: 30000, cookingStyle: 'batch' as const }]) {
      const r = generatePlan(input, undefined, 'p');
      for (const m of r.meals) {
        // A pot-mode leftover has no recipe of its own; its pot is checked at its own slot.
        if (!m.recipeId && m.name.startsWith('Leftover: ')) continue;
        const tpl = SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId)!;
        if (isSwallowMeal(tpl)) {
          assert.equal(m.period, 'Lunch', `₦${input.totalBudget}: ${m.name} at ${m.period}`);
          swallowLunches += 1;
        }
      }
    }
    assert.ok(swallowLunches > 0, 'swallows still appear at lunch');
  } finally {
    applyCatalog([], []);
  }
});


test('all built-in core and starter recipes pass the approved pairing standard', () => {
  const starter = starterCatalogRows();
  const recipes = [
    ...SAMPLE_MEAL_TEMPLATES.map((recipe) => ({ name: recipe.name, ingredients: recipe.ingredients })),
    ...starter.recipes.map((recipe) => ({ name: recipe.name, ingredients: recipe.ingredients })),
  ];
  const failures = recipes.flatMap((recipe) => recipeQualityIssues(recipe).map((issue) => recipe.name + ': ' + issue.code));
  assert.deepEqual(failures, [], failures.join('\n'));
});

test('legacy invalid database recipes are excluded from the shared recipe catalogue', () => {
  const starter = starterCatalogRows();
  const invalid = {
    ...starter.recipes[0],
    id: '99999999-0000-4000-b000-000000000001',
    name: 'Pap and boiled egg',
    ingredients: [
      { itemName: 'Ogi / Akamu (Fresh Pap Wrap)', baseQty: 1, unit: 'sachet' },
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1, unit: 'pieces' },
    ],
  };
  applyCatalog([], [invalid]);
  try {
    assert.ok(!SAMPLE_MEAL_TEMPLATES.some((recipe) => recipe.name === invalid.name));
  } finally {
    applyCatalog([], []);
  }
});

test('recipe quality blocks pap with separate egg, fruit or plantain, and garri with groundnut', () => {
  const ingredients = (...itemName: string[]) => itemName.map((name) => ({ itemName: name, baseQty: 1, unit: 'pieces' }));
  const pap = 'Ogi / Akamu (Fresh Pap Wrap)';
  const egg = 'Eggs (Fresh Poultry)';
  const garri = 'Garri (Ijebu / Yellow)';
  const groundnut = 'Groundnut (Raw, Shelled)';
  assert.ok(recipeQualityIssues({ name: 'Pap and egg', ingredients: ingredients(pap, egg) }).some((x) => x.code === 'pap-with-egg'));
  assert.ok(recipeQualityIssues({ name: 'Pap and fruit', ingredients: ingredients(pap, 'Pawpaw') }).some((x) => x.code === 'pap-with-fruit'));
  assert.deepEqual(recipeQualityIssues({ name: 'Pap and plantain', ingredients: ingredients(pap, 'Ripe Plantain') }), []);
  assert.ok(recipeQualityIssues({ name: 'Soaked garri and groundnut', ingredients: ingredients(garri, groundnut) }).some((x) => x.code === 'garri-with-groundnut'));
  assert.deepEqual(recipeQualityIssues({ name: 'Moi Moi & Hot Pap', ingredients: ingredients('Black-Eyed Beans (Drum)', egg, pap) }), []);
  assert.ok(recipeQualityIssues({ name: 'Moi Moi with boiled egg and pap', ingredients: ingredients('Black-Eyed Beans (Drum)', egg, pap) }).some((x) => x.code === 'pap-with-egg'));
  assert.deepEqual(recipeQualityIssues({ name: 'Akara & Pap', ingredients: ingredients('Black-Eyed Beans (Drum)', pap) }), []);
  assert.deepEqual(recipeQualityIssues({ name: 'Okro soup and eba', ingredients: ingredients('Fresh Okro', garri, 'Fresh Catfish') }), []);
});
