// Run: npm run test:foodengine
// Acceptance checks from the "ChowKart food intelligence engine spec" (5 Dec 2026).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { FOOD_CATALOG, SAMPLE_MARKET_PRICES, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { MAX_PORTION_GRAMS, MIN_PORTION_GRAMS, hasSensibleFoodCombination, planWithFoodEngine } from '../src/lib/foodEngine.ts';
import { mealFamily } from '../src/lib/mealFamily.ts';
import { isPortionTag, readPortions } from '../src/lib/mealPortions.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { fitsSlot, generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import type { PlannedMeal } from '../src/types/chowkart';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const base: PlannerInput = {
  userId: 'u',
  totalBudget: 300_000,
  durationDays: 30,
  selectedDays: dayLabelsFor(30),
  householdAdults: 2,
  householdChildren: 0,
  locationArea: 'Ikeja',
  marketId: 'mkt_mile12',
  marketName: 'Mile 12 International Market',
  dietType: 'none',
  allergies: [],
  dislikes: [],
  pantryItems: [],
  includeLogisticsBuffer: true,
};

const recipeOf = (m: PlannedMeal) => SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId)!;
const mains = (meals: PlannedMeal[]) => meals.filter((m) => m.period !== 'Breakfast');
const hasMeat = (m: PlannedMeal) => m.tags.some(isPortionTag);
const engine = (over: Partial<PlannerInput> = {}) => {
  const input = { ...base, ...over };
  const days = input.durationDays;
  return planWithFoodEngine(input, SAMPLE_MARKET_PRICES, 'plan_test', dayLabelsFor(days), days, SAMPLE_MEAL_TEMPLATES, SAMPLE_MEAL_TEMPLATES);
};

test('₦300k, 2 adults, 30 days: full timetable, meat or fish in every lunch and dinner, 85 to 95% of budget', () => {
  const r = generatePlan(base, undefined, 'plan_test');
  assert.equal(r.meals.length, 90);
  assert.equal(r.requestedPlanFits, true);
  assert.equal(mains(r.meals).filter(hasMeat).length, 60);
  const used = r.plan.estimatedMaxTotal / base.totalBudget;
  assert.ok(used >= 0.85 && used <= 0.95, `uses ${(used * 100).toFixed(1)}% of the budget`);
  assert.equal(r.varietyNote, null);
});

test('₦300k: no main dish twice within 7 days, at most 4 times in 30, and 25 or more different mains', () => {
  const r = generatePlan(base, undefined, 'plan_test');
  const byRecipe = new Map<string, number[]>();
  for (const m of mains(r.meals)) byRecipe.set(m.recipeId!, [...(byRecipe.get(m.recipeId!) ?? []), m.dayIndex]);
  for (const [id, days] of byRecipe) {
    assert.ok(days.length <= 4, `${id} ${days.length} times`);
    const sorted = [...days].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) assert.ok(sorted[i] - sorted[i - 1] >= 7, `${id} on days ${sorted[i - 1] + 1} and ${sorted[i] + 1}`);
  }
  assert.ok(byRecipe.size >= 25, `${byRecipe.size} different mains`);
});

test('₦300k: breakfasts are light, swallows only at lunch, eggs 40 or fewer, chicken, beef and fish all bought', () => {
  const r = generatePlan(base, undefined, 'plan_test');
  for (const m of r.meals.filter((x) => x.period === 'Breakfast')) {
    const t = recipeOf(m);
    assert.ok(fitsSlot(t, 'Breakfast'), m.name);
    assert.ok(!['rice', 'noodles', 'swallow'].includes(mealFamily(t)), `${m.name} at breakfast`);
  }
  for (const m of r.meals) assert.ok(fitsSlot(recipeOf(m), m.period), `${m.name} at ${m.period}`);
  const eggs = r.groceryItems.find((g) => g.name === 'Eggs (Fresh Poultry)')?.quantity ?? 0;
  assert.ok(eggs <= 40, `${eggs} eggs`);
  const proteins = new Set(r.groceryItems.map((g) => g.name));
  assert.ok(proteins.has('Chicken (Frozen Cuts)'), 'chicken');
  assert.ok(proteins.has('Beef (With Bone)') || proteins.has('Goat Meat'), 'beef or goat');
  assert.ok([...proteins].some((n) => /fish|titus|panla/i.test(n)), 'fish');
});

test('the meat portion grows with the budget, between 50 g and 150 g a person', () => {
  const small = engine({ totalBudget: 200_000 })!;
  const big = engine({ totalBudget: 350_000 })!;
  assert.ok(small && big);
  assert.ok(small.portionGrams >= MIN_PORTION_GRAMS && big.portionGrams <= MAX_PORTION_GRAMS);
  assert.ok(big.portionGrams > small.portionGrams, `${small.portionGrams} g vs ${big.portionGrams} g`);
});

test('the list buys the meat the portions need', () => {
  const r = generatePlan(base, undefined, 'plan_test');
  const chickenKg = mains(r.meals)
    .flatMap((m) => readPortions(m.tags).map((p) => ({ ...p, servings: m.servings })))
    .filter((p) => p.itemName === 'Chicken (Frozen Cuts)')
    .reduce((s, p) => s + p.qty * p.servings, 0);
  const bought = r.groceryItems.find((g) => g.name === 'Chicken (Frozen Cuts)')?.quantity ?? 0;
  assert.ok(chickenKg > 0);
  assert.ok(bought >= chickenKg - 1e-6 && bought <= chickenKg + 0.25, `needs ${chickenKg} kg, buys ${bought} kg`);
});

test('₦150k: meat or fish in most mains, within budget, and the plan says how many', () => {
  const r = generatePlan({ ...base, totalBudget: 150_000 }, undefined, 'plan_test');
  assert.equal(r.meals.length, 90);
  assert.ok(r.plan.estimatedMaxTotal <= 150_000);
  const withMeat = mains(r.meals).filter(hasMeat).length;
  assert.ok(withMeat >= 50, `${withMeat} of 60 with meat`);
  if (withMeat < 60) assert.match(r.varietyNote ?? '', new RegExp(`^To stay within ₦150,000, ${withMeat} of 60 lunches and dinners have meat or fish`));
  const uses = new Map<string, number>();
  for (const m of r.meals) uses.set(m.recipeId!, (uses.get(m.recipeId!) || 0) + 1);
  assert.ok(Math.max(...uses.values()) <= 7);
});

test('kitchen stock saves money that goes back into bigger portions', () => {
  const without = engine({ totalBudget: 200_000 })!;
  const withStock = engine({
    totalBudget: 200_000,
    stockOnHand: { 'Rice (Local / Long Grain)': 8, 'Groundnut / Vegetable Oil (75cl)': 3, 'Red Palm Oil (75cl Bottle)': 2 },
  })!;
  assert.ok(withStock.portionGrams >= without.portionGrams, `${withStock.portionGrams} g with stock vs ${without.portionGrams} g`);
  const total = (p: typeof without) => p.groceryItems.reduce((s, g) => s + g.lineTotalMax, 0);
  assert.ok(total(withStock) <= 200_000);
});

test('vegetarians get no meat or fish side, and nothing unrealistic (pancakes, apples, prawns) is planned', () => {
  const r = generatePlan({ ...base, dietType: 'vegetarian' }, undefined, 'plan_test');
  const meat = new Set(FOOD_CATALOG.filter((f) => f.category === 'Proteins' && /chicken|beef|goat|fish|titus|panla|ponmo|sardine/i.test(f.name)).map((f) => f.name));
  assert.ok(r.groceryItems.every((g) => !meat.has(g.name)), r.groceryItems.filter((g) => meat.has(g.name)).map((g) => g.name).join(', '));
  const all = generatePlan(base, undefined, 'plan_test');
  assert.ok(all.meals.every((m) => !/pancake|apple|prawn|shrimp/i.test(m.name)));
});

test('a dish without its own meat gets a side, shown in its name', () => {
  const r = generatePlan({ ...base, totalBudget: 250_000 }, undefined, 'plan_test');
  const withSide = mains(r.meals).filter((m) => / \+ /.test(m.name));
  for (const m of withSide) {
    assert.match(m.name, / \+ (Chicken|Beef|Fish|Ponmo|Panla Fish)$/);
    assert.equal(readPortions(m.tags).length, 1);
  }
});

test('tight budgets: every day still has a protein, and lunch and dinner are different kinds of dish', async () => {
  const { planBalance } = await import('../src/lib/nutrition.ts');
  for (const totalBudget of [100_000, 120_000]) {
    const r = generatePlan({ ...base, totalBudget, marketId: 'mkt_mile1_ph', pantryItems: ['Seasoning Cubes & Salt Pack', 'Rice (Local / Long Grain)'] }, undefined, 'plan_live');
    const noProtein = planBalance(r.meals).filter((d) => d.missing.includes('protein'));
    assert.deepEqual(noProtein.map((d) => d.dayLabel), [], `₦${totalBudget}`);
    for (let d = 0; d < r.plan.durationDays; d += 1) {
      const lunch = r.meals.find((m) => m.dayIndex === d && m.period === 'Lunch');
      const dinner = r.meals.find((m) => m.dayIndex === d && m.period === 'Dinner');
      if (lunch && dinner) assert.notEqual(mealFamily(recipeOf(lunch)), mealFamily(recipeOf(dinner)), `₦${totalBudget} day ${d + 1}: ${lunch.name} / ${dinner.name}`);
    }
  }
});

test('meals with a side still resolve to their recipe by name', async () => {
  const { baseDishName } = await import('../src/lib/mealPortions.ts');
  assert.equal(baseDishName('Plain Jollof Rice + Panla Fish'), 'Plain Jollof Rice');
  assert.equal(baseDishName('Plain Jollof Rice'), 'Plain Jollof Rice');
});

test('₦20k, 1 adult, 7 days with oil and seasoning at home: a full week with meat or fish in every lunch and dinner', () => {
  const r = generatePlan(
    {
      ...base,
      totalBudget: 20_000,
      durationDays: 7,
      selectedDays: dayLabelsFor(7),
      householdAdults: 1,
      marketId: 'mkt_mile1_ph',
      pantryItems: ['Red Palm Oil (75cl Bottle)', 'Groundnut / Vegetable Oil (75cl)', 'Seasoning Cubes & Salt Pack', 'Ground Crayfish'],
    },
    undefined,
    'plan_x',
  );
  assert.equal(r.meals.length, 21);
  assert.equal(mains(r.meals).filter(hasMeat).length, 14);
  assert.ok(r.plan.estimatedMaxTotal <= 20_000);
  assert.ok(!/the rest are beans/.test(r.varietyNote ?? ''), r.varietyNote ?? '');
});


test('recipe quality rejects incoherent breakfast combinations and preserves recognised pairings', () => {
  const pap = SAMPLE_MEAL_TEMPLATES.find((t) => t.id === 'meal_pap_akara')!;
  assert.ok(hasSensibleFoodCombination(pap), 'pap and akara is an accepted breakfast');

  const invalid = (name: string, ingredients: string[]) => ({
    ...pap,
    name,
    ingredients: ingredients.map((itemName) => ({ itemName, baseQty: 1, unit: 'pieces' })),
  });
  assert.equal(hasSensibleFoodCombination(invalid('Pap and egg', ['Ogi / Akamu (Fresh Pap Wrap)', 'Eggs (Fresh Poultry)'])), false);
  assert.equal(hasSensibleFoodCombination(invalid('Pap and fruit', ['Ogi / Akamu (Fresh Pap Wrap)', 'Sweet Oranges'])), false);
  assert.equal(hasSensibleFoodCombination(invalid('Garri and groundnut', ['Garri (Ijebu / Yellow)', 'Roasted Groundnut & Milk Sachet'])), false);
  assert.ok(hasSensibleFoodCombination(invalid('Okro soup and eba', ['Fresh Okro', 'Garri (Ijebu / Yellow)', 'Panla / Hake Fish (Budget)'])));
});
