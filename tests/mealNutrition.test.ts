import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { applyCatalog, coreFoods } from '../src/lib/catalog.ts';
import { estimateServingNutrition, FOOD_NUTRITION, formatNutrition } from '../src/lib/mealNutrition.ts';
import type { MealTemplate } from '../src/types/chowkart';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);

const tpl = (ingredients: MealTemplate['ingredients'], baseServings = 1) => ({ ingredients, baseServings });

test('every core and starter food has a nutrition figure in its default unit', () => {
  for (const food of [...coreFoods(), ...foods.map((f) => ({ name: f.name, defaultUnit: f.defaultUnit }))]) {
    const n = FOOD_NUTRITION[food.name];
    assert.ok(n, `no nutrition for ${food.name}`);
    assert.equal(n.unit, food.defaultUnit, `${food.name} unit`);
    assert.ok(n.grams > 0 && n.kcal >= 0 && n.protein >= 0);
  }
});

test('every recipe in the catalogue gets an estimate', () => {
  for (const t of SAMPLE_MEAL_TEMPLATES) {
    const est = estimateServingNutrition(t);
    assert.ok(est, `no estimate for ${t.name}`);
    assert.ok(est.kcal >= 200 && est.kcal <= 2000, `${t.name}: ${est.kcal} kcal`);
    assert.ok(est.protein >= 0 && est.protein <= 120, `${t.name}: ${est.protein} g`);
  }
});

test('two eggs give about 140 kcal and 13 g protein a serving', () => {
  const est = estimateServingNutrition(tpl([{ itemName: 'Eggs (Fresh Poultry)', baseQty: 2, unit: 'pieces' }]));
  assert.deepEqual(est, { kcal: 140, protein: 13 });
});

test('the estimate is per serving, so a pot for four divides by four', () => {
  const one = estimateServingNutrition(tpl([{ itemName: 'Rice (Local / Long Grain)', baseQty: 0.25, unit: 'derica' }]));
  const four = estimateServingNutrition(tpl([{ itemName: 'Rice (Local / Long Grain)', baseQty: 1, unit: 'derica' }], 4));
  assert.deepEqual(one, four);
});

test('other market units convert through the food’s multipliers', () => {
  const derica = estimateServingNutrition(tpl([{ itemName: 'Rice (Local / Long Grain)', baseQty: 0.25, unit: 'derica' }]));
  const cup = estimateServingNutrition(tpl([{ itemName: 'Rice (Local / Long Grain)', baseQty: 1, unit: 'cups' }]));
  assert.deepEqual(derica, cup);
});

test('an unknown food or unit gives no estimate rather than a partial one', () => {
  assert.equal(estimateServingNutrition(tpl([{ itemName: 'Mystery Food', baseQty: 1, unit: 'heap' }])), null);
  assert.equal(estimateServingNutrition(tpl([{ itemName: 'Eggs (Fresh Poultry)', baseQty: 1, unit: 'wheelbarrow' }])), null);
  assert.equal(estimateServingNutrition(undefined), null);
});

test('the label says it is an estimate', () => {
  assert.equal(formatNutrition({ kcal: 1280, protein: 42 }), 'About 1,280 kcal · 42 g protein');
  const page = read('src/pages/MealsPage.tsx');
  assert.match(page, /a serving \(estimate\)/);
  assert.match(page, /This is an estimate from typical values/);
});
