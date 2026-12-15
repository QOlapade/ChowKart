import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inferMealSuitability, mealSuitabilityAdjustment } from '../src/lib/fuzzyMealSuitability.ts';

const balanced = {
  nutritionFit: 95,
  budgetFit: 95,
  varietyFit: 95,
  preferenceFit: 95,
  convenienceFit: 95,
};

test('Mamdani inference is deterministic and returns a bounded, labelled score', () => {
  const first = inferMealSuitability(balanced);
  const second = inferMealSuitability(balanced);
  assert.deepEqual(first, second);
  assert.ok(first.score >= 0 && first.score <= 100);
  assert.equal(first.label, 'high');
});

test('poor budget fit activates a low suitability rule', () => {
  const result = inferMealSuitability({ ...balanced, budgetFit: 0 });
  assert.equal(result.label, 'low');
  assert.ok(result.score < 40);
});

test('better nutrition, budget and variety conditions do not reduce suitability', () => {
  const low = inferMealSuitability({
    nutritionFit: 30, budgetFit: 35, varietyFit: 30, preferenceFit: 40, convenienceFit: 40,
  });
  const high = inferMealSuitability(balanced);
  assert.ok(high.score > low.score, `expected ${high.score} > ${low.score}`);
});

test('inputs are clamped and non-finite values fail to the conservative lower bound', () => {
  const result = inferMealSuitability({
    nutritionFit: 120,
    budgetFit: -20,
    varietyFit: Number.NaN,
    preferenceFit: 50,
    convenienceFit: 80,
  });
  assert.deepEqual(result.inputs, {
    nutritionFit: 100, budgetFit: 0, varietyFit: 0, preferenceFit: 50, convenienceFit: 80,
  });
  assert.ok(result.score >= 0 && result.score <= 100);
});

test('ranking adjustment is modest and bounded to four points in either direction', () => {
  assert.equal(mealSuitabilityAdjustment(50), 0);
  assert.equal(mealSuitabilityAdjustment(100), 4);
  assert.equal(mealSuitabilityAdjustment(0), -4);
});
