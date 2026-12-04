// Run: npm run test:mealorder
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { compareMeals } from '../src/lib/mealOrder.ts';
import type { MealPeriod } from '../src/types/chowkart.ts';

const m = (dayIndex: number, period: MealPeriod) => ({ dayIndex, period });

test('meals sort by day, then Breakfast, Lunch, Dinner', () => {
  const rows = [m(1, 'Dinner'), m(0, 'Dinner'), m(0, 'Lunch'), m(1, 'Breakfast'), m(0, 'Breakfast')];
  const sorted = [...rows].sort(compareMeals).map((r) => `${r.dayIndex}${r.period}`);
  assert.deepEqual(sorted, ['0Breakfast', '0Lunch', '0Dinner', '1Breakfast', '1Dinner']);
});

test('the id order the database returns (breakfast, dinner, lunch) is put right', () => {
  const dbOrder = [m(0, 'Breakfast'), m(0, 'Dinner'), m(0, 'Lunch')];
  assert.deepEqual([...dbOrder].sort(compareMeals).map((r) => r.period), ['Breakfast', 'Lunch', 'Dinner']);
});

test('PlanContext sorts fetched and edited meals with compareMeals', () => {
  const src = fs.readFileSync(new URL('../src/context/PlanContext.tsx', import.meta.url), 'utf8');
  assert.equal((src.match(/\.sort\(compareMeals\)/g) || []).length, 3);
  assert.ok(!/a\.dayIndex - b\.dayIndex/.test(src));
});
