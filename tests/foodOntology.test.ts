import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { classifyIngredient, classifyRecipeIngredients, normalizeFoodTerm } from '../src/lib/foodOntology.ts';
import { assessRecipeQuality, isRecipeEligibleForPlanning } from '../src/lib/recipeQuality.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';

test('food ontology normalises aliases and Nigerian food names', () => {
  assert.equal(normalizeFoodTerm('  OGI / Akamu  '), 'ogi akamu');
  assert.equal(classifyIngredient('Ogi / Akamu (Fresh Pap Wrap)').concept?.id, 'maize');
  assert.equal(classifyIngredient('Ewa Oloyin').concept?.id, 'beans');
  assert.equal(classifyIngredient('Titus / Mackerel Fish').concept?.id, 'fish');
  assert.equal(classifyIngredient('Moin-Moin').concept?.id, 'moi-moi');
});

test('every built-in food catalogue item has an ontology mapping', () => {
  const unmapped = FOOD_CATALOG
    .filter((food) => !classifyIngredient(food.name).concept)
    .map((food) => food.name);
  assert.deepEqual(unmapped, [], `Unmapped FOOD_CATALOG entries: ${unmapped.join(', ')}`);
});

test('all built-in recipe ingredients are represented in the ontology', () => {
  const unmapped = SAMPLE_MEAL_TEMPLATES.flatMap((recipe) =>
    classifyRecipeIngredients(recipe.ingredients).unknownIngredients.map((name) => `${recipe.name}: ${name}`)
  );
  assert.deepEqual(unmapped, [], `Unmapped built-in recipe ingredients:\\n${unmapped.join('\\n')}`);
});

test('recipe classification distinguishes composite dishes from raw ingredients', () => {
  const summary = classifyRecipeIngredients([
    { itemName: 'Rice (Local / Long Grain)' },
    { itemName: 'Moin-Moin' },
    { itemName: 'Ugu (Fluted Pumpkin Leaves)' },
  ]);
  assert.ok(summary.hasStaple);
  assert.ok(summary.hasMainProtein);
  assert.ok(summary.hasVegetableOrFruit);
  assert.ok(summary.compositeDishes.includes('moi-moi'));
  assert.deepEqual(summary.unknownIngredients, []);
});

test('unknown ingredients are surfaced for review rather than guessed', () => {
  const result = classifyIngredient('Uncatalogued mystery powder');
  assert.equal(result.concept, null);
  assert.equal(result.confidence, 'unknown');
});

test('recipe quality rejects structural and known pairing failures', () => {
  const empty = assessRecipeQuality({ name: '', ingredients: [] });
  assert.equal(empty.status, 'rejected');
  assert.ok(empty.findings.some((finding) => finding.code === 'missing-name'));
  assert.ok(empty.findings.some((finding) => finding.code === 'missing-ingredients'));

  const invalidPair = assessRecipeQuality({
    name: 'Pap and boiled egg',
    ingredients: [
      { itemName: 'Ogi / Akamu (Fresh Pap Wrap)', baseQty: 1, unit: 'sachet' },
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1, unit: 'pieces' },
    ],
    periods: ['Breakfast'],
    cookingSteps: ['Prepare and serve.'],
    baseServings: 1,
  });
  assert.equal(invalidPair.status, 'rejected');
  assert.ok(invalidPair.findings.some((finding) => finding.code === 'pap-with-egg' && finding.severity === 'blocker'));
});

test('incomplete or unclassified recipes require review and cannot silently enter planning', () => {
  const result = assessRecipeQuality({
    name: 'Test stew',
    ingredients: [{ itemName: 'Uncatalogued mystery powder', baseQty: 1, unit: 'spoon' }],
    periods: ['Lunch'],
    cookingSteps: ['Mix and cook.'],
    baseServings: 1,
  });
  assert.equal(result.status, 'needs-review');
  assert.ok(result.findings.some((finding) => finding.code === 'unknown-ingredient'));
});

test('complete, mapped and pairing-valid recipe becomes planning-eligible', () => {
  const result = assessRecipeQuality({
    name: 'Rice and beans',
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.2, unit: 'derica' },
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.1, unit: 'derica' },
    ],
    periods: ['Lunch'],
    cookingSteps: ['Wash and cook the rice.', 'Cook the beans until tender.'],
    baseServings: 1,
  });
  assert.equal(result.status, 'eligible-for-planning');
  assert.equal(result.score, 100);
});

test('starter catalogue recipes are fully mapped and receive explicit quality outcomes', () => {
  const { recipes } = starterCatalogRows();
  const unknown = recipes.flatMap((recipe) =>
    assessRecipeQuality(recipe).ontology.unknownIngredients.map((name) => `${recipe.name}: ${name}`)
  );
  assert.deepEqual(unknown, [], `Unmapped starter recipe ingredients:\\n${unknown.join('\\n')}`);

  const rejected = recipes.filter((recipe) => assessRecipeQuality(recipe).status === 'rejected').map((recipe) => recipe.name);
  assert.deepEqual(rejected, [], `Starter recipes with hard blockers: ${rejected.join(', ')}`);
});

test('planning eligibility is false for unknown ingredients and known incompatible pairings', () => {
  const complete: Parameters<typeof assessRecipeQuality>[0] = {
    name: 'Rice and beans',
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.2, unit: 'derica' },
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.1, unit: 'derica' },
    ],
    periods: ['Lunch'],
    cookingSteps: ['Cook the rice.', 'Cook the beans.'],
    baseServings: 1,
  };
  assert.equal(isRecipeEligibleForPlanning(complete), true);
  assert.equal(isRecipeEligibleForPlanning({
    ...complete,
    name: 'Pap and pawpaw',
    ingredients: [
      { itemName: 'Ogi / Akamu (Fresh Pap Wrap)', baseQty: 1, unit: 'sachet' },
      { itemName: 'Sweet Oranges', baseQty: 1, unit: 'piece' },
    ],
  }), false);
  assert.equal(isRecipeEligibleForPlanning({
    ...complete,
    ingredients: [{ itemName: 'Unknown ingredient', baseQty: 1, unit: 'spoon' }],
  }), false);
});

test('composite snack and crayfish are classified by their actual ingredient roles', () => {
  assert.equal(classifyIngredient('Roasted Groundnut & Milk Sachet').concept?.id, 'groundnut-milk-pack');
  assert.equal(classifyIngredient('Ground Crayfish').concept?.id, 'shellfish');
  assert.equal(classifyIngredient('Ofada Rice (Local)').concept?.id, 'rice');
});

test('malformed recipe rows fail closed instead of crashing the planner gate', () => {
  const malformed = {
    name: 'Incomplete recipe',
    ingredients: [{ itemName: '', baseQty: 1, unit: '' }, null],
    periods: ['Lunch'],
    cookingSteps: [null],
    baseServings: 1,
  } as unknown as Parameters<typeof assessRecipeQuality>[0];
  const result = assessRecipeQuality(malformed);
  assert.equal(result.status, 'rejected');
  assert.ok(result.findings.some((finding) => finding.code === 'missing-unit'));
  assert.ok(result.findings.some((finding) => finding.code === 'missing-ingredients'));
});

test('meal-period defaults flag a recipe assigned outside its core ingredient slots', () => {
  const result = assessRecipeQuality({
    name: 'Bread and tea',
    ingredients: [
      { itemName: 'Agege / Sliced Bread (Loaf)', baseQty: 1, unit: 'piece' },
      { itemName: 'Tea Bags (Lipton, 25-Pack)', baseQty: 1, unit: 'pack' },
    ],
    periods: ['Lunch'],
    cookingSteps: ['Brew the tea and serve with bread.'],
    baseServings: 1,
  });
  assert.equal(result.status, 'needs-review');
  assert.ok(result.findings.some((finding) => finding.code === 'meal-slot-mismatch'));
});
