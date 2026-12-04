// Run: npm run test:mealimage
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { mealImagePath, NEUTRAL_MEAL_IMAGE } from '../src/lib/mealImage.ts';

test('a recipe with its own photo gets that photo', () => {
  const withPhoto = SAMPLE_MEAL_TEMPLATES.filter((t) => t.imagePath);
  assert.ok(withPhoto.length > 0);
  for (const t of withPhoto) assert.equal(mealImagePath(t.name), t.imagePath);
});

test('a recipe without a photo gets the neutral picture, never another dish', () => {
  const names = ['Stewed Beans & Garri Ijebu', 'Plant-Based Yam & Ugu Porridge', 'Spaghetti Jollof & Panla Fish', 'Not a recipe'];
  for (const n of names) assert.equal(mealImagePath(n), NEUTRAL_MEAL_IMAGE);
});
