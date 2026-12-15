import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { classifyIngredient, classifyRecipeIngredients, normalizeFoodTerm } from '../src/lib/foodOntology.ts';
import { assessRecipeQuality } from '../src/lib/recipeQuality.ts';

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
