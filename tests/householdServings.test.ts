import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { childPortion, generatePlan, getHouseholdMultiplier, householdServings, type PlannerInput } from '../src/lib/plannerEngine.ts';
import { normalizeChildAges, isMissingChildAgesColumn, CHILD_AGE_OPTIONS } from '../src/lib/childAges.ts';
import { MIN_PORTION_GRAMS, NORMAL_PORTION_GRAMS, portionNote } from '../src/lib/foodEngine.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

test('servings round up so nobody goes short', () => {
  assert.equal(householdServings(1, 0), 1);
  assert.equal(householdServings(2, 0), 2);
  assert.equal(householdServings(2, 2), 4); // 3.3 portions
  assert.equal(householdServings(1, 2), 3); // 2.3 portions
  assert.equal(householdServings(3, 2), 5); // 4.3 portions
  assert.equal(householdServings(0, 0), 1); // always at least one adult
});

test('whole portions are not rounded up past themselves', () => {
  // 1 adult + a 14-year-old is exactly 2 portions, not 3.
  assert.equal(householdServings(1, 1, [14]), 2);
  // 0.4 + 0.6 = 1.0: floating point must not push it to 3.
  assert.equal(householdServings(1, 2, [2, 5]), 2);
});

test('a child portion follows age, with an average when the age is unknown', () => {
  assert.equal(childPortion(undefined), 0.65);
  assert.equal(childPortion(1), 0.4);
  assert.equal(childPortion(6), 0.6);
  assert.equal(childPortion(11), 0.8);
  assert.equal(childPortion(16), 1);
  assert.equal(childPortion(-3), 0.65);
});

test('ages are matched to children in order; missing ages get the average portion', () => {
  assert.equal(getHouseholdMultiplier(2, 2, [2, 3]), 2.8);
  assert.equal(getHouseholdMultiplier(2, 2, [15]), 3.65);
  assert.equal(householdServings(2, 2, [2, 3]), 3);
  assert.equal(householdServings(2, 2, [15, 16]), 4);
  // Ages beyond the number of children are ignored.
  assert.equal(getHouseholdMultiplier(1, 1, [2, 15, 15]), 1.4);
});

test('saved ages are whole years from 0 to 17, unset ones dropped, extras cut', () => {
  assert.deepEqual(normalizeChildAges([3, null, 9.4, 25, -1], 5), [3, 9, 17, 0]);
  assert.deepEqual(normalizeChildAges([3, 9, 12], 2), [3, 9]);
  assert.deepEqual(normalizeChildAges(undefined, 3), []);
  assert.deepEqual(normalizeChildAges([4], 0), []);
  assert.equal(CHILD_AGE_OPTIONS.length, 18);
  assert.equal(CHILD_AGE_OPTIONS[0].label, 'Under 1');
});

test('a missing child-ages column is recognised so the rest of the profile still saves', () => {
  assert.ok(isMissingChildAgesColumn({ message: "Could not find the 'household_child_ages' column of 'profiles' in the schema cache" }));
  assert.ok(!isMissingChildAgesColumn({ message: 'new row violates row-level security policy' }));
  assert.ok(!isMissingChildAgesColumn(null));
});

test('the plan says when meat and fish portions were cut to fit the budget', () => {
  assert.equal(portionNote(NORMAL_PORTION_GRAMS, 10), null);
  assert.equal(portionNote(85, 10), null); // close enough to a usual piece
  assert.equal(portionNote(MIN_PORTION_GRAMS, 0), null); // no meat mains, nothing to say
  assert.match(portionNote(MIN_PORTION_GRAMS, 10)!, /about 50 g per person, smaller than the usual 100 g/);
  assert.match(portionNote(63, 4)!, /about 65 g per person/);
});

test('a planned meal cooks for the rounded-up household, and saved ages change it', () => {
  const family: PlannerInput = {
    userId: 'u', totalBudget: 120000, durationDays: 7, selectedDays: dayLabelsFor(7),
    householdAdults: 2, householdChildren: 2, locationArea: 'Ikeja', marketId: 'mkt_shoprite_ikeja',
    marketName: 'Shoprite', dietType: 'none', allergies: [], dislikes: [], pantryItems: [],
  };
  const unknownAges = generatePlan(family, undefined, 'p_ages_a');
  assert.ok(unknownAges.meals.length > 0);
  assert.ok(unknownAges.meals.every((m) => m.servings === 4));
  const toddlers = generatePlan({ ...family, householdChildAges: [2, 3] }, undefined, 'p_ages_b');
  assert.ok(toddlers.meals.every((m) => m.servings === 3));
});
