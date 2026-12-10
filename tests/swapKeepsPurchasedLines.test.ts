
// Run: npx tsx --test tests/swapKeepsPurchasedLines.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SAMPLE_MARKET_PRICES, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { buildGroceryFromMeals, generatePlan, mealFieldsFromTemplate } from '../src/lib/plannerEngine.ts';
import { recipeIndex } from '../src/lib/listNeeds.ts';
import { canonicalItemName, defaultExpiry, stockOnHand, todayISO, type StockItem } from '../src/lib/kitchenStock.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** What StockContext.plannerStock(planId) does: leave out the stock copies of this plan's bought lines. */
const withoutPlanPurchases = (stock: StockItem[], planId: string) =>
  stock.filter((s) => !s.sourceRef?.startsWith(planId + ':'));

test('a bought line and its recorded payment survive a meal swap, and the new meal adds its ingredient', () => {
  const gen = generatePlan(
    {
      userId: 'u', totalBudget: 60000, durationDays: 7,
      selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      householdAdults: 2, householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph', marketName: '',
      dietType: 'none', allergies: [], dislikes: [], pantryItems: [],
    },
    SAMPLE_MARKET_PRICES
  );
  const planId = gen.plan.id;
  // Tick one protein line bought and record ₦4,000 paid.
  const target = gen.meals.find((m) => m.period === 'Lunch' && !m.name.includes('Titus'))!;
  // A protein another meal still needs: a line no meal needs any more is dropped, bought or not.
  const bought = gen.groceryItems.find((i) => i.category === 'Proteins' && i.linkedMealIds.some((id) => id !== target.id))!;
  const items = gen.groceryItems.map((i) => (i.id === bought.id ? { ...i, isPurchased: true, actualPaid: 4000 } : i));
  // Ticking it bought puts a copy in kitchen stock, tagged with the plan and line.
  const today = todayISO();
  const stock: StockItem[] = [{
    id: 'stk_mk', userId: 'u', itemName: canonicalItemName(bought.name), category: bought.category,
    quantity: bought.quantity, unit: bought.unit, purchasedOn: today, expiresOn: defaultExpiry(bought.name, today),
    lowStockAt: null, source: 'market', sourceRef: planId + ':' + bought.id, notes: '',
  }];

  // Swap that lunch to Yam & Titus Fish Porridge.
  const tpl = SAMPLE_MEAL_TEMPLATES.find((t) => t.id === 'meal_yam_ugu')!;
  const nextMeals = gen.meals.map((m) =>
    m.id === target.id ? { ...m, ...mealFieldsFromTemplate(tpl, m.servings, [], gen.plan.marketId, SAMPLE_MARKET_PRICES) } : m
  );
  const rebuild = (s: StockItem[]) =>
    buildGroceryFromMeals(planId, 'u', nextMeals, recipeIndex(), [], gen.plan.marketId, SAMPLE_MARKET_PRICES, items, stockOnHand(s));

  // The bug: counting the plan's own purchase as kitchen stock removed the bought line.
  assert.equal(rebuild(stock).find((i) => i.name === bought.name), undefined);

  const fixed = rebuild(withoutPlanPurchases(stock, planId));
  const line = fixed.find((i) => i.name === bought.name);
  assert.ok(line, 'bought line is kept');
  assert.equal(line.isPurchased, true);
  assert.equal(line.actualPaid, 4000);
  assert.ok(fixed.some((i) => i.name.startsWith('Titus')), 'the new meal adds Titus fish');
});

test('stock from another plan, or added by hand, still counts as in the kitchen', () => {
  const base = { userId: 'u', itemName: 'Ponmo (Cow Skin)', category: 'Proteins', quantity: 2, unit: 'pieces', purchasedOn: '2026-12-10', expiresOn: null, lowStockAt: null, notes: '' } as const;
  const stock: StockItem[] = [
    { ...base, id: 'a', source: 'market', sourceRef: 'plan_other:gi_1' },
    { ...base, id: 'b', source: 'manual', sourceRef: null },
    { ...base, id: 'c', source: 'market', sourceRef: 'plan_mine:gi_2' },
  ];
  assert.deepEqual(withoutPlanPurchases(stock, 'plan_mine').map((s) => s.id), ['a', 'b']);
});

test('the list rebuild after a swap asks for stock without the plan\'s own purchases', () => {
  const stockCtx = read('src/context/StockContext.tsx');
  assert.match(stockCtx, /s\.sourceRef\?\.startsWith\(planId \+ ':'\)/);
  const planCtx = read('src/context/PlanContext.tsx');
  const start = planCtx.indexOf('const syncMealsAndGroceries = useCallback(');
  const body = planCtx.slice(start, planCtx.indexOf('\n  );\n', start));
  assert.ok(body.includes('plannerStock(plan.id)'));
});
