import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listCoverage, lineNeeds } from '../src/lib/listNeeds.ts';
import { portionTag } from '../src/lib/mealPortions.ts';
import type { MealTemplate } from '../src/types/chowkart.ts';

const recipe: MealTemplate = {
  id: 'recipe_rice', name: 'Jollof Rice', periods: ['Lunch', 'Dinner'], baseServings: 2,
  ingredients: [{ itemName: 'Rice', baseQty: 300, unit: 'g' }],
  cookingSteps: [], dietTags: [], allergenTags: [], dislikeTags: [], budgetTier: 'budget',
};

const meal = {
  name: 'Jollof Rice + Chicken', recipeId: 'recipe_rice', servings: 2,
  tags: [portionTag({ itemName: 'Chicken (Frozen Cuts)', qty: 0.1, unit: 'kg' })],
};

test('portion-tagged protein is included in grocery completeness', () => {
  assert.deepEqual(
    listCoverage([{ name: 'Rice' }, { name: 'Chicken (Frozen Cuts)' }], [meal], [recipe], [], [], '2026-12-07'),
    { unresolvedMeals: [], missingIngredients: [] },
  );
});

test('portion-tagged protein is reported missing when not on grocery list or in stock', () => {
  assert.deepEqual(
    listCoverage([{ name: 'Rice' }], [meal], [recipe], [], [], '2026-12-07'),
    { unresolvedMeals: [], missingIngredients: ['Chicken (Frozen Cuts)'] },
  );
});

test('line needs calculates tagged protein quantity from final meal portions', () => {
  const result = lineNeeds([{ name: 'Chicken (Frozen Cuts)', quantity: 0.2, unit: 'kg' }], [meal], [recipe], [], '2026-12-07');
  assert.equal(result.get('Chicken (Frozen Cuts)')?.needed, 0.2);
  assert.equal(result.get('Chicken (Frozen Cuts)')?.shortBy, 0);
});
