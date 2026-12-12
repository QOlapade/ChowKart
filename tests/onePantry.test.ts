import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { buildGroceryFromMeals, generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import { recipeIndex } from '../src/lib/listNeeds.ts';
import { listSyncMessage, summariseListSync } from '../src/lib/listSync.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

test('sync summary names what dropped off, what shrank and what came back, and skips custom lines', () => {
  const before = [
    { name: 'Rice (Local / Long Grain)', quantity: 4, unit: 'derica' },
    { name: 'Vegetable Oil (75cl)', quantity: 2, unit: 'bottle' },
    { name: 'Tomatoes', quantity: 3, unit: 'paint rubber' },
    { name: 'My own snack', quantity: 1, unit: 'pack', isCustom: true },
  ];
  const after = [
    { name: 'Vegetable Oil (75cl)', quantity: 1, unit: 'bottle' },
    { name: 'Tomatoes', quantity: 3, unit: 'paint rubber' },
    { name: 'Seasoning Cubes & Salt Pack', quantity: 1, unit: 'pack' },
  ];
  const s = summariseListSync(before, after);
  assert.deepEqual(s.removed, ['Rice (Local / Long Grain)']);
  assert.deepEqual(s.reduced, ['Vegetable Oil (75cl)']);
  assert.deepEqual(s.added, ['Seasoning Cubes & Salt Pack']);
  assert.equal(
    listSyncMessage(s),
    'Your grocery list took off 1 item you have (Rice), buys less of 1 item (Vegetable Oil) and now buys 1 item you no longer have (Seasoning Cubes & Salt Pack).'
  );
  assert.equal(listSyncMessage({ removed: [], reduced: [], added: [] }), 'Your grocery list already matches your stock.');
});

test('rebuilding the list with stock on hand and always-have staples drops those lines', () => {
  const input: PlannerInput = {
    userId: 'u', totalBudget: 120000, durationDays: 7, selectedDays: dayLabelsFor(7),
    householdAdults: 2, householdChildren: 0, locationArea: 'Ikeja', marketId: 'mkt_shoprite_ikeja',
    marketName: 'Shoprite', dietType: 'none', allergies: [], dislikes: [], pantryItems: [],
  };
  const plan = generatePlan(input, undefined, 'p_one_pantry');
  const byName = recipeIndex();
  const fresh = buildGroceryFromMeals('p_one_pantry', 'u', plan.meals, byName, [], input.marketId);
  assert.ok(fresh.length > 2);
  const [first, second] = fresh;
  // Plenty of the first line in the kitchen, and the second kept as an always-have staple.
  const synced = buildGroceryFromMeals(
    'p_one_pantry', 'u', plan.meals, byName, [second.name], input.marketId, undefined, fresh,
    { [first.name]: 10_000 }
  );
  const s = summariseListSync(fresh, synced);
  assert.ok(s.removed.includes(first.name), `${first.name} should come off the list`);
  assert.ok(s.removed.includes(second.name), `${second.name} should come off the list`);
  assert.deepEqual(s.added, []);
});

test('Kitchen Stock is the one place to edit staples and sync them to the list', () => {
  const stockPage = read('src/pages/KitchenStockPage.tsx');
  assert.match(stockPage, /<AlwaysHavePicker onChanged=/);
  assert.match(stockPage, /Sync stock to list/);
  assert.match(stockPage, /await syncListWithStock\(\)/);

  const home = read('src/pages/HomePage.tsx');
  assert.doesNotMatch(home, /NIGERIAN_PANTRY_STAPLES/);
  assert.match(home, /to="\/kitchen-stock"/);

  const profile = read('src/pages/ProfileSettingsPage.tsx');
  assert.doesNotMatch(profile, /NIGERIAN_PANTRY_STAPLES/);
  const save = profile.slice(profile.indexOf('await saveUserProfile({'), profile.indexOf('setSavedMsg('));
  assert.doesNotMatch(save, /pantryItems/, 'saving the profile must not overwrite staples edited in Kitchen Stock');
});

test('the list sync uses the current staples and rebuilds from the same meals', () => {
  const ctx = read('src/context/PlanContext.tsx');
  const block = ctx.slice(ctx.indexOf('const syncListWithStock = useCallback'), ctx.indexOf('const replacePlannedMeal = useCallback'));
  assert.match(block, /profile\?\.pantryItems/);
  assert.match(block, /dbUpdate\('plans', \{ id: plan\.id, user_id: user\.uid \}, \{ pantryItems \}\)/);
  assert.match(block, /await syncMealsAndGroceries\(plan, meals\)/);
});

test('/stock and /pantry open Kitchen Stock instead of falling through to Home', () => {
  const app = read('src/App.tsx');
  assert.match(app, /path="\/stock" element=\{<Navigate to="\/kitchen-stock" replace \/>\}/);
  assert.match(app, /path="\/pantry" element=\{<Navigate to="\/kitchen-stock" replace \/>\}/);
});

test('staple taps build on the latest list, so fast taps are not lost', () => {
  const picker = read('src/components/AlwaysHavePicker.tsx');
  assert.match(picker, /const cur = latest\.current;/);
  assert.match(picker, /latest\.current = next;/);
});
