import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildGroceryFromMeals,
  formatQtyUnit,
  formatUnit,
  getAlternativeMealsForSlot,
  isSwallowMeal,
  qtyStep,
  roundPracticalQty,
} from '../src/lib/plannerEngine';
import { affordableChoices } from '../src/lib/nutrition';
import { clampDayIndex, formatDayOrdinal } from '../src/lib/planningDays';
import type { GroceryItem, MealTemplate, PlannedMeal } from '../src/types/chowkart';

const MKT = 'mkt_mile12_lagos';

test('#14A: roundPracticalQty and qtyStep keep sealed tins, wraps, and loaves as whole units', () => {
  for (const unit of ['tin', 'Tin', 'wrap', 'pack', 'sachet', 'tuber', 'pieces', 'loaf']) {
    assert.equal(roundPracticalQty(0.25, unit), 1, `${unit} should round 0.25 up to 1`);
    assert.equal(roundPracticalQty(1.1, unit), 2, `${unit} should round 1.1 up to 2`);
    assert.equal(roundPracticalQty(2, unit), 2, `${unit} should keep exact integer 2`);
    assert.equal(qtyStep(unit), 1, `${unit} should step by 1`);
  }
  assert.equal(roundPracticalQty(0.3, 'Derica'), 0.5);
  assert.equal(qtyStep('Derica'), 0.5);
  assert.equal(roundPracticalQty(0.1, 'heap'), 0.25);
  assert.equal(qtyStep('heap'), 0.25);
});

test('#14B: buildGroceryFromMeals converts units across meals and existing grocery items before rounding', () => {
  const mealA: MealTemplate = {
    id: 'tpl_a',
    name: 'Test Rice & Tomato Pot',
    periods: ['Lunch'],
    baseServings: 2,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 1, unit: 'derica' },
      { itemName: 'Fresh Tomatoes', baseQty: 2, unit: 'heap' }, // 2 * 0.25 = 0.5 paint rubber
    ],
    cookingSteps: [],
    dietTags: ['none'],
    allergenTags: [],
    dislikeTags: [],
    budgetTier: 'budget',
  };
  const mealB: MealTemplate = {
    id: 'tpl_b',
    name: 'Test Mudu Rice & Sardines',
    periods: ['Dinner'],
    baseServings: 2,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 1, unit: 'mudu' }, // 1 mudu = 1.4 derica
      { itemName: 'Sardines (Tin)', baseQty: 0.4, unit: 'tin' }, // must round up to 1 whole tin
    ],
    cookingSteps: [],
    dietTags: ['none'],
    allergenTags: [],
    dislikeTags: [],
    budgetTier: 'budget',
  };

  const planned: PlannedMeal[] = [
    {
      id: 'm1', planId: 'p1', userId: 'u1', dayIndex: 0, dayLabel: 'Mon', period: 'Lunch',
      name: mealA.name, servings: 2, ingredients: [], pantryIngredients: [], neededIngredients: [],
      estimatedCostMin: 0, estimatedCostMax: 0, cookingSteps: [], tags: [],
    },
    {
      id: 'm2', planId: 'p1', userId: 'u1', dayIndex: 0, dayLabel: 'Mon', period: 'Dinner',
      name: mealB.name, servings: 2, ingredients: [], pantryIngredients: [], neededIngredients: [],
      estimatedCostMin: 0, estimatedCostMax: 0, cookingSteps: [], tags: [],
    },
  ];

  const tplMap = new Map<string, MealTemplate>([
    [mealA.name, mealA],
    [mealB.name, mealB],
  ]);

  const items = buildGroceryFromMeals('p1', 'u1', planned, tplMap, [], MKT);

  // Rice: 1 derica + 1 mudu (1.4 derica) = 2.4 derica -> rounds to 2.5 dericas (not 2 dericas!)
  const rice = items.find((i) => i.name === 'Rice (Local / Long Grain)')!;
  assert.equal(rice.unit, 'derica');
  assert.equal(rice.quantity, 2.5);

  // Tomatoes: 2 heaps (0.5 paint rubber) converted to defaultUnit 'paint rubber' -> 0.5 (not 2 paint rubbers!)
  const tomatoes = items.find((i) => i.name === 'Fresh Tomatoes')!;
  assert.equal(tomatoes.unit, 'paint rubber');
  assert.equal(tomatoes.quantity, 0.5);

  // Sardines: 0.4 tin -> 1 whole tin (never 0.5 tin!)
  const sardines = items.find((i) => i.name === 'Sardines (Tin)')!;
  assert.equal(sardines.unit, 'tin');
  assert.equal(sardines.quantity, 1);

  // Preserving a user's existing grocery item unit ('mudu') converts raw derica need into mudu:
  // 2.4 dericas / 1.4 = 1.714 mudus -> rounds to 2 mudus (not 2.5 mudus!)
  const prevRice: GroceryItem = { ...rice, unit: 'mudu' };
  const itemsWithPrev = buildGroceryFromMeals('p1', 'u1', planned, tplMap, [], MKT, undefined, [prevRice]);
  const riceMudu = itemsWithPrev.find((i) => i.name === 'Rice (Local / Long Grain)')!;
  assert.equal(riceMudu.unit, 'mudu');
  assert.equal(riceMudu.quantity, 2);
});

test('#14C: formatUnit and formatQtyUnit pluralize and singularize market units accurately', () => {
  assert.equal(formatQtyUnit(1, 'tin'), '1 tin');
  assert.equal(formatQtyUnit(2, 'tin'), '2 tins');
  assert.equal(formatQtyUnit(0, 'tin'), '0 tins');
  assert.equal(formatQtyUnit(1, 'pieces'), '1 piece');
  assert.equal(formatQtyUnit(3, 'pieces'), '3 pieces');
  assert.equal(formatQtyUnit(1, 'cups'), '1 cup');
  assert.equal(formatQtyUnit(2, 'cup'), '2 cups');
  assert.equal(formatQtyUnit(2, 'bunch'), '2 bunches');
  assert.equal(formatQtyUnit(1, 'bunches'), '1 bunch');
  assert.equal(formatQtyUnit(2, 'wrap'), '2 wraps');
  assert.equal(formatQtyUnit(2, 'litre'), '2 litres');
  assert.equal(formatQtyUnit(2, 'loaf'), '2 loaves');
  assert.equal(formatQtyUnit(2, 'Derica'), '2 dericas');
  assert.equal(formatQtyUnit(0.5, 'Derica'), '½ derica');
  assert.equal(formatQtyUnit(2, 'kg'), '2 kg');
  assert.equal(formatUnit(2, 'bucket'), 'buckets');
  assert.equal(formatUnit(2, 'dish'), 'dishes');
});

test('#15A: affordableChoices returns safe energy choices and BalancedEating suggests energy for energy gaps', () => {
  const all = affordableChoices(MKT, 'none', [], []);
  const energy = all.filter((c) => c.group === 'energy');
  assert.ok(energy.length >= 4, 'should include multiple affordable Nigerian energy foods');
  assert.ok(energy.some((c) => /garri|rice|pap|yam/i.test(c.itemName)));

  // Gluten allergy filters out bread and spaghetti while still offering safe energy staples
  const noGlutenEnergy = affordableChoices(MKT, 'none', ['gluten'], []).filter((c) => c.group === 'energy');
  assert.ok(noGlutenEnergy.length > 0);
  assert.ok(noGlutenEnergy.every((c) => !/bread|spaghetti/i.test(c.itemName)));

  const balancedSrc = fs.readFileSync(path.resolve('src/components/BalancedEating.tsx'), 'utf8');
  assert.doesNotMatch(balancedSrc, /g === 'protein' \? c\.group === 'protein' : c\.group === 'vegFruit'/);
  assert.match(balancedSrc, /cheapest\.find\(\(c\) => c\.group === g\)/);
});

test('#15B: getAlternativeMealsForSlot respects meal.period (Breakfast / Lunch / Dinner) and swallow rule', () => {
  const mkMeal = (period: PlannedMeal['period'], name: string): PlannedMeal => ({
    id: 'm1', planId: 'p1', userId: 'u1', dayIndex: 0, dayLabel: 'Mon', period,
    name, servings: 2, ingredients: [], pantryIngredients: [], neededIngredients: [],
    estimatedCostMin: 1000, estimatedCostMax: 1500, cookingSteps: [], tags: [],
  });

  const breakfastAlts = getAlternativeMealsForSlot(mkMeal('Breakfast', 'Bread & Fried Egg'), 'none', [], [], [], MKT);
  assert.ok(breakfastAlts.length > 0);
  assert.ok(breakfastAlts.every((a) => a.template.periods.includes('Breakfast')), 'all breakfast swaps must fit Breakfast');
  assert.ok(breakfastAlts.every((a) => !isSwallowMeal(a.template)), 'no heavy swallows at Breakfast');

  const dinnerAlts = getAlternativeMealsForSlot(mkMeal('Dinner', 'Party-Style Jollof Rice & Fried Plantain'), 'none', [], [], [], MKT);
  assert.ok(dinnerAlts.length > 0);
  assert.ok(dinnerAlts.every((a) => a.template.periods.includes('Dinner')), 'all dinner swaps must fit Dinner');
  assert.ok(dinnerAlts.every((a) => !isSwallowMeal(a.template)), 'no heavy swallows at Dinner');

  const lunchAlts = getAlternativeMealsForSlot(mkMeal('Lunch', 'Party-Style Jollof Rice & Fried Plantain'), 'none', [], [], [], MKT);
  assert.ok(lunchAlts.length > 0);
  assert.ok(lunchAlts.every((a) => a.template.periods.includes('Lunch')), 'all lunch swaps must fit Lunch');
});

test('#15C & #15D: clampDayIndex prevents out-of-bounds mobile day crash and formatDayOrdinal fixes 010-031 typo', () => {
  assert.equal(clampDayIndex(6, 3), 2);
  assert.equal(clampDayIndex(6, 1), 0);
  assert.equal(clampDayIndex(-2, 5), 0);
  assert.equal(clampDayIndex(2, 0), 0);
  assert.equal(clampDayIndex(2, 7), 2);

  assert.equal(formatDayOrdinal(0), '01');
  assert.equal(formatDayOrdinal(8), '09');
  assert.equal(formatDayOrdinal(9), '10');
  assert.equal(formatDayOrdinal(13), '14');
  assert.equal(formatDayOrdinal(29), '30');
  assert.equal(formatDayOrdinal(30), '31');

  const mealsSrc = fs.readFileSync(path.resolve('src/pages/MealsPage.tsx'), 'utf8');
  assert.doesNotMatch(mealsSrc, /0\{dayIndex \+ 1\}/);
  assert.match(mealsSrc, /formatDayOrdinal\(dayIndex\)/);
  assert.match(mealsSrc, /clampDayIndex/);
  assert.match(mealsSrc, /fitsSlot\(t, addSlot\.period\)/);
});
