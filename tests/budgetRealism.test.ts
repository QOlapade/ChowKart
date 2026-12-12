/**
 * Budget realism (audit Phase 1, rank 7): the planner says what a plan needs before it is
 * built, plans only the meals a household cooks, and offers only rescue options that work.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_MARKETS, SAMPLE_MARKET_PRICES } from '../src/data/nigerianCatalog.js';
import { estimateBudgetFloor, generatePlan, type PlannerInput } from '../src/lib/plannerEngine.js';
import { describeMealPeriods, wantedMealPeriods } from '../src/lib/mealPeriods.js';
import { isMissingPlanChoiceColumn, withoutPlanChoices } from '../src/lib/planChoices.js';
import type { MealPeriod } from '../src/types/chowkart.js';

const openMarket = SAMPLE_MARKETS.find((m) => m.type === 'Open Market')!;
const supermarket = SAMPLE_MARKETS.find((m) => m.type === 'Supermarket')!;
const week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function input(over: Partial<PlannerInput> = {}): PlannerInput {
  return {
    userId: 'u_budget',
    totalBudget: 60000,
    durationDays: 7,
    selectedDays: week,
    householdAdults: 2,
    householdChildren: 1,
    locationArea: '',
    marketId: openMarket.id,
    marketName: openMarket.name,
    dietType: 'none',
    allergies: [],
    dislikes: [],
    pantryItems: [],
    ...over,
  };
}

function floor(over: Partial<PlannerInput> = {}): number {
  const f = estimateBudgetFloor(input(over), SAMPLE_MARKET_PRICES);
  assert.ok(f !== null && f > 0);
  return f;
}

test('meal periods: unset or empty means all three, in day order', () => {
  assert.deepEqual(wantedMealPeriods(undefined), ['Breakfast', 'Lunch', 'Dinner']);
  assert.deepEqual(wantedMealPeriods([]), ['Breakfast', 'Lunch', 'Dinner']);
  assert.deepEqual(wantedMealPeriods(['Dinner', 'Breakfast']), ['Breakfast', 'Dinner']);
  assert.equal(describeMealPeriods(['Breakfast', 'Lunch', 'Dinner']), 'breakfast, lunch and dinner');
  assert.equal(describeMealPeriods(['Lunch', 'Dinner']), 'lunch and dinner');
});

test('the budget floor grows with days and shrinks with fewer meals a day', () => {
  const three = floor();
  assert.ok(floor({ durationDays: 3 }) < three);
  assert.ok(floor({ durationDays: 14, selectedDays: [] }) > three);
  const two = floor({ mealPeriods: ['Breakfast', 'Dinner'] });
  const one = floor({ mealPeriods: ['Dinner'] });
  assert.ok(two < three, `${two} < ${three}`);
  assert.ok(one < two, `${one} < ${two}`);
});

test('a budget at the floor builds the whole plan; below it the message quotes the same floor', () => {
  const f = floor();
  const fits = generatePlan(input({ totalBudget: Math.ceil(f / 500) * 500 }), SAMPLE_MARKET_PRICES, 'plan_floor_fit', SAMPLE_MARKETS);
  assert.equal(fits.requestedPlanFits, true);
  assert.equal(fits.plan.durationDays, 7);

  const short = generatePlan(input({ totalBudget: Math.round(f * 0.5) }), SAMPLE_MARKET_PRICES, 'plan_floor_short', SAMPLE_MARKETS);
  assert.equal(short.requestedPlanFits, false);
  assert.ok(short.plan.durationDays < 7);
  const raise = short.rescueOptions.find((o) => o.actionType === 'raise_budget');
  assert.ok(raise, 'offers the budget the whole plan needs');
  assert.ok(Number(raise!.payload.totalBudget) >= short.minimumBudgetNeeded);
});

test('the engine plans only the chosen meals each day', () => {
  for (const periods of [['Lunch', 'Dinner'], ['Breakfast', 'Dinner'], ['Dinner']] as MealPeriod[][]) {
    const res = generatePlan(input({ mealPeriods: periods }), SAMPLE_MARKET_PRICES, `plan_periods_${periods.join('')}`, SAMPLE_MARKETS);
    assert.equal(res.requestedPlanFits, true, periods.join(','));
    assert.equal(res.meals.length, 7 * periods.length);
    assert.deepEqual([...new Set(res.meals.map((m) => m.period))].sort(), [...periods].sort());
    assert.deepEqual(res.plan.mealPeriods, periods);
  }
});

test('a small budget with fewer meals still plans only those meals (list-first fallback too)', () => {
  const res = generatePlan(input({ totalBudget: 4000, mealPeriods: ['Lunch', 'Dinner'] }), SAMPLE_MARKET_PRICES, 'plan_tiny', SAMPLE_MARKETS);
  assert.ok(res.meals.every((m) => m.period !== 'Breakfast'));
  if (res.budgetMessage) assert.match(res.budgetMessage, /lunch and dinner each day/);
});

test('rescue options are priced, and the fewer-meals option really fits when it says so', () => {
  const budget = Math.round(floor({ mealPeriods: ['Breakfast', 'Dinner'] }) * 1.05);
  const res = generatePlan(input({ totalBudget: budget }), SAMPLE_MARKET_PRICES, 'plan_rescue_meals', SAMPLE_MARKETS);
  assert.equal(res.requestedPlanFits, false);
  const fewer = res.rescueOptions.find((o) => o.actionType === 'reduce_meals');
  assert.ok(fewer);
  assert.match(fewer!.description, /Covers all 7 days/);
  assert.equal(res.rescueOptions[0].id, fewer!.id, 'an option that fits comes first');
  const applied = generatePlan(
    input({ totalBudget: budget, mealPeriods: fewer!.payload.mealPeriods as MealPeriod[] }),
    SAMPLE_MARKET_PRICES,
    'plan_rescue_meals',
    SAMPLE_MARKETS
  );
  assert.equal(applied.requestedPlanFits, true);
  assert.equal(applied.plan.durationDays, 7);
  for (const o of res.rescueOptions) {
    assert.ok(o.estimatedSavingsMin === o.estimatedSavingsMax, 'one figure, from two priced plans');
  }
});

test('switching to an open market is offered only from a dearer market', () => {
  const atOpen = generatePlan(input({ totalBudget: 15000 }), SAMPLE_MARKET_PRICES, 'plan_open', SAMPLE_MARKETS);
  assert.ok(!atOpen.rescueOptions.some((o) => o.actionType === 'switch_market'));
  const atSuper = generatePlan(
    input({ totalBudget: 15000, marketId: supermarket.id, marketName: supermarket.name }),
    SAMPLE_MARKET_PRICES,
    'plan_super',
    SAMPLE_MARKETS
  );
  const sw = atSuper.rescueOptions.find((o) => o.actionType === 'switch_market');
  assert.ok(sw);
  assert.ok(sw!.estimatedSavingsMax > 0);
});

test('the plan keeps its budget strategy, cooking rhythm and meals a day', () => {
  const res = generatePlan(
    input({ focusMode: 'stretch_budget', cookingStyle: 'quick', mealPeriods: ['Lunch', 'Dinner'] }),
    SAMPLE_MARKET_PRICES,
    'plan_choices',
    SAMPLE_MARKETS
  );
  assert.equal(res.plan.focusMode, 'stretch_budget');
  assert.equal(res.plan.cookingStyle, 'quick');
  assert.deepEqual(res.plan.mealPeriods, ['Lunch', 'Dinner']);
  const old = generatePlan(input(), SAMPLE_MARKET_PRICES, 'plan_defaults', SAMPLE_MARKETS);
  assert.equal(old.plan.focusMode, 'balanced');
  assert.equal(old.plan.cookingStyle, 'all');
  assert.deepEqual(old.plan.mealPeriods, ['Breakfast', 'Lunch', 'Dinner']);
});

test('saving before the migration: the plan is saved without the new columns', () => {
  assert.equal(
    isMissingPlanChoiceColumn(new Error("Could not find the 'focus_mode' column of 'plans' in the schema cache")),
    true
  );
  assert.equal(isMissingPlanChoiceColumn(new Error('column "meal_periods" of relation "plans" does not exist')), true);
  assert.equal(isMissingPlanChoiceColumn(new Error('new row violates row-level security policy')), false);
  const res = generatePlan(input(), SAMPLE_MARKET_PRICES, 'plan_strip', SAMPLE_MARKETS);
  const stripped = withoutPlanChoices(res.plan);
  assert.equal('focusMode' in stripped, false);
  assert.equal('cookingStyle' in stripped, false);
  assert.equal('mealPeriods' in stripped, false);
  assert.equal(stripped.id, res.plan.id);
  assert.equal(res.plan.focusMode, 'balanced', 'the original plan is left alone');
});
