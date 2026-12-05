// Run: npm run test:health
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { HEALTH_CONDITIONS, HEALTH_RULES, hasAvoidedFood, isLimitedDish } from '../src/lib/healthConditions.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, getAlternativeMealsForSlot } from '../src/lib/plannerEngine.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const BUDGET = 100000;
const plan = (healthConditions: string[]) => generatePlan({
  userId: 'u', totalBudget: BUDGET, durationDays: 30, selectedDays: dayLabelsFor(30), householdAdults: 2, householdChildren: 0,
  locationArea: '', marketId: 'mkt_mile1_ph', marketName: 'Mile 1', dietType: 'halal', allergies: [], dislikes: [],
  pantryItems: ['Seasoning Cubes & Salt Pack'], includeLogisticsBuffer: true, preferCuisines: ['Yoruba'], healthConditions,
}, undefined, 'p');
const templates = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.id, t]));
const count = (r: ReturnType<typeof plan>, test: (t: (typeof SAMPLE_MEAL_TEMPLATES)[number]) => boolean) => r.meals.filter((m) => test(templates.get(m.recipeId!)!)).length;

test('every food a condition avoids or limits is a real catalogue food', () => {
  const names = new Set(FOOD_CATALOG.map((f) => f.name));
  for (const c of HEALTH_CONDITIONS) for (const n of [...HEALTH_RULES[c].avoid, ...HEALTH_RULES[c].limit]) assert.ok(names.has(n), `${c}: ${n}`);
});

const base = plan([]);

for (const c of HEALTH_CONDITIONS) {
  test(`${c}: avoided foods are gone, limited dishes drop, and the plan stays within budget`, () => {
    const r = plan([c]);
    // A small budget covers fewer days rather than repeating a few dishes (Quadri, 5 Dec), and says so.
    assert.ok(r.plan.durationDays === 30 || /would need at least/.test(r.budgetMessage ?? ''), r.budgetMessage ?? '');
    assert.ok(r.plan.estimatedMaxTotal <= BUDGET, `${r.plan.estimatedMaxTotal}`);
    assert.ok(SAMPLE_MEAL_TEMPLATES.some((t) => hasAvoidedFood(t, [c])), 'the catalogue has dishes with the avoided food');
    assert.equal(count(r, (t) => hasAvoidedFood(t, [c])), 0);
    // Fewer limited dishes than the same plan without the condition. At this budget the plan sits
    // at its cheapest, so where the budget still needs limited dishes the notice must name them.
    const limited = count(r, (t) => isLimitedDish(t, [c]));
    const baseLimited = count(base, (t) => isLimitedDish(t, [c]));
    assert.ok(limited === 0 || limited < baseLimited || /₦100,000/.test(r.healthNote ?? ''), `${limited} limited vs ${baseLimited}`);
    assert.ok(r.meals.every((m) => m.cookingSteps.includes(HEALTH_RULES[c].tip)));
  });
}

test('limited dishes that the budget still needs are named in a notice', () => {
  const r = plan(['diabetes']);
  if (count(r, (t) => isLimitedDish(t, ['diabetes'])) > 0) assert.match(r.healthNote ?? '', /₦100,000/);
  assert.equal(plan(['hypertension']).healthNote, null);
});

test('meal swaps never offer an avoided food', () => {
  const meal = plan([]).meals.find((m) => m.period === 'Lunch')!;
  for (const c of HEALTH_CONDITIONS) {
    const alts = getAlternativeMealsForSlot(meal, 'halal', [], [], [], 'mkt_mile1_ph', false, undefined, [c]);
    assert.ok(alts.length > 0);
    assert.ok(alts.every((a) => !hasAvoidedFood(a.template, [c])));
  }
});
