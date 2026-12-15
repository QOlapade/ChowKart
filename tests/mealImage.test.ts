// Run: npm run test:mealimage
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { mealImagePath } from '../src/lib/mealImage.ts';

test('a recipe with its own photo gets that photo', () => {
  const withPhoto = SAMPLE_MEAL_TEMPLATES.filter((t) => t.imagePath);
  assert.ok(withPhoto.length > 0);
  for (const t of withPhoto) assert.equal(mealImagePath(t.name), t.imagePath);
});

test('a recipe without a photo gets no picture, so the card shows a plain placeholder', () => {
  const names = ['Stewed Beans & Garri Ijebu', 'Plant-Based Yam & Ugu Porridge', 'Spaghetti Jollof & Panla Fish', 'Not a recipe'];
  for (const n of names) assert.equal(mealImagePath(n), null);
});

test('a meal finds its recipe photo by recipe id, or by its name without the added protein', () => {
  const [withPhoto] = SAMPLE_MEAL_TEMPLATES.filter((t) => t.imagePath);
  assert.equal(mealImagePath({ name: 'Renamed by user', recipeId: withPhoto.id }), withPhoto.imagePath);
  assert.equal(mealImagePath(withPhoto.name + ' + Chicken'), withPhoto.imagePath);
});

import { mealPhotoError, mealPhotoPath } from '../src/lib/mealImage.ts';
import { applyCatalog, coreRecipes, type CatalogRecipeRow } from '../src/lib/catalog.ts';

test('only small JPG, PNG or WebP files can be meal photos', () => {
  assert.equal(mealPhotoError({ type: 'image/webp', size: 200_000 }), null);
  assert.ok(mealPhotoError({ type: 'application/pdf', size: 1000 }));
  assert.ok(mealPhotoError({ type: 'image/jpeg', size: 6 * 1024 * 1024 }));
});

test('every upload gets its own path with the right extension', () => {
  assert.equal(mealPhotoPath({ type: 'image/png' }, 'abc'), 'abc.png');
  assert.notEqual(mealPhotoPath({ type: 'image/png' }), mealPhotoPath({ type: 'image/png' }));
});

test('an admin photo from the database shows on the meal, and a core edit keeps the core photo', () => {
  const [core] = coreRecipes().filter((t) => t.imagePath);
  const row = (name: string, imageUrl: string | null): CatalogRecipeRow => ({
    id: name, ownerId: null, status: 'approved', name, periods: ['Lunch'], baseServings: 1,
    ingredients: [{ itemName: 'Rice (Local / Long Grain)', baseQty: 1, unit: 'derica' }], cookingSteps: ['Cook the rice.'], dietTags: ['none'],
    allergenTags: [], dislikeTags: [], budgetTier: 'budget', prepMinutes: 20, batchFriendly: false, region: null,
    imageUrl, notes: null, reviewNote: null, reviewedAt: null, createdAt: '', updatedAt: '',
  });
  try {
    applyCatalog([], [row('Fresh Dish', 'https://x.supabase.co/meal-images/a.jpg'), row(core.name, null)]);
    assert.equal(mealImagePath('Fresh Dish'), 'https://x.supabase.co/meal-images/a.jpg');
    assert.equal(mealImagePath(core.name), core.imagePath);
    applyCatalog([], [row(core.name, 'https://x.supabase.co/meal-images/b.jpg')]);
    assert.equal(mealImagePath(core.name), 'https://x.supabase.co/meal-images/b.jpg');
  } finally {
    applyCatalog([], []);
  }
});
