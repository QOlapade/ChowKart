// Run: npm run test:dishes
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { STARTER_SIZE, starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, lookupItemPrice, type PlannerInput } from '../src/lib/plannerEngine.ts';
import type { MealPeriod } from '../src/types/chowkart';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const PERIODS: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
const LIVE_BEFORE: Record<MealPeriod, number> = { Breakfast: 20, Lunch: 38, Dinner: 25 };

test('every meal time has at least 8 more dishes than the live catalogue had', () => {
  for (const p of PERIODS) {
    const n = SAMPLE_MEAL_TEMPLATES.filter((t) => t.periods.includes(p)).length;
    assert.ok(n >= LIVE_BEFORE[p] + 8, `${p}: ${n}`);
  }
});

test('dish names are unique', () => {
  const names = SAMPLE_MEAL_TEMPLATES.map((t) => t.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('every dish uses catalogue foods in their own unit, with believable portions and cost', () => {
  for (const t of SAMPLE_MEAL_TEMPLATES) {
    let max = 0;
    for (const i of t.ingredients) {
      const food = FOOD_CATALOG.find((f) => f.name === i.itemName);
      assert.ok(food, `${t.name}: unknown food ${i.itemName}`);
      assert.equal(i.unit, food!.defaultUnit, `${t.name}: ${i.itemName}`);
      const grams = i.baseQty * (STARTER_SIZE[i.itemName] ?? 0);
      if (/Oil/.test(i.itemName)) assert.ok(grams <= 40, `${t.name}: ${i.itemName} ${grams} ml`);
      if (i.itemName.startsWith('Eggs')) assert.ok(i.baseQty <= 2, `${t.name}: ${i.baseQty} eggs`);
      if (i.itemName.startsWith('Seasoning')) assert.ok(i.baseQty <= 0.1, `${t.name}: seasoning`);
      max += i.baseQty * lookupItemPrice(i.itemName, 'mkt_mile1_ph', i.unit).unitPriceMax;
    }
    assert.ok(max >= 250 && max <= 2500, `${t.name}: ₦${Math.round(max)} per person`);
  }
});

test('swallows stay at lunch, so a day never has two heavy meals', () => {
  for (const t of SAMPLE_MEAL_TEMPLATES) {
    if (/\b(eba|poundo|amala|fufu|starch|tuwo)\b/i.test(t.name)) assert.deepEqual(t.periods, ['Lunch'], t.name);
  }
});

test('every dish is in the database seed exactly once', () => {
  const sql = fs.readdirSync('supabase/migrations').filter((f) => /starter_catalog|more_dishes|home_cuisine_dishes|cheap_everyday_dishes|protein_main_dishes/.test(f))
    .map((f) => fs.readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');
  for (const r of recipes) assert.equal(sql.split(`"id":"${r.id}"`).length - 1, 1, r.name);
  for (const f of foods) assert.equal(sql.split(`"id":"${f.id}"`).length - 1, 1, f.name);
  assert.equal(sql.split("on conflict (id) do nothing").length - 1, 8);
});

const base: PlannerInput = {
  userId: 'u', totalBudget: 150000, durationDays: 30, selectedDays: dayLabelsFor(30), householdAdults: 2,
  householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph', marketName: 'Mile 1 / Creek Road Market',
  dietType: 'none', allergies: [], dislikes: [], pantryItems: [], includeLogisticsBuffer: true,
};

function busiestWeek(r: ReturnType<typeof generatePlan>, period: MealPeriod): number {
  const ms = r.meals.filter((m) => m.period === period);
  let worst = 0;
  for (let start = 0; start < r.plan.durationDays; start++) {
    const seen = new Map<string, number>();
    for (const m of ms) if (m.dayIndex >= start && m.dayIndex < start + 7) seen.set(m.name, (seen.get(m.name) || 0) + 1);
    worst = Math.max(worst, ...seen.values(), 0);
  }
  return worst;
}

test('with room in the budget, breakfast rotates: no dish more than twice in a week (three for a large family)', () => {
  const cases: Array<[Partial<PlannerInput>, number]> = [
    [{ totalBudget: 50000, durationDays: 7, selectedDays: dayLabelsFor(7) }, 2],
    [{ totalBudget: 150000 }, 2],
    [{ totalBudget: 250000, householdChildren: 2 }, 3],
  ];
  for (const [c, most] of cases) {
    const r = generatePlan({ ...base, ...c }, undefined, 'p');
    const names = new Set(r.meals.filter((m) => m.period === 'Breakfast').map((m) => m.name));
    assert.ok(names.size >= Math.min(5, r.plan.durationDays), `₦${c.totalBudget ?? base.totalBudget}: ${names.size} breakfasts`);
    assert.ok(busiestWeek(r, 'Breakfast') <= most, `₦${c.totalBudget ?? base.totalBudget}: ${busiestWeek(r, 'Breakfast')}x in a week`);
    assert.ok(r.plan.estimatedMaxTotal <= (c.totalBudget ?? base.totalBudget));
  }
});

test('lunch and dinner rotate too when the budget allows', () => {
  const r = generatePlan({ ...base, totalBudget: 250000, householdChildren: 2 }, undefined, 'p');
  for (const p of ['Lunch', 'Dinner'] as const) {
    assert.ok(new Set(r.meals.filter((m) => m.period === p).map((m) => m.name)).size >= 5, p);
    assert.ok(busiestWeek(r, p) <= 3, p);
  }
});

test('new dishes show up in plans', () => {
  const added = new Set(recipes.slice(36).map((x) => x.name));
  const r = generatePlan(base, undefined, 'p');
  assert.ok(r.meals.some((m) => added.has(m.name)));
});

test('a budget at the floor still stays within the budget and plans most days', () => {
  const r = generatePlan({
    ...base, totalBudget: 100000, householdAdults: 2, dietType: 'halal', pantryItems: ['Seasoning Cubes & Salt Pack', 'Rice (Local / Long Grain)'],
  }, undefined, 'p');
  assert.ok(r.plan.estimatedMaxTotal <= 100000);
  assert.ok(r.meals.length >= 75);
});
