// Run: npm run test:variety
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog, recipeForMeal } from '../src/lib/catalog.ts';
import { convertQty, defaultUnitFor, stockOnHand, useFirstItems, type StockItem } from '../src/lib/kitchenStock.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';

const TODAY = '2026-12-04';
const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);

// Shape of a real household: 2 adults, ₦100,000, 30 days, a week's market shop in the kitchen.
const batch = (itemName: string, quantity: number, unit: string, expiresOn: string): StockItem => ({
  id: itemName, userId: 'u', itemName, category: 'Other Essentials', quantity, unit,
  purchasedOn: '2026-12-01', expiresOn, lowStockAt: null, source: 'market', sourceRef: null, notes: '',
});
const STOCK: StockItem[] = [
  batch('Honey Beans (Oloyin)', 3.5, 'derica', '2027-04-30'),
  batch('Ground Crayfish', 1, 'cups', '2027-03-31'),
  batch('Instant Noodles (Super Pack)', 4, 'pieces', '2027-07-29'),
  batch('Ogi / Akamu (Fresh Pap Wrap)', 4, 'sachet', '2026-12-06'),
  batch('Panla / Hake Fish (Budget)', 4, 'pieces', '2026-12-06'),
  batch('Red Palm Oil (75cl Bottle)', 1.5, 'bottle', '2027-05-30'),
  batch('Spaghetti (500g Pack)', 3, 'pack', '2027-12-01'),
  batch('Tatashe & Rodo (Pepper Mix)', 4, 'heap', '2026-12-08'),
  batch('Tomato Paste (70g Sachet)', 6, 'sachet', '2027-12-01'),
  batch('Yam (Medium Tuber)', 2, 'tuber', '2026-12-31'),
];

const input: PlannerInput = {
  userId: 'u', totalBudget: 100000, durationDays: 30, selectedDays: dayLabelsFor(30),
  householdAdults: 2, householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph',
  marketName: 'Mile 1 / Creek Road Market', dietType: 'halal', allergies: [], dislikes: [],
  pantryItems: ['Seasoning Cubes & Salt Pack', 'Rice (Local / Long Grain)'],
  includeLogisticsBuffer: true,
  stockOnHand: stockOnHand(STOCK, TODAY),
  useFirst: useFirstItems(STOCK, undefined, TODAY),
};

const res = generatePlan(input, undefined, 'plan_fixture');

function dayPatterns(): string[] {
  const days = new Map<number, string[]>();
  for (const m of res.meals) days.set(m.dayIndex, [...(days.get(m.dayIndex) || []), m.name]);
  return [...days.keys()].sort((a, b) => a - b).map((d) => days.get(d)!.join('|'));
}

test('a 30-day plan with kitchen stock is fully planned and within budget', () => {
  assert.equal(res.meals.length, 90);
  assert.ok(res.groceryItems.reduce((s, i) => s + i.lineTotalMax, 0) <= input.totalBudget);
});

test('the plan does not collapse into a long run of the same day', () => {
  const patterns = dayPatterns();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < patterns.length; i++) {
    run = patterns[i] === patterns[i - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  assert.ok(longest <= 7, `identical days in a row: ${longest}`);
  assert.ok(new Set(res.meals.map((m) => m.name)).size >= 8);
});

test('kitchen stock is counted once: every stocked item is covered, none bought twice over', () => {
  const byName = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
  const need = new Map<string, number>();
  for (const m of res.meals) {
    const t = recipeForMeal(m)!;
    const scale = m.servings / Math.max(1, t.baseServings);
    for (const ing of t.ingredients) {
      const q = convertQty(ing.itemName, ing.baseQty * scale, ing.unit, defaultUnitFor(ing.itemName)) ?? 0;
      need.set(ing.itemName, (need.get(ing.itemName) || 0) + q);
    }
  }
  for (const [name, have] of Object.entries(input.stockOnHand!)) {
    const unit = defaultUnitFor(name);
    const item = res.groceryItems.find((g) => g.name === name);
    const bought = item ? convertQty(name, item.quantity, item.unit, unit) ?? 0 : 0;
    const gap = (need.get(name) || 0) - have;
    assert.ok(bought >= gap - 0.05, `${name}: buys ${bought}, needs ${gap}`);
    assert.ok(bought <= Math.max(0, gap) + 1.01, `${name}: buys ${bought} but only ${gap} is missing`);
  }
});
