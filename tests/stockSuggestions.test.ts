// Run: npm run test:stocksuggest
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MARKET_PRICES, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { mealNeeds, type StockItem } from '../src/lib/kitchenStock.ts';
import { describeMissingGroups } from '../src/lib/nutrition.ts';
import { isOlderThan14Days, STALE_AFTER_DAYS } from '../src/lib/marketFreshness.ts';
import {
  generatePlan,
  householdServings,
  lookupItemPrice,
  roundPracticalQty,
  type PlannerInput,
} from '../src/lib/plannerEngine.ts';
import {
  suggestMealsFromStock,
  type StockSuggestionInput,
} from '../src/lib/stockSuggestions.ts';

const TODAY = '2026-12-01';
const MKT = 'mkt_mile12_lagos';
const RICE = 'Rice (Local / Long Grain)';
const GARRI = 'Garri (Ijebu / Yellow)';
const EGGS = 'Eggs (Fresh Poultry)';
const NOODLES = 'Instant Noodles (Super Pack)';
const ONIONS = 'Red Onions';
const UGU = 'Ugu (Fluted Pumpkin Leaves)';
const OKRO = 'Fresh Okro';
const PANLA = 'Panla / Hake Fish (Budget)';
const PALM_OIL = 'Red Palm Oil (75cl Bottle)';
const CRAYFISH = 'Ground Crayfish';
const SEASONING = 'Seasoning Cubes & Salt Pack';
const BEANS = 'Honey Beans (Oloyin)';
const TOMATOES = 'Fresh Tomatoes';
const VEG_OIL = 'Groundnut / Vegetable Oil (75cl)';
const PLANTAIN = 'Ripe Plantain';
const YAM = 'Yam (Medium Tuber)';

let n = 0;
const batch = (itemName: string, quantity: number, unit: string, extra: Partial<StockItem> = {}): StockItem => ({
  id: `s${++n}`,
  userId: 'u',
  itemName,
  category: 'Other Essentials',
  quantity,
  unit,
  purchasedOn: '2026-11-20',
  expiresOn: '2027-06-01',
  lowStockAt: null,
  source: 'manual',
  sourceRef: null,
  notes: '',
  ...extra,
});

const HOUSE = { householdAdults: 2, householdChildren: 2 as const }; // 3.3 portions, so 4 servings

function baseInput(partial: Partial<StockSuggestionInput> = {}): StockSuggestionInput {
  return {
    stock: [],
    ...HOUSE,
    totalBudget: 40000,
    marketId: MKT,
    dietType: 'none',
    allergies: [],
    dislikes: [],
    pantryItems: [],
    today: TODAY,
    ...partial,
  };
}

function meal(name: string) {
  const t = SAMPLE_MEAL_TEMPLATES.find((m) => m.name === name);
  assert.ok(t, `missing template ${name}`);
  return t;
}

test('describeMissingGroups wording matches the planner', () => {
  assert.equal(describeMissingGroups(['protein']), 'protein');
  assert.equal(describeMissingGroups(['energy', 'protein']), 'energy food and protein');
  assert.equal(describeMissingGroups(['energy', 'protein', 'vegFruit']), 'energy food, protein and vegetables or fruit');
});

test('stock ranking uses coherent meals and never offers rejected pairings', () => {
  const stock = [batch(GARRI, 5, 'derica'), batch(UGU, 2, 'bunch')];
  const r = suggestMealsFromStock(baseInput({ stock }));
  const names = r.suggestions.map((s) => s.mealName);
  const garriMeal = r.suggestions.find((s) => s.mealName === 'Okro & Ugu Soup with Eba (Garri)')!;
  assert.ok(garriMeal, 'valid garri and soup meal ranked');
  assert.ok(garriMeal.inStockCount >= 2);
  assert.ok(garriMeal.ingredientCount > 2);
  assert.ok(!names.includes('Chilled Garri Ijebu, Groundnut & Milk'));
  assert.ok(!names.includes('Warm Ogi & Fresh Sweet Oranges'));
  for (let i = 1; i < r.suggestions.length; i++) {
    assert.ok(r.suggestions[i - 1].coverageRatio >= r.suggestions[i].coverageRatio - 1e-12);
  }
});

test('a valid recipe missing one ingredient gets a priced buy suggestion', () => {
  const servings = householdServings(HOUSE.householdAdults, HOUSE.householdChildren);
  const t = meal('Ogi (Pap) & Akara');
  const needs = mealNeeds(t, servings);
  const missing = needs[needs.length - 1];
  const stock = needs.slice(0, -1).map((need) => batch(need.itemName, need.qty, need.unit));
  const price = lookupItemPrice(missing.itemName, MKT, missing.unit);
  const buyQty = roundPracticalQty(missing.qty, missing.unit);
  const expectMin = Math.round(buyQty * price.unitPriceMin);
  const expectMax = Math.round(buyQty * price.unitPriceMax);
  const r = suggestMealsFromStock(baseInput({ stock, totalBudget: 40000 }));
  const suggestion = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(suggestion.inStockCount, needs.length - 1);
  assert.equal(suggestion.ingredientCount, needs.length);
  assert.equal(suggestion.missing.length, 1);
  assert.equal(suggestion.missing[0].itemName, missing.itemName);
  assert.equal(suggestion.missing[0].quantity, buyQty);
  assert.equal(suggestion.topUpMin, expectMin);
  assert.equal(suggestion.topUpMax, expectMax);
  assert.equal(suggestion.withinBudget, true);
  assert.equal(suggestion.buyable, true);
  assert.equal(suggestion.pricesStale, false);
});

test('insufficient quantity of one ingredient counts as a top-up, not as in stock', () => {
  const servings = householdServings(2, 2);
  const t = meal('Ogi (Pap) & Akara');
  const needs = mealNeeds(t, servings);
  const short = needs[0];
  const stock = needs.slice(1).map((need) => batch(need.itemName, need.qty, need.unit));
  stock.push(batch(short.itemName, Math.max(0, short.qty / 2), short.unit));
  const r = suggestMealsFromStock(baseInput({ stock }));
  const suggestion = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(suggestion.isTopUp, true);
  assert.equal(suggestion.missing.length, 1);
  assert.equal(suggestion.missing[0].itemName, short.itemName);
  assert.ok(suggestion.missing[0].neededQty > 0);
});

test('required quantity scales with household size', () => {
  const t = meal('Quick Noodles Stir-Fry & Boiled Egg');
  const stock = [
    batch(NOODLES, 1, 'pieces'),
    batch(EGGS, 1, 'pieces'),
    batch(ONIONS, 1, 'heap'),
    batch(UGU, 1, 'bunch'),
  ];
  const one = suggestMealsFromStock(baseInput({ stock, householdAdults: 1, householdChildren: 0 })).suggestions.find(
    (s) => s.mealName === t.name
  )!;
  const family = suggestMealsFromStock(baseInput({ stock, ...HOUSE })).suggestions.find((s) => s.mealName === t.name)!;
  assert.equal(one.servings, 1);
  assert.equal(family.servings, 4); // 2 adults + 2 children of unknown age = 3.3 portions, rounded up
  assert.equal(one.noPurchaseNeeded, true);
  assert.equal(one.topUpMax, 0);
  assert.ok(family.missing.length >= 1, 'family needs a top-up');
  assert.ok(family.topUpMax > one.topUpMax);
  const noodleNeed = family.missing.find((m) => m.itemName === NOODLES);
  assert.ok(noodleNeed, 'noodles shortfall scales');
  assert.equal(noodleNeed!.quantity, 3); // 4 needed, 1 in stock, practical pieces = 3
  const toddlers = suggestMealsFromStock(baseInput({ stock, ...HOUSE, householdChildAges: [2, 3] })).suggestions.find(
    (s) => s.mealName === t.name
  )!;
  assert.equal(toddlers.servings, 3); // 2 adults + two toddlers = 2.8 portions
});

test('the hard budget cap uses the top of the range; unaffordable top-ups are not buyable', () => {
  const stock = [batch(GARRI, 5, 'derica')];
  const priced = suggestMealsFromStock(baseInput({ stock, totalBudget: 40000 }));
  const garri = priced.suggestions.find((s) => s.mealName === 'Okro & Ugu Soup with Eba (Garri)')!;
  assert.ok(garri.topUpMax > 0);
  const tightBudget = garri.topUpMax - 1;
  const tight = suggestMealsFromStock(baseInput({ stock, totalBudget: tightBudget }));
  const s = tight.suggestions.find((x) => x.mealName === garri.mealName)!;
  assert.equal(s.withinBudget, false);
  assert.equal(s.buyable, false);
  assert.equal(s.shortfallNgn, 1);
  assert.equal(
    s.message,
    `Not affordable within your ₦${tightBudget.toLocaleString('en-NG')} budget: ₦1 short.`
  );
  for (const row of tight.suggestions) {
    if (row.withinBudget || row.buyable) {
      assert.ok(row.topUpMax <= tightBudget, `${row.mealName} marked affordable at ₦${row.topUpMax} over ₦${tightBudget}`);
    }
    if (row.buyable) {
      assert.ok(row.missing.length <= 2);
      assert.ok(!row.message.startsWith('Not affordable'));
    }
  }
});

test('stale prices (older than 14 days) are flagged deterministically against input.today', () => {
  assert.equal(STALE_AFTER_DAYS, 14);
  assert.equal(isOlderThan14Days('2026-01-01', TODAY), true);
  assert.equal(isOlderThan14Days('2026-11-17', TODAY), false);
  assert.equal(isOlderThan14Days('2026-11-16', TODAY), true);
  const t = meal('Ogi (Pap) & Akara');
  const needs = mealNeeds(t, householdServings(2, 2));
  const stock = needs.slice(1).map((need) => batch(need.itemName, need.qty, need.unit));
  const stalePrices = SAMPLE_MARKET_PRICES.map((p) => ({ ...p, recordedAt: '2026-11-10' }));
  const r = suggestMealsFromStock(baseInput({ stock, allPrices: stalePrices, today: TODAY }));
  const suggestion = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(suggestion.pricesStale, true);
  assert.ok(suggestion.missing.every((item) => item.priceStale));
  assert.match(suggestion.message, /may be outdated/);
  const freshPrices = SAMPLE_MARKET_PRICES.map((p) => ({ ...p, recordedAt: '2026-11-28' }));
  const fresh = suggestMealsFromStock(baseInput({ stock, allPrices: freshPrices, today: TODAY }));
  const freshSuggestion = fresh.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(freshSuggestion.pricesStale, false);
  assert.ok(!freshSuggestion.message.includes('may be outdated'));
  const demoDay = suggestMealsFromStock(baseInput({ stock, today: '2026-12-11' }));
  assert.equal(demoDay.suggestions.find((x) => x.mealName === t.name)!.pricesStale, false);
  const futureDay = suggestMealsFromStock(baseInput({ stock, today: '2027-06-01' }));
  assert.equal(futureDay.suggestions.find((x) => x.mealName === t.name)!.pricesStale, true);
});

test('empty stock leaves list-first plan output unchanged', () => {
  const input: PlannerInput = {
    userId: 'u',
    totalBudget: 40000,
    durationDays: 7,
    selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    householdAdults: 2,
    householdChildren: 2,
    locationArea: 'x',
    marketId: MKT,
    marketName: 'Mile 12',
    dietType: 'none',
    allergies: [],
    dislikes: [],
    pantryItems: [],
  };
  const base = generatePlan(input, undefined, 'empty-cmp');
  const withEmpty = generatePlan({ ...input, stockOnHand: {}, useFirst: [] }, undefined, 'empty-cmp');
  assert.deepEqual(withEmpty.groceryItems, base.groceryItems);
  assert.deepEqual(
    withEmpty.meals.map((m) => ({ name: m.name, dayIndex: m.dayIndex, period: m.period, servings: m.servings })),
    base.meals.map((m) => ({ name: m.name, dayIndex: m.dayIndex, period: m.period, servings: m.servings }))
  );
  assert.equal(withEmpty.plan.estimatedMinTotal, base.plan.estimatedMinTotal);
  assert.equal(withEmpty.plan.estimatedMaxTotal, base.plan.estimatedMaxTotal);
  assert.equal(withEmpty.budgetMessage, base.budgetMessage);
  assert.equal(withEmpty.requestedPlanFits, base.requestedPlanFits);

  const suggestions = suggestMealsFromStock(baseInput({ stock: [], totalBudget: 40000 }));
  assert.equal(suggestions.emptyStock, true);
  assert.ok(suggestions.suggestions.every((s) => s.inStockCount === 0));
});

test('full stock means no purchase is needed for a coherent recipe', () => {
  const t = meal('Ogi (Pap) & Akara');
  const needs = mealNeeds(t, householdServings(2, 2));
  const stock = needs.map((need) => batch(need.itemName, need.qty, need.unit));
  const r = suggestMealsFromStock(baseInput({ stock }));
  const suggestion = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(suggestion.noPurchaseNeeded, true);
  assert.equal(suggestion.missing.length, 0);
  assert.equal(suggestion.topUpMin, 0);
  assert.equal(suggestion.topUpMax, 0);
  assert.equal(suggestion.withinBudget, true);
  assert.equal(suggestion.buyable, true);
  assert.equal(suggestion.message, 'No purchase needed. You can cook this from stock.');
  assert.equal(suggestion.coverageLabel, needs.length + ' of ' + needs.length + ' ingredients in stock');
});

test('stock suggestions omit the previously rejected pap and garri pairings', () => {
  const r = suggestMealsFromStock(baseInput({ stock: [], totalBudget: 40000 }));
  const names = r.suggestions.map((suggestion) => suggestion.mealName);
  assert.ok(!names.includes('Hot Pap with Pawpaw & Groundnut'));
  assert.ok(!names.includes('Hot Pap, Boiled Egg & Bread'));
  assert.ok(!names.includes('Soaked Garri, Groundnut & Sugar'));
  assert.ok(names.includes('Ogi (Pap) & Akara'));
});

test('pantry items count as in stock and allergies still exclude meals', () => {
  const t = meal('Toasted Bread & Spiced Omelette');
  const pantryItems = t.ingredients.map((ingredient) => ingredient.itemName);
  const r = suggestMealsFromStock(baseInput({ stock: [], pantryItems }));
  const suggestion = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(suggestion.noPurchaseNeeded, true);
  const allergic = suggestMealsFromStock(baseInput({ stock: [], allergies: ['eggs'] }));
  assert.ok(!allergic.suggestions.some((x) => x.mealName === t.name));
});

test('a realistic partial stock of an okro meal reports two named top-ups', () => {
  const servings = householdServings(2, 2);
  const t = meal('Okro & Ugu Soup with Eba (Garri)');
  const stock = [
    batch(OKRO, 2, 'heap'),
    batch(UGU, 2, 'bunch'),
    batch(PALM_OIL, 1, 'bottle'),
    batch(GARRI, 5, 'derica'),
    batch(SEASONING, 5, 'sachet'),
  ];
  const r = suggestMealsFromStock(baseInput({ stock, totalBudget: 40000 }));
  const s = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(s.isTopUp, true);
  const missingNames = s.missing.map((m) => m.itemName).sort();
  assert.deepEqual(missingNames, [CRAYFISH, PANLA].sort());
  const needs = mealNeeds(t, servings);
  for (const m of s.missing) {
    const need = needs.find((i) => i.itemName === m.itemName)!;
    assert.equal(m.quantity, roundPracticalQty(need.qty, need.unit));
    const price = lookupItemPrice(m.itemName, MKT, m.unit);
    assert.equal(m.costMin, Math.round(m.quantity * price.unitPriceMin));
    assert.equal(m.costMax, Math.round(m.quantity * price.unitPriceMax));
  }
  assert.equal(s.topUpMax, s.missing[0].costMax + s.missing[1].costMax);
  assert.match(s.message, /Buy 2 items to cook this/);
});

test('vegetable jollof with a full cupboard needs no top-up and is balanced', () => {
  const stock = [
    batch(RICE, 5, 'derica'),
    batch(BEANS, 5, 'derica'),
    batch(TOMATOES, 2, 'paint rubber'),
    batch(ONIONS, 2, 'heap'),
    batch(VEG_OIL, 1, 'bottle'),
    batch(UGU, 2, 'bunch'),
    batch(PLANTAIN, 2, 'bunch'),
    batch(YAM, 5, 'tuber'),
    batch(PALM_OIL, 1, 'bottle'),
  ];
  const r = suggestMealsFromStock(baseInput({ stock, totalBudget: 40000 }));
  const s = r.suggestions.find((x) => x.mealName === 'Vegetable Coconut-Free Jollof Rice & Beans')!;
  assert.equal(s.noPurchaseNeeded, true);
  assert.equal(s.balanced, true);
  assert.equal(r.balanceNote, null);
  assert.equal(s.topUpMax, 0);
});
