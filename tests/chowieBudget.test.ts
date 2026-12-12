// Run: npx tsx --test tests/chowieBudget.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chowieBudgetCheck, fittedDaysFor } from '../src/lib/chowieBudget.ts';
import { estimateBudgetFloor } from '../src/lib/plannerEngine.ts';
import { applyButtonLabel, matchGroceryLine, matchMealSlot } from '../src/lib/chowieChatHelpers.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const base = {
  durationDays: 7,
  householdAdults: 2,
  householdChildren: 1,
  marketId: '',
  dietType: 'none' as const,
  allergies: [],
  dislikes: [],
  pantryItems: [],
};

test('Chowie quotes the planner floor for the same days, meals and household', () => {
  const floor = estimateBudgetFloor(base);
  assert.ok(floor && floor > 0);
  const rich = chowieBudgetCheck({ ...base, totalBudget: floor! + 1000 });
  assert.equal(rich?.floor, floor);
  assert.equal(rich?.coversAllDays, true);
  assert.equal(rich?.fittedDays, 7);
  assert.equal(rich?.shortBy, 0);
  const poor = chowieBudgetCheck({ ...base, totalBudget: Math.round(floor! / 2) });
  assert.equal(poor?.coversAllDays, false);
  assert.equal(poor?.fittedDays, fittedDaysFor(Math.round(floor! / 2), floor!, 7));
  assert.ok(poor!.fittedDays < 7);
  assert.equal(poor?.shortBy, Math.round(floor! - Math.round(floor! / 2)));
});

test('fewer meals a day need less, and the check names them', () => {
  const three = chowieBudgetCheck({ ...base, totalBudget: 50000 });
  const one = chowieBudgetCheck({ ...base, totalBudget: 50000, mealPeriods: ['Dinner'] });
  assert.ok(one && three && one.floor < three.floor);
  assert.equal(one?.mealsEachDay, 'dinner');
});

test('no budget, or no dish that fits, gives no figures rather than made-up ones', () => {
  assert.equal(chowieBudgetCheck({ ...base, totalBudget: 0 }), null);
  assert.equal(chowieBudgetCheck({ ...base, totalBudget: 5000 }, undefined, () => null), null);
  assert.equal(
    chowieBudgetCheck({ ...base, totalBudget: 5000 }, undefined, () => {
      throw new Error('boom');
    }),
    null
  );
});

test('fitted days match the planner: days x budget / floor, rounded down, below the full period', () => {
  assert.equal(fittedDaysFor(10000, 20000, 7), 3);
  assert.equal(fittedDaysFor(20000, 20000, 7), 7);
  assert.equal(fittedDaysFor(19999, 20000, 7), 6);
  assert.equal(fittedDaysFor(0, 20000, 7), 0);
});

test('a card edits the line it names, never a look-alike', () => {
  const items = [{ name: 'Rice' }, { name: 'Rice flour' }, { name: 'Palm oil' }];
  assert.equal(matchGroceryLine(items, 'rice')?.name, 'Rice');
  assert.equal(matchGroceryLine(items, 'palm')?.name, 'Palm oil');
  assert.equal(matchGroceryLine([{ name: 'Rice flour' }, { name: 'Rice (local)' }], 'rice'), undefined);
  assert.equal(matchGroceryLine(items, ''), undefined);
});

test('a meal swap only touches the day and meal the card names', () => {
  const meals = [
    { dayLabel: 'Mon', period: 'Dinner', id: 'a' },
    { dayLabel: 'Tue', period: 'Dinner', id: 'b' },
  ];
  assert.equal(matchMealSlot(meals, 'tue', 'Dinner')?.id, 'b');
  assert.equal(matchMealSlot(meals, 'Wed', 'Dinner'), undefined);
});

test('the button says what it does', () => {
  assert.equal(applyButtonLabel([{ type: 'propose_add_grocery_item' }]), 'Add to list');
  assert.equal(applyButtonLabel([{ type: 'propose_swap_meal' }, { type: 'propose_swap_meal' }]), 'Swap into plan');
  assert.equal(applyButtonLabel([{ type: 'propose_swap_meal' }, { type: 'propose_add_grocery_item' }]), 'Confirm & Apply');
});

test('server context carries budgetCheck and the prompt says to quote it', () => {
  const ctx = fs.readFileSync(path.join(root, 'server/chowieContext.ts'), 'utf8');
  assert.match(ctx, /budgetCheck,/);
  assert.match(ctx, /chowieBudgetCheck\(/);
  const prompt = fs.readFileSync(path.join(root, 'server/chowie.ts'), 'utf8');
  assert.match(prompt, /use budgetCheck exactly/);
});

test('meal changes in a row build on each other (latest meals and list, not the render copy)', () => {
  const src = fs.readFileSync(path.join(root, 'src/context/PlanContext.tsx'), 'utf8');
  const sync = src.slice(src.indexOf('const syncMealsAndGroceries'), src.indexOf('const replacePlannedMeal'));
  assert.match(sync, /const previousMeals = mealsRef\.current/);
  assert.match(sync, /const previousItems = itemsRef\.current/);
  assert.doesNotMatch(sync, /\bgroceryItems,\n/);
  const replace = src.slice(src.indexOf('const replacePlannedMeal'), src.indexOf('const updateMealServings'));
  assert.match(replace, /mealsRef\.current\.map/);
});
