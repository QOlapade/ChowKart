// Kitchen stock: quick steppers, the plan's budget for "cook from stock", and cooked pots.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cookedPots, makeLeftover, potTag } from '../src/lib/potMode.ts';
import type { PlannedMeal } from '../src/types/chowkart';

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

const pot = meal('pot', { tags: [potTag('left', 3)] });
const left = makeLeftover(pot, { id: 'left', dayIndex: 1, dayLabel: 'Tue', period: 'Lunch' }, 3);

test('cookedPots: nothing until the pot is cooked', () => {
  assert.deepEqual(cookedPots([pot, left]), []);
});

test('cookedPots: a cooked pot lists the meals it still feeds', () => {
  const cooked = { ...pot, cookedAt: '2026-12-12T18:00:00Z' };
  const out = cookedPots([cooked, left]);
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'Egusi Soup & Eba');
  assert.equal(out[0].cookedOn, 'Mon dinner');
  assert.equal(out[0].servingsLeft, 3);
  assert.deepEqual(out[0].waiting.map((w) => `${w.dayLabel} ${w.period}`), ['Tue Lunch']);
});

test('cookedPots: the pot clears once the leftover is eaten', () => {
  const cooked = { ...pot, cookedAt: '2026-12-12T18:00:00Z' };
  const eaten = { ...left, cookedAt: '2026-12-13T13:00:00Z' };
  assert.deepEqual(cookedPots([cooked, eaten]), []);
});

const page = readFileSync(new URL('../src/pages/KitchenStockPage.tsx', import.meta.url), 'utf8');
const ctx = readFileSync(new URL('../src/context/StockContext.tsx', import.meta.url), 'utf8');

test('stock page: cook-from-stock uses the plan budget before the profile default', () => {
  assert.match(page, /activePlan\?\.totalBudget \|\| profile\?\.defaultBudgetNgn/);
  assert.match(page, /`your \$\{formatNaira\(stockBudget\)\} budget`/);
});

test('stock page: steppers are 44px and named, and go through adjustQuantity', () => {
  assert.match(page, /aria-label=\{`Less \$\{/);
  assert.match(page, /aria-label=\{`More \$\{/);
  assert.ok((page.match(/w-11 h-11/g) ?? []).length >= 2, 'steppers are 44px');
  assert.match(page, /adjustQuantity/);
});

test('stock page: shows cooked pots', () => {
  assert.match(page, /cookedPots\(meals\)/);
  assert.match(page, />\s*Cooked pots\s*</);
});

test('stock context: quick taps read the latest list, not the last render', () => {
  assert.match(ctx, /stockRef\.current = next/);
  assert.match(ctx, /adjustQuantity/);
});
