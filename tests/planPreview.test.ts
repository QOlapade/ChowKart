// Run: npx tsx --test tests/planPreview.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import { groupPreviewMeals, openPreviewDays } from '../src/lib/planPreview.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);

test('preview meals are grouped by day, Breakfast to Dinner, whatever order they arrive in', () => {
  const days = groupPreviewMeals([
    { dayIndex: 1, dayLabel: 'Tue', period: 'Dinner', name: 'Jollof', servings: 2 },
    { dayIndex: 0, dayLabel: 'Mon', period: 'Lunch', name: 'Amala', servings: 2 },
    { dayIndex: 0, dayLabel: 'Mon', period: 'Breakfast', name: 'Akara', servings: 2 },
    { dayIndex: 1, dayLabel: 'Tue', period: 'Breakfast', name: 'Pap', servings: 2 },
  ]);
  assert.deepEqual(days.map((d) => d.dayLabel), ['Mon', 'Tue']);
  assert.deepEqual(days[0].meals.map((m) => m.period), ['Breakfast', 'Lunch']);
  assert.deepEqual(days[1].meals.map((m) => m.name), ['Pap', 'Jollof']);
  assert.deepEqual(groupPreviewMeals([]), []);
});

test('short plans open every day; longer plans open only the first', () => {
  assert.equal(openPreviewDays(1), 1);
  assert.equal(openPreviewDays(3), 3);
  assert.equal(openPreviewDays(7), 1);
});

test('a generated week shows every planned meal in the preview', () => {
  const input: PlannerInput = {
    userId: 'u', totalBudget: 100000, durationDays: 7, selectedDays: dayLabelsFor(7),
    householdAdults: 2, householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph',
    marketName: '', dietType: 'none', allergies: [], dislikes: [], pantryItems: [],
    includeLogisticsBuffer: true,
  };
  const r = generatePlan(input, undefined, 'plan_preview');
  const days = groupPreviewMeals(r.meals);
  assert.equal(days.length, 7);
  assert.equal(days.reduce((n, d) => n + d.meals.length, 0), r.meals.length);
});

test('the planner shows its meals before saving and the button says Save plan', () => {
  const page = read('src/pages/PlannerPage.tsx');
  assert.match(page, /<PlanMealsPreview meals=\{preview\.meals\} \/>/);
  assert.match(page, /'Save plan'/);
  assert.doesNotMatch(page, /Save & Open Grocery List/);
});

test('the Meals empty state sends people back to the planner', () => {
  const meals = read('src/pages/MealsPage.tsx');
  assert.match(meals, /to="\/planner"[\s\S]{0,300}Open the planner/);
  assert.match(meals, /press Save plan/);
});
