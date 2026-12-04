// Run: npm run test:rotation
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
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
const slot = (r: ReturnType<typeof generatePlan>, p: MealPeriod) =>
  r.meals.filter((m) => m.period === p).sort((a, b) => a.dayIndex - b.dayIndex).map((m) => m.name);
const consecutive = (seq: string[]) => seq.filter((n, i) => i > 0 && n === seq[i - 1]).length;
const busiestWeek = (seq: string[]) => {
  let most = 0;
  for (let w = 0; w < seq.length; w += 7) {
    const c = new Map<string, number>();
    for (const n of seq.slice(w, w + 7)) c.set(n, (c.get(n) || 0) + 1);
    most = Math.max(most, ...c.values());
  }
  return most;
};
const week = (r: ReturnType<typeof generatePlan>, w: number) =>
  r.meals.filter((m) => m.dayIndex >= 7 * w && m.dayIndex < 7 * w + 7).map((m) => `${m.dayIndex - 7 * w}${m.period}${m.name}`).join('|');

test("Quadri's ₦100k Yoruba plan: weeks are not copies of each other", () => {
  const r = generatePlan(quadri, undefined, 'p');
  for (let w = 1; w < 4; w++) assert.notEqual(week(r, w), week(r, w - 1), `week ${w + 1} repeats week ${w}`);
});

test("Quadri's ₦100k Yoruba plan: lunch and dinner rotate their three cheap dishes, breakfast is not one dish all month", () => {
  const r = generatePlan(quadri, undefined, 'p');
  assert.equal(r.plan.durationDays, 30);
  assert.ok(r.plan.estimatedMaxTotal <= quadri.totalBudget, String(r.plan.estimatedMaxTotal));
  for (const p of ['Lunch', 'Dinner'] as const) {
    const seq = slot(r, p);
    assert.ok(new Set(seq).size >= 3, `${p}: ${new Set(seq).size} distinct`);
    assert.ok(busiestWeek(seq) <= 3, `${p}: ${busiestWeek(seq)} in one week`);
    assert.ok(consecutive(seq) <= 3, `${p}: ${consecutive(seq)} back-to-back repeats`);
  }
  const breakfast = slot(r, 'Breakfast');
  assert.ok(new Set(breakfast).size >= 4, `Breakfast: ${new Set(breakfast).size} distinct`);
  assert.ok(Math.max(...[...new Set(breakfast)].map((n) => breakfast.filter((b) => b === n).length)) <= 15);
  assert.ok(PERIODS.reduce((sum, p) => sum + consecutive(slot(r, p)), 0) <= 8);
});

test('with a little more room (₦115k), no dish repeats on consecutive days or more than twice a week, 5+ per meal time', () => {
  const r = generatePlan({ ...quadri, totalBudget: 115000 }, undefined, 'p');
  assert.ok(r.plan.estimatedMaxTotal <= 115000);
  for (const p of PERIODS) {
    const seq = slot(r, p);
    assert.equal(consecutive(seq), 0, `${p}: ${seq.join(', ')}`);
    assert.ok(busiestWeek(seq) <= 2, `${p}: ${busiestWeek(seq)}`);
    assert.ok(new Set(seq).size >= 5, `${p}: ${new Set(seq).size}`);
  }
});
