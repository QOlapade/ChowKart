// Run: npx tsx --test tests/mealFamily.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { mealFamily } from '../src/lib/mealFamily.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const byName = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
const familyOf = (name: string) => mealFamily(byName.get(name)!);
/** The recipe a planned meal cooks (its name can carry an added protein, e.g. "… + Chicken"). */
const recipeOf = (m: { name: string; recipeId?: string | null }) => SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId) ?? byName.get(m.name)!;

const BEANS = [
  'Akara & Agege Bread',
  'Ewa Agoyin & Agege Bread',
  'Beans Porridge & Agege Bread',
  'Ewa Riro (Honey Beans) & Fried Dodo',
  'Ekuru (Steamed Beans) & Pepper Sauce',
  'Yam & Beans Porridge (Ewa ati Isu)',
  'Moin Moin & White Rice',
  'Rice & Beans with Pepper Stew',
  'Fried Sweet Potato & Akara',
  'Eko & Akara',
  'Stewed Beans & Garri Ijebu',
];

test('bean dishes share one family even when the side is bread, yam, rice or sweet potato', () => {
  for (const name of BEANS) assert.equal(familyOf(name), 'beans', name);
});

test('plain rice and jollof are one rice family; boiled yam without beans stays yam', () => {
  assert.equal(familyOf('White Rice & Tomato Stew with Egg'), 'rice');
  assert.equal(familyOf('White Rice & Plain Tomato Stew'), 'rice');
  assert.equal(familyOf('Plain Jollof Rice'), 'rice');
  assert.equal(familyOf('Boiled Yam & Pepper Sauce'), 'yam');
  assert.equal(familyOf('Bread & Tea'), 'bread');
  assert.equal(familyOf('Okro & Ugu Soup with Eba (Garri)'), 'swallow');
  assert.equal(familyOf('Pepper-Fried Spaghetti'), 'noodles');
});

const quadri: PlannerInput = {
  userId: 'u', totalBudget: 100000, durationDays: 30, selectedDays: dayLabelsFor(30),
  householdAdults: 2, householdChildren: 0, locationArea: 'Rukpokwu, Rivers',
  marketId: 'mkt_mile1_ph', marketName: 'Mile 1 / Creek Road Market', dietType: 'halal',
  allergies: [], dislikes: [], pantryItems: ['Seasoning Cubes & Salt Pack', 'Rice (Local / Long Grain)'],
  includeLogisticsBuffer: true, preferCuisines: ['Yoruba'],
};

test("Quadri's ₦100k Yoruba plan: at most one beans meal a day, within budget, any loosened caps named", () => {
  const r = generatePlan(quadri, undefined, 'p');
  const staples = new Set(SAMPLE_MEAL_TEMPLATES.filter((t) => t.staple).map((t) => t.name));
  const uses = new Map<string, number>();
  const byDay = new Map<number, string[]>();
  assert.ok(r.plan.estimatedMaxTotal <= 100000, String(r.plan.estimatedMaxTotal));
  for (const m of r.meals) {
    uses.set(recipeOf(m).name, (uses.get(recipeOf(m).name) || 0) + 1);
    const list = byDay.get(m.dayIndex) ?? [];
    list.push(mealFamily(recipeOf(m)));
    byDay.set(m.dayIndex, list);
  }
  const over = [...uses].filter(([name, n]) => n > (staples.has(name) ? 10 : 7));
  assert.ok(over.length === 0 || r.relaxedRules.some((x) => x.rule === 'dish-caps') && /repeat more than usual/.test(r.varietyNote ?? ''), over.map(([n, k]) => `${n}: ${k}`).join(', '));
  for (const [day, families] of byDay) {
    const beans = families.filter((f) => f === 'beans').length;
    assert.ok(beans <= 1, `day ${day + 1}: ${beans} beans meals`);
  }
  assert.ok((r.meals.filter((m) => mealFamily(recipeOf(m)) === 'beans').length) <= 30);
});

test("Quadri's ₦100k plan: no staple three days running at a meal time, and lunch and dinner rarely share a protein", async () => {
  const { mealProtein } = await import('../src/lib/mealFamily.ts');
  const r = generatePlan(quadri, undefined, 'p');
  for (const p of ['Breakfast', 'Lunch', 'Dinner']) {
    const seq = r.meals.filter((m) => m.period === p).sort((a, b) => a.dayIndex - b.dayIndex).map((m) => mealFamily(recipeOf(m)));
    for (let i = 2; i < seq.length; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), `${p} day ${i + 1}: ${seq[i]} x3`);
  }
  let shared = 0;
  for (let d = 0; d < r.plan.durationDays; d++) {
    const l = r.meals.find((m) => m.dayIndex === d && m.period === 'Lunch');
    const n = r.meals.find((m) => m.dayIndex === d && m.period === 'Dinner');
    if (l && n && mealProtein(recipeOf(l)) !== 'none' && mealProtein(recipeOf(l)) === mealProtein(recipeOf(n))) shared++;
  }
  assert.ok(shared <= 3, `lunch and dinner share a protein on ${shared} days`);
});

test("at ₦100k the plan says what it gave up (meat in some mains, or days), and nothing where it all fits", () => {
  const tight = generatePlan(quadri, undefined, 'p');
  assert.ok(tight.plan.estimatedMaxTotal <= 100000);
  // Quadri (5 Dec): a small budget mixes meat days and cheaper days rather than repeating dishes,
  // and covers fewer days if even that does not fit. Either way the plan says so.
  assert.ok(tight.relaxedRules.length > 0 || tight.budgetMessage);
  assert.match(`${tight.varietyNote ?? ''} ${tight.budgetMessage ?? ''}`, /lunches and dinners have meat or fish|would need at least/);
  const roomy = generatePlan({ ...quadri, totalBudget: 150000 }, undefined, 'p');
  assert.deepEqual(roomy.relaxedRules, []);
  // Nothing was given up, but if meat portions had to shrink the plan says so.
  assert.ok(roomy.varietyNote === null || /^Meat and fish portions are about \d+ g per person/.test(roomy.varietyNote), String(roomy.varietyNote));
});
