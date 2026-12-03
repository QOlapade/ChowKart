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
const GROUNDNUT = 'Roasted Groundnut & Milk Sachet';
const OGI = 'Ogi / Akamu (Fresh Pap Wrap)';
const ORANGES = 'Sweet Oranges / Watermelon Slice';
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

const HOUSE = { householdAdults: 2, householdChildren: 2 as const }; // 3 servings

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

test('meals are ranked by how much of their ingredients are in stock', () => {
  const stock = [batch(GARRI, 5, 'derica'), batch(GROUNDNUT, 10, 'sachet')];
  const r = suggestMealsFromStock(baseInput({ stock }));
  const names = r.suggestions.map((s) => s.mealName);
  const garriMeal = r.suggestions.find((s) => s.mealName === 'Chilled Garri Ijebu, Groundnut & Milk')!;
  const ogiMeal = r.suggestions.find((s) => s.mealName === 'Warm Ogi & Fresh Sweet Oranges')!;
  assert.ok(garriMeal, 'garri meal ranked');
  assert.equal(garriMeal.inStockCount, 2);
  assert.equal(garriMeal.ingredientCount, 2);
  assert.equal(garriMeal.coverageLabel, '2 of 2 ingredients in stock');
  assert.ok(garriMeal.coverageRatio > ogiMeal.coverageRatio);
  assert.ok(names.indexOf(garriMeal.mealName) < names.indexOf(ogiMeal.mealName));
  // Coverage is monotonically non-increasing down the list.
  for (let i = 1; i < r.suggestions.length; i++) {
    assert.ok(
      r.suggestions[i - 1].coverageRatio >= r.suggestions[i].coverageRatio - 1e-12,
      `coverage rose at ${i}: ${r.suggestions[i - 1].mealName} ${r.suggestions[i - 1].coverageRatio} → ${r.suggestions[i].mealName} ${r.suggestions[i].coverageRatio}`
    );
  }
});

test('a meal missing 1–2 items gets a buy suggestion with a sample-price range', () => {
  const servings = householdServings(HOUSE.householdAdults, HOUSE.householdChildren);
  assert.equal(servings, 3);
  const t = meal('Chilled Garri Ijebu, Groundnut & Milk');
  const needs = mealNeeds(t, servings);
  const groundnutNeed = needs.find((i) => i.itemName === GROUNDNUT)!;
  const buyQty = roundPracticalQty(groundnutNeed.qty, groundnutNeed.unit);
  const price = lookupItemPrice(GROUNDNUT, MKT, groundnutNeed.unit);
  const expectMin = Math.round(buyQty * price.unitPriceMin);
  const expectMax = Math.round(buyQty * price.unitPriceMax);

  const stock = [batch(GARRI, 5, 'derica')];
  const r = suggestMealsFromStock(baseInput({ stock, totalBudget: 40000 }));
  const s = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(s.inStockCount, 1);
  assert.equal(s.ingredientCount, 2);
  assert.equal(s.coverageLabel, '1 of 2 ingredients in stock');
  assert.equal(s.isTopUp, true);
  assert.equal(s.noPurchaseNeeded, false);
  assert.equal(s.missing.length, 1);
  assert.equal(s.missing[0].itemName, GROUNDNUT);
  assert.equal(s.missing[0].quantity, buyQty);
  assert.equal(s.missing[0].unit, 'sachet');
  assert.equal(s.topUpMin, expectMin);
  assert.equal(s.topUpMax, expectMax);
  assert.equal(s.withinBudget, true);
  assert.equal(s.buyable, true);
  assert.match(s.message, /Buy 1 item to cook this/);
  assert.match(s.message, /3 sachets/);
  assert.match(s.message, /sample prices/i);
  assert.match(s.message, new RegExp(`${expectMin.toLocaleString('en-NG')}`));
  assert.match(s.message, new RegExp(`${expectMax.toLocaleString('en-NG')}`));
  assert.equal(s.pricesStale, false);
});

test('insufficient quantity of 1–2 items counts as a top-up, not as in stock', () => {
  const servings = householdServings(2, 2);
  const t = meal('Warm Ogi & Fresh Sweet Oranges');
  const ogiNeed = mealNeeds(t, servings).find((i) => i.itemName === OGI)!;
  // One sachet is not enough for 3 servings.
  const stock = [batch(OGI, 1, 'sachet'), batch(ORANGES, 5, 'heap')];
  const r = suggestMealsFromStock(baseInput({ stock }));
  const s = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(s.isTopUp, true);
  assert.equal(s.missing.length, 1);
  assert.equal(s.missing[0].itemName, OGI);
  assert.ok(s.missing[0].neededQty > 0);
  assert.ok(s.missing[0].neededQty < ogiNeed.qty);
  assert.equal(s.inStockCount, 1);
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
  assert.equal(family.servings, 3);
  assert.equal(one.noPurchaseNeeded, true);
  assert.equal(one.topUpMax, 0);
  assert.ok(family.missing.length >= 1, 'family needs a top-up');
  assert.ok(family.topUpMax > one.topUpMax);
  const noodleNeed = family.missing.find((m) => m.itemName === NOODLES);
  assert.ok(noodleNeed, 'noodles shortfall scales');
  assert.equal(noodleNeed!.quantity, 2); // 3 needed, 1 in stock, practical pieces = 2
});

test('the hard budget cap uses the top of the range; unaffordable top-ups are not buyable', () => {
  const stock = [batch(GARRI, 5, 'derica')];
  const priced = suggestMealsFromStock(baseInput({ stock, totalBudget: 40000 }));
  const garri = priced.suggestions.find((s) => s.mealName === 'Chilled Garri Ijebu, Groundnut & Milk')!;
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
  assert.equal(isOlderThan14Days('2026-11-17', TODAY), false); // exactly 14 days before 2026-12-01
  assert.equal(isOlderThan14Days('2026-11-16', TODAY), true);  // 15 days before 2026-12-01

  const stock = [batch(GARRI, 5, 'derica')];

  // Explicit stale price (>14 days before TODAY) is flagged and warned.
  const stalePrices = SAMPLE_MARKET_PRICES.map((p) => ({ ...p, recordedAt: '2026-11-10' }));
  const r = suggestMealsFromStock(baseInput({ stock, allPrices: stalePrices, today: TODAY }));
  const s = r.suggestions.find((x) => x.mealName === 'Chilled Garri Ijebu, Groundnut & Milk')!;
  assert.equal(s.pricesStale, true);
  assert.ok(s.missing.every((m) => m.priceStale));
  assert.match(s.message, /may be outdated/);

  // Explicit fresh price (3 days before TODAY) is NOT stale, regardless of wall-clock Date.now().
  const freshPrices = SAMPLE_MARKET_PRICES.map((p) => ({ ...p, recordedAt: '2026-11-28' }));
  const fresh = suggestMealsFromStock(baseInput({ stock, allPrices: freshPrices, today: TODAY }));
  const f = fresh.suggestions.find((x) => x.mealName === s.mealName)!;
  assert.equal(f.pricesStale, false);
  assert.ok(!f.message.includes('may be outdated'));

  // Built-in baseline prices remain fresh on Demo Day (2026-12-11) and turn stale once >14 days old.
  const demoDay = suggestMealsFromStock(baseInput({ stock, today: '2026-12-11' }));
  const demoMeal = demoDay.suggestions.find((x) => x.mealName === s.mealName)!;
  assert.equal(demoMeal.pricesStale, false);

  const futureDay = suggestMealsFromStock(baseInput({ stock, today: '2027-06-01' }));
  const futureMeal = futureDay.suggestions.find((x) => x.mealName === s.mealName)!;
  assert.equal(futureMeal.pricesStale, true);
  assert.match(futureMeal.message, /may be outdated/);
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

test('full stock means no purchase is needed', () => {
  const t = meal('Chilled Garri Ijebu, Groundnut & Milk');
  const stock = [batch(GARRI, 10, 'derica'), batch(GROUNDNUT, 20, 'sachet')];
  const r = suggestMealsFromStock(baseInput({ stock }));
  const s = r.suggestions.find((x) => x.mealName === t.name)!;
  assert.equal(s.noPurchaseNeeded, true);
  assert.equal(s.missing.length, 0);
  assert.equal(s.topUpMin, 0);
  assert.equal(s.topUpMax, 0);
  assert.equal(s.withinBudget, true);
  assert.equal(s.buyable, true);
  assert.equal(s.message, 'No purchase needed. You can cook this from stock.');
  assert.equal(s.coverageLabel, '2 of 2 ingredients in stock');
});

test('when the budget cannot fully balance a meal, the closest affordable option says what is missing', () => {
  // Warm Ogi & oranges covers energy + fruit, not protein. Its top-up is two cheap items.
  const empty = suggestMealsFromStock(baseInput({ stock: [], totalBudget: 40000 }));
  const ogi = empty.suggestions.find((s) => s.mealName === 'Warm Ogi & Fresh Sweet Oranges')!;
  assert.ok(!ogi.balanced);
  assert.ok(ogi.missingPlateGroups.includes('protein'));
  // A tight budget that can pay for ogi+oranges but not a fully balanced meal.
  const r = suggestMealsFromStock(baseInput({ stock: [], totalBudget: ogi.topUpMax }));
  assert.ok(r.closestAffordable, 'closest affordable is set');
  assert.ok(r.balanceNote);
  assert.match(r.balanceNote!, /closest affordable option/i);
  assert.ok(r.closestAffordable!.withinBudget);
  assert.ok(!r.closestAffordable!.balanced);
  assert.ok(r.closestAffordable!.topUpMax <= ogi.topUpMax);
  assert.ok(r.suggestions.filter((s) => s.withinBudget).every((s) => !s.balanced));
  const missingWords = describeMissingGroups(r.closestAffordable!.missingPlateGroups);
  assert.ok(r.balanceNote!.includes(missingWords), r.balanceNote!);
  assert.equal(r.closestAffordable!.closestAffordableNote, r.balanceNote);
});

test('pantry items count as in stock and allergies still exclude meals', () => {
  const r = suggestMealsFromStock(
    baseInput({
      stock: [batch(GARRI, 5, 'derica')],
      pantryItems: [GROUNDNUT],
    })
  );
  const s = r.suggestions.find((x) => x.mealName === 'Chilled Garri Ijebu, Groundnut & Milk')!;
  assert.equal(s.noPurchaseNeeded, true);

  const allergic = suggestMealsFromStock(baseInput({ stock: [], allergies: ['nuts'] }));
  assert.ok(!allergic.suggestions.some((x) => x.mealName === 'Chilled Garri Ijebu, Groundnut & Milk'));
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
