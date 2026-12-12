// Run: npm run test:swapsync
// Regression for the audits' meal-swap blocker: swapping a dish rebuilt the
// grocery list with ids that clashed with kept rows, so the upsert failed with
// "ON CONFLICT DO UPDATE command cannot affect row a second time".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { recipeIndex } from '../src/lib/listNeeds.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import {
  buildGroceryFromMeals,
  dedupeGroceryItemsById,
  generatePlan,
  type PlannerInput,
} from '../src/lib/plannerEngine.ts';
import type { GroceryItem } from '../src/types/chowkart.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);

// Tobi's case from the audit: one student, ₦15,000, Tejuosho area.
const input: PlannerInput = {
  userId: 'u', totalBudget: 15000, durationDays: 7, selectedDays: dayLabelsFor(7),
  householdAdults: 1, householdChildren: 0, locationArea: '', marketId: 'mkt_tejuosho_yaba',
  marketName: 'Tejuosho Market', dietType: 'none', allergies: [], dislikes: [],
  pantryItems: [], includeLogisticsBuffer: true,
};

const res = generatePlan(input, undefined, 'plan_swap');

function uniqueIds(items: GroceryItem[]): boolean {
  return new Set(items.map((i) => `${i.planId}::${i.id}`)).size === items.length;
}

test('the generated list has no repeated ids', () => {
  assert.ok(res.groceryItems.length > 0);
  assert.ok(uniqueIds(res.groceryItems));
});

test('swapping a dish keeps ids unique, keeps custom items and keeps ticks on unchanged items', () => {
  const custom: GroceryItem = {
    id: 'gi_custom_sugar', planId: res.plan.id, userId: 'u', name: 'Sugar', category: 'Other Essentials',
    quantity: 1, unit: 'pack', unitPriceMin: 500, unitPriceMax: 700, lineTotalMin: 500, lineTotalMax: 700,
    priceSource: 'Community Unverified', priceUpdatedAt: '2026-12-12', isPurchased: true, actualPaid: 600, linkedMealIds: [], isCustom: true,
  };
  const ticked = res.groceryItems.find((i) => !i.isCustom)!;
  const existing = [...res.groceryItems.map((i) => (i.id === ticked.id ? { ...i, isPurchased: true } : i)), custom];

  // Swap the first meal to a dish with ingredients the plan doesn't use yet,
  // so the rebuild has to mint new rows next to the kept ones.
  const used = new Set(existing.map((i) => i.name));
  const first = res.meals[0];
  const swapTo =
    SAMPLE_MEAL_TEMPLATES.find((t) => t.name !== first.name && t.ingredients.some((g) => !used.has(g.itemName))) ||
    SAMPLE_MEAL_TEMPLATES.find((t) => t.name !== first.name)!;
  const nextMeals = res.meals.map((m) => (m.id === first.id ? { ...m, name: swapTo.name, recipeId: swapTo.id } : m));

  const rebuilt = buildGroceryFromMeals(
    res.plan.id, 'u', nextMeals, recipeIndex(), [], res.plan.marketId, undefined, existing, {}
  );

  assert.ok(uniqueIds(rebuilt), 'every rebuilt row has its own id');
  assert.ok(rebuilt.some((i) => i.id === custom.id && i.isPurchased), 'custom item and its tick are kept');
  const stillThere = rebuilt.find((i) => i.name === ticked.name && !i.isCustom);
  if (stillThere) {
    assert.equal(stillThere.id, ticked.id, 'an unchanged item keeps its id');
    assert.equal(stillThere.isPurchased, true, 'an unchanged item keeps its tick');
  }
});

test('a second swap after the first still gives unique ids', () => {
  let items = res.groceryItems;
  let meals = res.meals;
  for (let n = 0; n < 4; n++) {
    const target = meals[n];
    const swapTo = SAMPLE_MEAL_TEMPLATES.filter((t) => t.name !== target.name)[(n * 7) % 20];
    meals = meals.map((m) => (m.id === target.id ? { ...m, name: swapTo.name, recipeId: swapTo.id } : m));
    items = buildGroceryFromMeals(res.plan.id, 'u', meals, recipeIndex(), [], res.plan.marketId, undefined, items, {});
    assert.ok(uniqueIds(items), `swap ${n + 1} produced repeated ids`);
  }
});

test('dedupeGroceryItemsById keeps the first row for each id', () => {
  const a = res.groceryItems[0];
  const out = dedupeGroceryItemsById([a, { ...a, quantity: 99 }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].quantity, a.quantity);
});
