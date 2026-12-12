import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { COOKING_SETUPS, savedCookingStyle } from '../src/lib/cookingSetup';
import { NIGERIAN_PANTRY_STAPLES } from '../src/data/nigerianCatalog';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('saved cooking style falls back to all', () => {
  assert.equal(savedCookingStyle(undefined), 'all');
  assert.equal(savedCookingStyle('bogus' as never), 'all');
  assert.equal(savedCookingStyle('batch'), 'batch');
  assert.deepEqual(COOKING_SETUPS.map((s) => s.id).sort(), ['all', 'batch', 'quick']);
});

test('onboarding has four steps and ends on Build my plan', () => {
  const page = read('src/pages/OnboardingPage.tsx');
  assert.doesNotMatch(page, /Color Studio|setStep\(5\)/);
  assert.match(page, /Build my plan/);
  assert.match(page, /How do you usually cook\?/);
  assert.match(page, /defaultCookingStyle: cookingStyle/);
  assert.match(page, /hideIds=\{allergies\}/);
});

test('planner and profile start from the saved cooking style', () => {
  assert.match(read('src/lib/plannerSeed.ts'), /savedCookingStyle\(profile\?\.defaultCookingStyle\)/);
  assert.match(read('src/pages/PlannerPage.tsx'), /seed\.cookingStyle/);
  assert.match(read('src/pages/ProfileSettingsPage.tsx'), /defaultCookingStyle: cookingStyle/);
  assert.match(read('src/context/AuthContext.tsx'), /'defaultCookingStyle'/);
});

test('common staples include eggs, noodles and bread', () => {
  const joined = NIGERIAN_PANTRY_STAPLES.join('|');
  assert.match(joined, /Eggs/);
  assert.match(joined, /Noodles/);
  assert.match(joined, /Bread/);
});

test('sign-up button says Create free account', () => {
  const auth = read('src/pages/AuthPages.tsx');
  assert.match(auth, /Create free account/);
  assert.doesNotMatch(auth, /Style My App/);
});

test('cooking style migration exists', () => {
  assert.ok(existsSync(new URL('../supabase/migrations/20261212000300_default_cooking_style.sql', import.meta.url)));
});
