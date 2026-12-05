// Run: npm run test:coverage
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { buildGroceryFromMeals, generatePlan } from '../src/lib/plannerEngine.ts';
import { listCoverage, recipeIndex } from '../src/lib/listNeeds.ts';

const { foods, recipes } = starterCatalogRows();
const PANTRY = ['Seasoning Cubes & Salt Pack'];
const plan = (totalBudget: number) => generatePlan({
  userId: 'u', totalBudget, durationDays: 30, selectedDays: dayLabelsFor(30), householdAdults: 2, householdChildren: 0,
  locationArea: '', marketId: 'mkt_mile1_ph', marketName: 'Mile 1', dietType: 'halal', allergies: [], dislikes: [],
  pantryItems: PANTRY, includeLogisticsBuffer: true, preferCuisines: ['Yoruba'],
} as Parameters<typeof generatePlan>[0], undefined, 'p');

test('every ingredient of every planned meal, proteins included, is on the list or in the pantry', () => {
  applyCatalog(foods, recipes);
  for (const budget of [100000, 250000]) {
    const r = plan(budget);
    assert.ok(r.meals.length > 0);
    assert.deepEqual(listCoverage(r.groceryItems, r.meals, SAMPLE_MEAL_TEMPLATES, PANTRY, [], '2026-12-04'), { unresolvedMeals: [], missingIngredients: [] });
    const proteins = new Set(r.meals.flatMap((m) => SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId)!.ingredients
      .filter((i) => FOOD_CATALOG.find((f) => f.name === i.itemName)?.category === 'Proteins').map((i) => i.itemName)));
    for (const p of proteins) assert.ok(r.groceryItems.some((g) => g.name === p), `${p} missing at ₦${budget}`);
  }
  applyCatalog([], []);
});

test('renaming a planned dish keeps its ingredients on the refilled list', () => {
  applyCatalog(foods, recipes);
  const r = plan(250000);
  assert.ok(r.meals.every((m) => m.recipeId));
  const dish = r.meals.find((m) => SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId)!.ingredients.some((i) => i.itemName === 'Sardines (Tin)'))!;
  const dishRecipe = SAMPLE_MEAL_TEMPLATES.find((t) => t.id === dish.recipeId)!;
  applyCatalog(foods, recipes.map((x) => (x.name === dishRecipe.name ? { ...x, name: `${x.name} (renamed)` } : x)));
  const lines = buildGroceryFromMeals('p', 'u', r.meals, recipeIndex(), PANTRY, 'mkt_mile1_ph');
  const qty = (items: { name: string; quantity: number }[]) => items.find((g) => g.name === 'Sardines (Tin)')?.quantity;
  assert.equal(qty(lines), qty(r.groceryItems));
  const foodLines = r.groceryItems.filter((g) => FOOD_CATALOG.some((f) => f.name === g.name));
  assert.deepEqual(lines.map((g) => `${g.name} ${g.quantity}`).sort(), foodLines.map((g) => `${g.name} ${g.quantity}`).sort());
  assert.deepEqual(listCoverage(lines, r.meals, SAMPLE_MEAL_TEMPLATES, PANTRY, [], '2026-12-04'), { unresolvedMeals: [], missingIngredients: [] });
  applyCatalog([], []);
});

test('a list refilled once the catalogue has loaded is complete; before loading it would not be', () => {
  applyCatalog(foods, recipes);
  const r = plan(250000);
  applyCatalog([], []);
  const early = buildGroceryFromMeals('p', 'u', r.meals, recipeIndex(), PANTRY, 'mkt_mile1_ph');
  assert.ok(listCoverage(early, r.meals, SAMPLE_MEAL_TEMPLATES, PANTRY, [], '2026-12-04').unresolvedMeals.length > 0);
  applyCatalog(foods, recipes);
  const loaded = buildGroceryFromMeals('p', 'u', r.meals, recipeIndex(), PANTRY, 'mkt_mile1_ph');
  assert.deepEqual(listCoverage(loaded, r.meals, SAMPLE_MEAL_TEMPLATES, PANTRY, [], '2026-12-04'), { unresolvedMeals: [], missingIngredients: [] });
  applyCatalog([], []);
});

test('a saved meal with no recipe id still finds its recipe by name', () => {
  applyCatalog(foods, recipes);
  const r = plan(100000);
  const legacy = r.meals.map(({ recipeId: _drop, ...m }) => m);
  const lines = buildGroceryFromMeals('p', 'u', legacy, recipeIndex(), PANTRY, 'mkt_mile1_ph');
  assert.deepEqual(listCoverage(lines, legacy, SAMPLE_MEAL_TEMPLATES, PANTRY, [], '2026-12-04'), { unresolvedMeals: [], missingIngredients: [] });
  applyCatalog([], []);
});

test('every recipe named after a protein contains that protein', () => {
  applyCatalog(foods, recipes);
  const PROTEIN = /chicken|beef|meat|goat|fish|titus|mackerel|egg|ponmo|turkey|snail|prawn|shrimp|sardine|panla|stockfish/i;
  for (const t of SAMPLE_MEAL_TEMPLATES) {
    const named = t.name.match(PROTEIN)?.[0];
    if (named) assert.ok(t.ingredients.some((i) => new RegExp(named, 'i').test(i.itemName)), `${t.name} has no ${named}`);
  }
  applyCatalog([], []);
});
