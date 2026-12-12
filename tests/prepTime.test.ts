// Run: npx tsx --test tests/prepTime.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog, recipeForMeal } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import { formatPrepTime } from '../src/lib/prepTime.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);

test('prep times read as minutes and hours', () => {
  assert.equal(formatPrepTime(25), '25 min');
  assert.equal(formatPrepTime(60), '1 hr');
  assert.equal(formatPrepTime(70), '1 hr 10 min');
  assert.equal(formatPrepTime(0), null);
  assert.equal(formatPrepTime(undefined), null);
  assert.equal(formatPrepTime(Number.NaN), null);
});

test('every meal in a generated week finds its recipe prep time', () => {
  const input: PlannerInput = {
    userId: 'u', totalBudget: 100000, durationDays: 7, selectedDays: dayLabelsFor(7),
    householdAdults: 2, householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph',
    marketName: '', dietType: 'none', allergies: [], dislikes: [], pantryItems: [],
    includeLogisticsBuffer: true,
  };
  const { meals } = generatePlan(input, undefined, 'plan_prep');
  assert.ok(meals.length > 0);
  for (const m of meals) assert.ok(formatPrepTime(recipeForMeal(m)?.prepMinutes), `${m.name} has a prep time`);
});

test('meal cards and the recipe view show the prep time', () => {
  const page = fs.readFileSync(path.join(ROOT, 'src/pages/MealsPage.tsx'), 'utf8');
  assert.match(page, /About \{prep\} to cook/);
  assert.match(page, /formatPrepTime\(recipeForMeal\(detailMeal\)\?\.prepMinutes\)/);
});
