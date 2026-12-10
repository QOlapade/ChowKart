// Run: npx tsx --test tests/basketNote.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { basketNote } from '../src/lib/basketNote.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, formatNaira, type PlannerInput } from '../src/lib/plannerEngine.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);

const input: PlannerInput = {
  userId: 'u', totalBudget: 100000, durationDays: 7, selectedDays: dayLabelsFor(7),
  householdAdults: 2, householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph',
  marketName: '', dietType: 'none', allergies: [], dislikes: [], pantryItems: ['Seasoning Cubes & Salt Pack'],
  includeLogisticsBuffer: true,
};
const plan = generatePlan(input, undefined, 'plan_fixed');

test('the Meals prices are below the basket, and the note says why with both totals', () => {
  const mealsMax = plan.meals.reduce((s, m) => s + m.estimatedCostMax, 0);
  const basketMax = plan.groceryItems.reduce((s, i) => s + i.lineTotalMax, 0);
  assert.ok(basketMax > mealsMax, 'the gap this note explains is real');
  const note = basketNote(plan.meals, plan.groceryItems);
  assert.ok(note);
  assert.match(note, /whole packs/);
  assert.match(note, /transport and gas reserve/);
  assert.ok(note.includes(formatNaira(mealsMax)));
  assert.ok(note.includes(formatNaira(basketMax)));
});

test('no reserve clause without a reserve line, and no note without meals or a gap', () => {
  const noReserve = plan.groceryItems.filter((i) => i.unit !== 'reserve');
  assert.doesNotMatch(basketNote(plan.meals, noReserve) ?? '', /reserve/);
  assert.equal(basketNote([], plan.groceryItems), null);
  assert.equal(basketNote(plan.meals, []), null);
  const cheap = plan.groceryItems.map((i) => ({ ...i, lineTotalMin: 0, lineTotalMax: 0 }));
  assert.equal(basketNote(plan.meals, cheap), null);
});
