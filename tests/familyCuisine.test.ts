// Run: npx tsx --test tests/familyCuisine.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { DEFAULT_MARKET_ID, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { isFamilyHousehold } from '../src/lib/foodEngine.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, isSwallowMeal, type PlannerInput } from '../src/lib/plannerEngine.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const input = (over: Partial<PlannerInput>): PlannerInput => ({
  userId: 'u', totalBudget: 60000, durationDays: 7, selectedDays: dayLabelsFor(7),
  householdAdults: 2, householdChildren: 0, locationArea: 'x', marketId: DEFAULT_MARKET_ID, marketName: 'Mile 12 International Market',
  dietType: 'none', allergies: [], dislikes: [], pantryItems: [], includeLogisticsBuffer: false, ...over,
});

/** Average swallow lunches and home-cuisine mains a week over a few seeds. */
function weekly(over: Partial<PlannerInput>) {
  const homes = new Set(over.preferCuisines ?? []);
  let swallows = 0, home = 0;
  const seeds = ['a', 'b', 'c', 'd'];
  for (const s of seeds) {
    for (const m of generatePlan(input(over), undefined, `plan_${s}`).meals) {
      const t = SAMPLE_MEAL_TEMPLATES.find((x) => x.id === m.recipeId);
      if (!t || m.period === 'Breakfast') continue;
      if (m.period === 'Lunch' && isSwallowMeal(t)) swallows++;
      if (t.cuisine && homes.has(t.cuisine)) home++;
    }
  }
  return { swallows: swallows / seeds.length, home: home / seeds.length };
}

test('a household with children, or three or more adults, is a family', () => {
  assert.equal(isFamilyHousehold({ householdAdults: 2, householdChildren: 1 }), true);
  assert.equal(isFamilyHousehold({ householdAdults: 3, householdChildren: 0 }), true);
  assert.equal(isFamilyHousehold({ householdAdults: 2, householdChildren: 0 }), false);
  assert.equal(isFamilyHousehold({ householdAdults: 1, householdChildren: 0 }), false);
});

test('an Igbo family gets soup and swallow lunches and Igbo dishes every week (it got none of the first before)', () => {
  const w = weekly({ householdAdults: 2, householdChildren: 3, totalBudget: 80000, preferCuisines: ['Igbo'] });
  assert.ok(w.swallows >= 1, `swallow lunches/week ${w.swallows}`);
  assert.ok(w.home >= 3.5, `Igbo mains/week ${w.home}`);
});

test('a Rivers family with room in the budget gets Niger Delta dishes and swallows', () => {
  const w = weekly({ householdAdults: 2, householdChildren: 2, totalBudget: 100000, preferCuisines: ['Niger Delta'] });
  assert.ok(w.swallows >= 2, `swallow lunches/week ${w.swallows}`);
  assert.ok(w.home >= 3, `Niger Delta mains/week ${w.home}`);
});

test('every family plan still fits its budget', () => {
  for (const over of [
    { householdAdults: 2, householdChildren: 2, totalBudget: 60000, preferCuisines: ['Niger Delta'] },
    { householdAdults: 2, householdChildren: 3, totalBudget: 80000, preferCuisines: ['Igbo'] },
    { householdAdults: 2, householdChildren: 2, totalBudget: 60000 },
  ] as Partial<PlannerInput>[]) {
    for (const s of ['a', 'b']) {
      const r = generatePlan(input(over), undefined, `plan_${s}`);
      assert.equal(r.isOverBudget, false, JSON.stringify(over));
    }
  }
});

test('a couple with no home cuisine gets no extra swallow push', () => {
  const w = weekly({ householdAdults: 2, householdChildren: 0, totalBudget: 40000 });
  assert.ok(w.swallows <= 3, `swallow lunches/week ${w.swallows}`);
});
