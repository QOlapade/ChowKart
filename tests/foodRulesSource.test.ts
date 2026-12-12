// Run: npm run test:foodrules
// Regression for Funke's audit: eggs and fish saved as allergies on Profile were
// still suggested because screens read the plan's older copy first.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { currentFoodRules } from '../src/lib/dietarySafety.ts';
import { isMealCompatible } from '../src/lib/plannerEngine.ts';

const planBuiltBefore = { dietType: 'none' as const, allergies: [], dislikes: [] };
const funkeProfile = {
  dietType: 'none' as const,
  allergies: ['Eggs', 'Fish'],
  dislikes: ['Eggs', 'Fish', 'Okro', 'Beans'],
};

test('profile allergies win over a stale plan copy', () => {
  const rules = currentFoodRules(funkeProfile, planBuiltBefore);
  assert.deepEqual(rules.allergies, ['eggs', 'fish']);
  assert.deepEqual(rules.dislikes, ['eggs', 'fish', 'okro', 'beans']);
});

test('an allergy only on the plan is still kept', () => {
  const rules = currentFoodRules({ allergies: [], dislikes: [] }, { allergies: ['Peanuts'], dislikes: ['Ugu'] });
  assert.deepEqual(rules.allergies, ['peanuts']);
  assert.deepEqual(rules.dislikes, [], 'dislikes follow the loaded profile');
});

test('before the profile loads, the plan copy is used', () => {
  const rules = currentFoodRules(null, { dietType: 'vegan', allergies: ['Fish'], dislikes: ['Okro'] });
  assert.equal(rules.dietType, 'vegan');
  assert.deepEqual(rules.dislikes, ['okro']);
});

test("no dish with eggs or fish passes Funke's rules", () => {
  const rules = currentFoodRules(funkeProfile, planBuiltBefore);
  const unsafe = SAMPLE_MEAL_TEMPLATES.filter(
    (t) =>
      isMealCompatible(t, rules.dietType, rules.allergies, rules.dislikes) &&
      /(?<!garden )\beggs?\b|\bfish\b|panla|titus|okro|okra|\bbeans\b/i.test(`${t.name} ${t.ingredients.map((i) => i.itemName).join(' ')}`)
  );
  assert.deepEqual(unsafe.map((t) => t.name), []);
});
