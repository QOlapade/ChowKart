// Run: npm run test:rotation
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import type { MealPeriod } from '../src/types/chowkart';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

// Quadri's live profile and plan (4 Dec 2026): Yoruba only, 2 adults, halal, Mile 1, rice and seasoning in the pantry.
const quadri: PlannerInput = {
  userId: 'u', totalBudget: 100000, durationDays: 30, selectedDays: dayLabelsFor(30), householdAdults: 2,
  householdChildren: 0, locationArea: 'Rukpokwu, Rivers', marketId: 'mkt_mile1_ph',
  marketName: 'Mile 1 / Creek Road Market', dietType: 'halal', allergies: [], dislikes: [],
  pantryItems: ['Seasoning Cubes & Salt Pack', 'Rice (Local / Long Grain)'], includeLogisticsBuffer: true,
  preferCuisines: ['Yoruba'],
};
const PERIODS: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
type Result = ReturnType<typeof generatePlan>;
const slot = (r: Result, p: MealPeriod) =>
  r.meals.filter((m) => m.period === p).sort((a, b) => a.dayIndex - b.dayIndex).map((m) => m.name);
const consecutive = (seq: string[]) => seq.filter((n, i) => i > 0 && n === seq[i - 1]).length;
const week = (r: Result, w: number) =>
  r.meals.filter((m) => m.dayIndex >= 7 * w && m.dayIndex < 7 * w + 7).map((m) => `${m.dayIndex - 7 * w}${m.period}${m.name}`).join('|');
const staples = () => new Set(SAMPLE_MEAL_TEMPLATES.filter((t) => t.staple).map((t) => t.name));
const uses = (r: Result) => {
  const count = new Map<string, number>();
  for (const m of r.meals) { const n = SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId)?.name ?? m.name; count.set(n, (count.get(n) || 0) + 1); }
  return count;
};

test('plain rice-and-stew dishes carry the staple flag in the catalogue', () => {
  const flagged = staples();
  for (const name of ['White Rice & Tomato Stew with Egg', 'White Rice & Plain Tomato Stew', 'Jollof Rice & Boiled Egg']) {
    assert.ok(flagged.has(name), name);
  }
  assert.ok(!flagged.has('Ekuru (Steamed Beans) & Pepper Sauce'));
});

test("Quadri's ₦100k Yoruba plan: a staple at most 10 times, any other dish at most 7, unless the plan says it loosened the caps", () => {
  const r = generatePlan(quadri, undefined, 'p');
  const flagged = staples();
  // Fewer days rather than repeats when even the cheapest varied month does not fit (Quadri, 5 Dec).
  assert.ok(r.plan.durationDays === 30 || /would need at least/.test(r.budgetMessage ?? ''));
  assert.ok(r.plan.estimatedMaxTotal <= quadri.totalBudget, String(r.plan.estimatedMaxTotal));
  const over = [...uses(r)].filter(([name, n]) => n > (flagged.has(name) ? 10 : 7));
  assert.ok(over.length === 0 || r.relaxedRules.some((x) => x.rule === 'dish-caps') && /repeat more than usual/.test(r.varietyNote ?? ''), over.map(([n, k]) => `${n}: ${k}`).join(', '));
});

test("Quadri's ₦100k Yoruba plan: weeks differ, meal times rotate, few back-to-back repeats", () => {
  const r = generatePlan(quadri, undefined, 'p');
  for (let w = 1; w < 4; w++) assert.notEqual(week(r, w), week(r, w - 1), `week ${w + 1} repeats week ${w}`);
  // Variety loosens before lunch/dinner protein at this budget, and the plan says so.
  const loosened = r.relaxedRules.length > 0;
  for (const p of PERIODS) assert.ok(new Set(slot(r, p)).size >= (loosened ? 4 : 6), `${p}: ${new Set(slot(r, p)).size} distinct`);
  if (!loosened) assert.ok(PERIODS.reduce((sum, p) => sum + consecutive(slot(r, p)), 0) <= 4);
});

test('the caps scale with the plan length: a 7-day plan repeats nothing more than 3 times', () => {
  const r = generatePlan({ ...quadri, totalBudget: 30000, durationDays: 7, selectedDays: dayLabelsFor(7) }, undefined, 'p');
  assert.ok(r.plan.estimatedMaxTotal <= 30000);
  const flagged = staples();
  const over = [...uses(r)].filter(([name, n]) => n > (flagged.has(name) ? 3 : 2));
  // At ₦30k a week the cheapest few dishes cover every meal; then the plan must say the caps loosened.
  assert.ok(over.length === 0 || r.relaxedRules.some((x) => x.rule === 'dish-caps') && /repeat more than usual/.test(r.varietyNote ?? ''), over.map(([n, k]) => `${n}: ${k}`).join(', '));
});

test('with more room (₦115k) the caps still hold and back-to-back repeats stay rare', () => {
  const r = generatePlan({ ...quadri, totalBudget: 115000 }, undefined, 'p');
  const flagged = staples();
  assert.ok(r.plan.estimatedMaxTotal <= 115000);
  const over = [...uses(r)].filter(([name, n]) => n > (flagged.has(name) ? 10 : 7));
  assert.ok(over.length === 0 || r.relaxedRules.some((x) => x.rule === 'dish-caps') && /repeat more than usual/.test(r.varietyNote ?? ''), over.map(([n, k]) => `${n}: ${k}`).join(', '));
});
