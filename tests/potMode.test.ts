// Plan rank 16: pot mode. One pot covers two meals; the leftover buys nothing and takes nothing from stock.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { DEFAULT_MARKET_ID, SAMPLE_MARKET_PRICES } from '../src/data/nigerianCatalog.ts';
import { applyCatalog, recipeForMeal } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import {
  isLeftover,
  isPot,
  leftoverSourceId,
  makeLeftover,
  potCovers,
  potFriendly,
  potStep,
  potTag,
  servingsNow,
  tidyPots,
  withPotLinks,
} from '../src/lib/potMode.ts';
import type { PlannedMeal } from '../src/types/chowkart';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const base: PlannerInput = {
  userId: 'u',
  totalBudget: 120_000,
  durationDays: 7,
  selectedDays: dayLabelsFor(7),
  householdAdults: 2,
  householdChildren: 1,
  locationArea: 'Ikeja',
  marketId: DEFAULT_MARKET_ID,
  marketName: 'Mile 12 International Market',
  dietType: 'none',
  allergies: [],
  dislikes: [],
  pantryItems: [],
  includeLogisticsBuffer: false,
  cookingStyle: 'batch',
};

const byId = (meals: PlannedMeal[]) => new Map(meals.map((m) => [m.id, m]));

test('pot mode: each pot covers the same meal the next day, cooked for both', () => {
  const r = generatePlan(base, undefined, 'plan_pot');
  assert.equal(r.requestedPlanFits, true);
  const meals = byId(r.meals);
  const leftovers = r.meals.filter(isLeftover);
  assert.ok(leftovers.length >= 3, `only ${leftovers.length} leftovers`);
  for (const l of leftovers) {
    const pot = meals.get(leftoverSourceId(l)!)!;
    assert.ok(pot, 'the pot is in the plan');
    assert.equal(l.period, pot.period);
    assert.notEqual(l.period, 'Breakfast');
    assert.equal(l.dayIndex, pot.dayIndex + 1);
    assert.equal(isLeftover(pot), false, 'a leftover is never itself a pot');
    assert.ok(potCovers(pot).some((c) => c.mealId === l.id));
    assert.equal(pot.servings, servingsNow(pot) + l.servings, 'the pot is cooked for both meals');
    assert.ok(l.name.endsWith(pot.name));
    assert.equal(l.recipeId, null);
    assert.equal(l.neededIngredients.length, 0);
    assert.equal(l.estimatedCostMax, 0);
    assert.equal(recipeForMeal(l), undefined, 'nothing is bought or cooked twice');
  }
  // Every day keeps its full set of meals.
  assert.equal(r.meals.length, 7 * 3);
  // Nothing on the list is there only for a leftover.
  for (const item of r.groceryItems) {
    if (item.linkedMealIds?.length) assert.ok(item.linkedMealIds.some((id) => !isLeftover(meals.get(id)!)));
  }
});

test('pot mode: lunch and dinner still differ, swallows stay at lunch, and the last day cooks no pot', () => {
  const r = generatePlan(base, undefined, 'plan_pot');
  for (let day = 0; day < 7; day += 1) {
    const lunch = r.meals.find((m) => m.dayIndex === day && m.period === 'Lunch')!;
    const dinner = r.meals.find((m) => m.dayIndex === day && m.period === 'Dinner')!;
    assert.notEqual(lunch.recipeId ?? lunch.name, dinner.recipeId ?? dinner.name);
  }
  assert.equal(r.meals.filter((m) => m.dayIndex === 6).some(isPot), false);
  // Lunch pots are where swallows go, so a soup and swallow week is still possible.
  assert.ok(r.meals.some((m) => m.period === 'Lunch' && isPot(m)));
});

test('pot mode with dinner only: cook one night, eat the leftover the next', () => {
  const r = generatePlan({ ...base, mealPeriods: ['Dinner'] }, undefined, 'plan_pot_dinner');
  const leftovers = r.meals.filter(isLeftover);
  assert.ok(leftovers.length >= 2);
  for (const l of leftovers) {
    const pot = r.meals.find((m) => m.id === leftoverSourceId(l))!;
    assert.equal(pot.period, 'Dinner');
    assert.equal(l.dayIndex, pot.dayIndex + 1);
    assert.equal(isLeftover(pot), false);
  }
});

test('without pot mode there are no leftovers', () => {
  const r = generatePlan({ ...base, cookingStyle: 'all' }, undefined, 'plan_pot');
  assert.equal(r.meals.filter(isLeftover).length, 0);
  assert.equal(r.meals.filter(isPot).length, 0);
});

test('pot-friendly dishes: soups, stews and porridges yes, fried snacks no', () => {
  assert.equal(potFriendly({ name: 'Egusi Soup & Eba' }, 'swallow'), true);
  assert.equal(potFriendly({ name: 'Asaro (Yam Porridge)' }, 'yam'), true);
  assert.equal(potFriendly({ name: 'Akara & Agege Bread' }, 'bread'), false);
  assert.equal(potFriendly({ name: 'Indomie & Egg' }, 'noodles'), false);
});

// tidyPots: what happens after an edit.
const meal = (id: string, over: Partial<PlannedMeal> = {}): PlannedMeal => ({
  id,
  planId: 'p',
  userId: 'u',
  dayIndex: 0,
  dayLabel: 'Mon',
  period: 'Dinner',
  name: 'Egusi Soup & Eba',
  recipeId: 'r1',
  servings: 6,
  ingredients: [],
  pantryIngredients: [],
  neededIngredients: [],
  estimatedCostMin: 600,
  estimatedCostMax: 600,
  cookingSteps: [],
  tags: [],
  ...over,
});
const reprice = (m: PlannedMeal, servings: number) => ({ ...m, estimatedCostMin: servings * 100, estimatedCostMax: servings * 100 });
const pot = meal('pot', { tags: [potTag('left', 3)] });
const left = makeLeftover(pot, { id: 'left', dayIndex: 1, dayLabel: 'Tue', period: 'Lunch' }, 3);

test('tidyPots: a steady plan is left as it is', () => {
  const out = tidyPots([pot, left], reprice);
  assert.deepEqual(out, [pot, left]);
  assert.equal(potStep(pot, [pot, left]), 'Cook for 6: eat 3 now and keep 3 for Tue lunch. Cool it quickly and keep it covered.');
});

test('tidyPots: swapping the leftover for a fresh dish gives its servings back', () => {
  const fresh = meal('left', { dayIndex: 1, dayLabel: 'Tue', period: 'Lunch', name: 'Jollof Rice', recipeId: 'r2', servings: 3 });
  const out = tidyPots([pot, fresh], reprice);
  const newPot = out.find((m) => m.id === 'pot')!;
  assert.equal(newPot.servings, 3);
  assert.equal(newPot.estimatedCostMax, 300);
  assert.equal(isPot(newPot), false);
});

test('tidyPots: removing the pot frees its leftover slot', () => {
  const out = tidyPots([left], reprice);
  assert.equal(out.length, 0);
});

test('tidyPots: a swapped pot keeps its leftover, which takes the new name', () => {
  const swapped = withPotLinks(pot, { ...pot, name: 'Ogbono Soup & Eba', recipeId: 'r3', tags: [] });
  const out = tidyPots([swapped, left], reprice);
  assert.equal(out.find((m) => m.id === 'left')!.name, 'Leftover: Ogbono Soup & Eba');
  assert.equal(out.find((m) => m.id === 'pot')!.servings, 6);
});

test('tidyPots: more servings of the leftover make the pot bigger', () => {
  const out = tidyPots([pot, { ...left, servings: 4 }], reprice);
  const newPot = out.find((m) => m.id === 'pot')!;
  assert.equal(newPot.servings, 7);
  assert.deepEqual(potCovers(newPot), [{ mealId: 'left', servings: 4 }]);
});
