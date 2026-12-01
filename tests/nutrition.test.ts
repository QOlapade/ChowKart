// Run: npm run test:nutrition
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affordableChoices, cheaperSwaps, mealPlate, planBalance } from '../src/lib/nutrition.ts';
import { generatePlan, lookupItemPrice } from '../src/lib/plannerEngine.ts';

const MKT = 'mkt_mile12_lagos';
const CHICKEN = 'Chicken (Frozen Cuts)';

test('a meal plate counts energy, protein and vegetables/fruit', () => {
  assert.deepEqual([...mealPlate(['Rice (Local / Long Grain)', 'Fresh Tomatoes', 'Eggs (Fresh Poultry)'])].sort(), ['energy', 'protein', 'vegFruit']);
  assert.deepEqual([...mealPlate(['Garri (Ijebu / Yellow)', 'Ground Crayfish'])], ['energy'], 'crayfish alone is not a protein serving');
  assert.deepEqual([...mealPlate(['Red Onions', 'Seasoning Cubes & Salt Pack'])], [], 'onions and seasoning are flavour');
});

test('a day missing protein is flagged', () => {
  const b = planBalance([
    { dayIndex: 0, dayLabel: 'Mon', ingredients: ['Garri (Ijebu / Yellow)', 'Fresh Okro'] },
    { dayIndex: 1, dayLabel: 'Tue', ingredients: ['Rice (Local / Long Grain)', 'Fresh Tomatoes', 'Eggs (Fresh Poultry)'] },
  ]);
  assert.deepEqual(b.map((d) => [d.dayLabel, d.missing]), [['Mon', ['protein']], ['Tue', []]]);
});

const chickenLine = (kg: number) => {
  const p = lookupItemPrice(CHICKEN, MKT, 'kg');
  return { name: CHICKEN, quantity: kg, unit: 'kg', lineTotalMin: kg * p.unitPriceMin, lineTotalMax: kg * p.unitPriceMax, isPurchased: false };
};

test('chicken gets a cheaper protein swap with the same number of portions', () => {
  const [swap] = cheaperSwaps([chickenLine(1)], MKT, 'none', [], []);
  assert.ok(swap, 'a swap is offered');
  assert.equal(swap.fromItem, CHICKEN);
  assert.equal(swap.group, 'protein');
  assert.ok(swap.saveMax > 1000, `saves ₦${swap.saveMax}`);
  assert.equal(swap.toItem, 'Eggs (Fresh Poultry)');
  assert.equal(swap.quantity, 10, '1 kg chicken = 5 portions = 10 eggs');
});

test('swaps respect allergies and diet', () => {
  const noEggs = cheaperSwaps([chickenLine(1)], MKT, 'none', ['eggs'], []);
  assert.ok(noEggs.every((s) => !/egg/i.test(s.toItem)), 'no eggs for an egg allergy');
  assert.ok(noEggs.length > 0, 'still offers another protein');
  const veg = affordableChoices(MKT, 'vegetarian', [], []);
  assert.ok(veg.every((c) => !/fish|chicken/i.test(c.itemName)), 'vegetarian gets no fish or chicken');
  assert.ok(veg.some((c) => c.group === 'protein'), 'vegetarian still gets protein options');
});

test('already-cheap items get no swap', () => {
  const p = lookupItemPrice('Eggs (Fresh Poultry)', MKT, 'pieces');
  const eggs = { name: 'Eggs (Fresh Poultry)', quantity: 10, unit: 'pieces', lineTotalMin: 10 * p.unitPriceMin, lineTotalMax: 10 * p.unitPriceMax, isPurchased: false };
  assert.equal(cheaperSwaps([eggs], MKT, 'none', [], []).length, 0);
});

test('the planner balances days even with restrictive allergies', () => {
  const input = {
    userId: 'u', totalBudget: 20000, durationDays: 7, selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    householdAdults: 2, householdChildren: 1, locationArea: 'x', marketId: MKT, marketName: 'M',
    dietType: 'none' as const, allergies: ['eggs', 'fish'], dislikes: [], pantryItems: [],
  };
  const r = generatePlan(input, undefined, 'p');
  const days = planBalance(r.meals);
  assert.ok(days.every((d) => d.balanced), days.filter((d) => !d.balanced).map((d) => `${d.dayLabel}:${d.missing}`).join(' '));
  assert.ok(r.meals.every((m) => !m.ingredients.some((i) => /egg|fish|crayfish/i.test(i))), 'no allergens');
});
