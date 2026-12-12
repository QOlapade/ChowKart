import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterSwapOptions, matchesSwapChip } from '../src/lib/swapFilters';
import type { MealTemplate } from '../src/types/chowkart';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const tpl = (name: string, extra: Partial<MealTemplate> = {}) =>
  ({
    template: {
      name,
      ingredients: [],
      budgetTier: 'moderate',
      ...extra,
    } as Pick<MealTemplate, 'name' | 'ingredients' | 'budgetTier' | 'prepMinutes'>,
  });

const options = [
  tpl('Jollof Rice and Chicken', { prepMinutes: 60 }),
  tpl('Egusi Soup and Pounded Yam', { budgetTier: 'moderate' }),
  tpl('Indomie and Egg', { prepMinutes: 15, budgetTier: 'budget' }),
  tpl('Fried Rice', { prepMinutes: 45, budgetTier: 'budget' }),
];

test('swap search matches dish names in any word order', () => {
  assert.deepEqual(filterSwapOptions(options, 'rice jollof', []).map((o) => o.template.name), ['Jollof Rice and Chicken']);
  assert.equal(filterSwapOptions(options, '', []).length, 4);
});

test('swap chips narrow the list and combine', () => {
  const names = (chips: Parameters<typeof filterSwapOptions>[2]) =>
    filterSwapOptions(options, '', chips).map((o) => o.template.name);
  assert.deepEqual(names(['rice']), ['Jollof Rice and Chicken', 'Fried Rice']);
  assert.deepEqual(names(['quick']), ['Indomie and Egg']);
  assert.deepEqual(names(['budget', 'rice']), ['Fried Rice']);
  assert.ok(matchesSwapChip(options[1].template, 'swallow'));
});

test('meal cards use 44px controls with Cheaper and Remove under More', () => {
  const page = read('src/pages/MealsPage.tsx');
  assert.doesNotMatch(page, /min-h-\[38px\]|w-8 h-8 rounded-lg/);
  assert.match(page, /aria-haspopup="menu"/);
  assert.match(page, /Find a cheaper dish/);
  assert.match(page, /Remove from plan/);
});

test('swap modal has search, chips and an Undo toast', () => {
  const page = read('src/pages/MealsPage.tsx');
  assert.match(page, /placeholder="Search dishes"/);
  assert.match(page, /SWAP_CHIPS\.map/);
  assert.match(page, />\s*Undo\s*</);
  assert.match(page, /setLastSwap\(/);
});
