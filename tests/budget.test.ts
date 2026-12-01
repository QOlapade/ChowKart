// Run: npm run test:budget
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planBalance } from '../src/lib/nutrition.ts';
import { LOGISTICS_ITEM_NAME } from '../src/lib/listFirst.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';

const MKT = 'mkt_mile12_lagos';
const DAYS7 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

function base(partial: Partial<PlannerInput> & Pick<PlannerInput, 'totalBudget' | 'durationDays' | 'selectedDays' | 'householdAdults' | 'householdChildren'>): PlannerInput {
  return {
    userId: 'u',
    locationArea: 'x',
    marketId: MKT,
    marketName: 'Mile 12',
    dietType: 'none',
    allergies: [],
    dislikes: [],
    pantryItems: [],
    ...partial,
  };
}

function kitchenNames(r: ReturnType<typeof generatePlan>, pantry: string[] = [], stock: Record<string, number> = {}): Set<string> {
  const names = new Set<string>([
    ...r.groceryItems.filter((g) => g.name !== LOGISTICS_ITEM_NAME).map((g) => g.name),
    ...pantry,
    ...Object.keys(stock).filter((k) => (stock[k] || 0) > 0),
  ]);
  return names;
}

test('FR-21: N20,000 / 5 days / 1 adult with logistics stays at or under budget at the top of the range', () => {
  const input = base({
    totalBudget: 20000, durationDays: 5, selectedDays: DAYS5,
    householdAdults: 1, householdChildren: 0, includeLogisticsBuffer: true,
  });
  const r = generatePlan(input, undefined, 'c1');
  assert.ok(r.plan.estimatedMaxTotal <= 20000, `max ₦${r.plan.estimatedMaxTotal} exceeds ₦20,000`);
  assert.equal(r.isOverBudget, false);
  assert.ok(r.plan.estimatedMinTotal <= r.plan.estimatedMaxTotal);
  assert.equal(r.plan.householdAdults, 1);
  assert.equal(r.plan.householdChildren, 0);
  if (!r.requestedPlanFits) {
    assert.ok(r.budgetMessage, 'message required when the request does not fully fit');
    assert.match(r.budgetMessage!, /sample prices/i);
    assert.ok(r.minimumBudgetNeeded > 20000, `minimum budget ₦${r.minimumBudgetNeeded} should exceed the entered budget when the request does not fit`);
    assert.ok(r.budgetMessage!.includes(String(r.minimumBudgetNeeded.toLocaleString('en-NG'))) || r.budgetMessage!.includes(String(r.minimumBudgetNeeded)));
  }
});

test('FR-21: N2,000 / 7 days / 1 adult returns a closest in-budget option and states the sample-price minimum', () => {
  const input = base({
    totalBudget: 2000, durationDays: 7, selectedDays: DAYS7,
    householdAdults: 1, householdChildren: 0,
  });
  const r = generatePlan(input, undefined, 'c2');
  assert.ok(r.plan.estimatedMaxTotal <= 2000, `max ₦${r.plan.estimatedMaxTotal} exceeds ₦2,000`);
  assert.equal(r.isOverBudget, false);
  assert.equal(r.requestedPlanFits, false);
  assert.ok(r.budgetMessage, 'message required');
  assert.match(r.budgetMessage!, /sample prices/i);
  assert.ok(r.minimumBudgetNeeded > 2000, `minimum budget ₦${r.minimumBudgetNeeded}`);
  const formatted = `₦${r.minimumBudgetNeeded.toLocaleString('en-NG')}`;
  assert.ok(r.budgetMessage!.includes(formatted), `message should state ${formatted}: ${r.budgetMessage}`);
});

test('FR-21: guest defaults (7d, 1 adult, N18,000, seasoning pantry, logistics on) stay in budget at the top of the range', () => {
  const input = base({
    totalBudget: 18000, durationDays: 7, selectedDays: DAYS7,
    householdAdults: 1, householdChildren: 0,
    pantryItems: ['Seasoning Cubes & Salt Pack'],
    includeLogisticsBuffer: true,
  });
  const r = generatePlan(input, undefined, 'c3');
  assert.ok(r.plan.estimatedMaxTotal <= 18000, `max ₦${r.plan.estimatedMaxTotal} exceeds ₦18,000`);
  assert.equal(r.isOverBudget, false);
  if (!r.requestedPlanFits) {
    assert.ok(r.budgetMessage);
    assert.match(r.budgetMessage!, /sample prices/i);
    assert.ok(r.minimumBudgetNeeded > 18000);
    const formatted = `₦${r.minimumBudgetNeeded.toLocaleString('en-NG')}`;
    assert.ok(r.budgetMessage!.includes(formatted), `message should state ${formatted}: ${r.budgetMessage}`);
  }
});

test('FR-21: allergy case at N20,000 stays in budget, excludes allergens, and explains a shortfall', () => {
  const input = base({
    totalBudget: 20000, durationDays: 7, selectedDays: DAYS7,
    householdAdults: 2, householdChildren: 1,
    allergies: ['eggs', 'fish'],
  });
  const r = generatePlan(input, undefined, 'c4');
  assert.ok(r.plan.estimatedMaxTotal <= 20000, `max ₦${r.plan.estimatedMaxTotal} exceeds ₦20,000`);
  assert.equal(r.isOverBudget, false);
  assert.ok(r.meals.every((m) => !m.ingredients.some((i) => /egg|fish|crayfish/i.test(i))), 'no allergens');
  assert.equal(r.plan.householdAdults, 2);
  assert.equal(r.plan.householdChildren, 1);
  if (!r.requestedPlanFits) {
    assert.ok(r.budgetMessage);
    assert.match(r.budgetMessage!, /sample prices/i);
    assert.ok(r.minimumBudgetNeeded > 20000);
    const formatted = `₦${r.minimumBudgetNeeded.toLocaleString('en-NG')}`;
    assert.ok(r.budgetMessage!.includes(formatted), `message should state ${formatted}: ${r.budgetMessage}`);
  }
  const days = planBalance(r.meals);
  const missing = [...new Set(days.flatMap((d) => d.missing))];
  if (missing.length > 0) {
    assert.ok(r.budgetMessage, 'missing food groups must be stated');
    const labels = { energy: 'energy', protein: 'protein', vegFruit: 'vegetable' };
    assert.ok(missing.some((g) => r.budgetMessage!.toLowerCase().includes(labels[g])), `message should name missing groups ${missing}: ${r.budgetMessage}`);
  }
});

test('FR-21: N60,000 / 7 days / 2 adults + 1 child stays in budget, balanced, and honours the requested days and household', () => {
  const input = base({
    totalBudget: 60000, durationDays: 7, selectedDays: DAYS7,
    householdAdults: 2, householdChildren: 1,
  });
  const r = generatePlan(input, undefined, 'c5');
  assert.ok(r.plan.estimatedMaxTotal <= 60000, `max ₦${r.plan.estimatedMaxTotal} exceeds ₦60,000`);
  assert.equal(r.isOverBudget, false);
  assert.equal(r.plan.durationDays, 7);
  assert.deepEqual(r.plan.selectedDays, DAYS7);
  assert.equal(r.plan.householdAdults, 2);
  assert.equal(r.plan.householdChildren, 1);
  assert.equal(r.meals.length, 21);
  const days = planBalance(r.meals);
  assert.equal(days.length, 7);
  assert.ok(days.every((d) => d.balanced), days.filter((d) => !d.balanced).map((d) => `${d.dayLabel}:${d.missing}`).join(' '));
  assert.equal(r.requestedPlanFits, true);
  assert.equal(r.budgetMessage, null);
});

test('list total upper bound never exceeds the entered budget', () => {
  const cases: PlannerInput[] = [
    base({ totalBudget: 20000, durationDays: 5, selectedDays: DAYS5, householdAdults: 1, householdChildren: 0, includeLogisticsBuffer: true }),
    base({ totalBudget: 2000, durationDays: 7, selectedDays: DAYS7, householdAdults: 1, householdChildren: 0 }),
    base({ totalBudget: 18000, durationDays: 7, selectedDays: DAYS7, householdAdults: 1, householdChildren: 0, pantryItems: ['Seasoning Cubes & Salt Pack'], includeLogisticsBuffer: true }),
    base({ totalBudget: 20000, durationDays: 7, selectedDays: DAYS7, householdAdults: 2, householdChildren: 1, allergies: ['eggs', 'fish'] }),
    base({ totalBudget: 60000, durationDays: 7, selectedDays: DAYS7, householdAdults: 2, householdChildren: 1 }),
    base({ totalBudget: 500, durationDays: 3, selectedDays: ['Mon', 'Tue', 'Wed'], householdAdults: 1, householdChildren: 0 }),
  ];
  for (const input of cases) {
    const r = generatePlan(input, undefined, 'cap');
    const lineSumMax = r.groceryItems.reduce((s, g) => s + g.lineTotalMax, 0);
    assert.equal(r.plan.estimatedMaxTotal, lineSumMax);
    assert.ok(r.plan.estimatedMaxTotal <= input.totalBudget, `₦${r.plan.estimatedMaxTotal} > ₦${input.totalBudget}`);
    for (const item of r.groceryItems) {
      assert.ok(item.lineTotalMax <= input.totalBudget, `${item.name} line max ₦${item.lineTotalMax}`);
      assert.ok(item.unitPriceMax >= item.unitPriceMin);
    }
  }
});

test('meals only use items on the grocery list plus pantry or kitchen stock', () => {
  const pantry = ['Seasoning Cubes & Salt Pack'];
  const stock = { 'Rice (Local / Long Grain)': 2 };
  const input = base({
    totalBudget: 40000, durationDays: 5, selectedDays: DAYS5,
    householdAdults: 2, householdChildren: 1,
    pantryItems: pantry, stockOnHand: stock,
  });
  const r = generatePlan(input, undefined, 'list');
  const available = kitchenNames(r, pantry, stock);
  for (const meal of r.meals) {
    for (const name of meal.neededIngredients) {
      assert.ok(available.has(name), `${meal.name} needs ${name}, which is not on the list, pantry or stock`);
    }
  }
});

test('meals can be cooked from the list plus pantry (no extra ingredients)', () => {
  const input = base({
    totalBudget: 60000, durationDays: 7, selectedDays: DAYS7,
    householdAdults: 2, householdChildren: 1,
  });
  const r = generatePlan(input, undefined, 'cook');
  const available = kitchenNames(r, input.pantryItems);
  assert.ok(r.meals.length > 0, 'expected meals from the list');
  for (const meal of r.meals) {
    for (const name of meal.neededIngredients) {
      assert.ok(available.has(name), `${meal.name} needs ${name} not on the list`);
    }
  }
});

test('an infeasible budget names the minimum budget and sample prices', () => {
  const input = base({
    totalBudget: 2000, durationDays: 7, selectedDays: DAYS7,
    householdAdults: 1, householdChildren: 0,
  });
  const r = generatePlan(input, undefined, 'infeas');
  assert.ok(r.plan.estimatedMaxTotal <= 2000);
  assert.equal(r.requestedPlanFits, false);
  assert.ok(r.budgetMessage);
  assert.match(r.budgetMessage!, /sample prices/i);
  assert.ok(r.minimumBudgetNeeded > input.totalBudget);
  assert.ok(r.budgetMessage!.includes(`₦${r.minimumBudgetNeeded.toLocaleString('en-NG')}`));
});
