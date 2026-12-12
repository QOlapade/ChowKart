// Run: npm run test:pantry
// Regression for Tobi's audit: pantry staples typed in onboarding ("Indomie
// noodles", "rice") still showed up on the grocery list.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makePantryMatcher } from '../src/lib/pantryMatch.ts';

test('exact catalogue names match', () => {
  const has = makePantryMatcher(['Rice (Local / Long Grain)', 'Honey Beans (Oloyin)']);
  assert.ok(has('Rice (Local / Long Grain)'));
  assert.ok(has('honey beans (oloyin)'));
  assert.ok(!has('Garri (Ijebu / Yellow)'));
});

test('typed everyday names match the catalogue item', () => {
  const has = makePantryMatcher(['Indomie noodles', 'rice', 'veg oil', 'garri']);
  assert.ok(has('Instant Noodles (Super Pack)'));
  assert.ok(has('Rice (Local / Long Grain)'));
  assert.ok(has('Groundnut / Vegetable Oil (75cl)'));
  assert.ok(has('Garri (Ijebu / Yellow)'));
});

test('a vague word does not cover unrelated items', () => {
  const has = makePantryMatcher(['veg oil']);
  assert.ok(!has('Red Palm Oil (75cl Bottle)'));
  const has2 = makePantryMatcher(['red']);
  assert.ok(!has2('Red Onions'));
});
