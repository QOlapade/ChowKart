// Run: npm run test:cuisines
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { HOME_CUISINES, preferredCuisines } from '../src/lib/cuisines.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';
import type { MealPeriod } from '../src/types/chowkart';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const count = (cuisine: string, period?: MealPeriod) =>
  SAMPLE_MEAL_TEMPLATES.filter((t) => t.cuisine === cuisine && (!period || t.periods.includes(period))).length;

test('Hausa, Igbo and Yoruba each have at least 8 dishes, across meal times; every other listed cuisine has at least 4', () => {
  for (const c of ['Hausa', 'Igbo', 'Yoruba']) {
    assert.ok(count(c) >= 8, `${c}: ${count(c)}`);
    assert.ok(count(c, 'Lunch') >= 4 && count(c, 'Dinner') >= 3 && count(c, 'Breakfast') >= 2, c);
  }
  for (const c of HOME_CUISINES) assert.ok(count(c) >= 4, `${c}: ${count(c)}`);
});

test('every cuisine tag on a dish is one a person can pick', () => {
  for (const t of SAMPLE_MEAL_TEMPLATES) if (t.cuisine) assert.ok((HOME_CUISINES as readonly string[]).includes(t.cuisine), `${t.name}: ${t.cuisine}`);
});

test('the database gets every cuisine tag: new dishes carry it, older ones are tagged by the migration', () => {
  const dir = 'supabase/migrations';
  const tagSql = fs.readFileSync(path.join(dir, '20261204001100_home_cuisines.sql'), 'utf8');
  const newSql = fs.readFileSync(path.join(dir, '20261204001200_home_cuisine_dishes.sql'), 'utf8');
  assert.match(tagSql, /add column if not exists cuisine/);
  assert.match(tagSql, /home_cuisines text\[\]/);
  assert.match(tagSql, /include_home_cuisines boolean/);
  for (const [i, r] of recipes.entries()) {
    if (!r.cuisine) continue;
    assert.ok((i < 60 ? tagSql : newSql).includes(`"cuisine":"${r.cuisine}"`), r.name);
  }
});

test('the app never says "tribe"', () => {
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : /\.(tsx|ts)$/.test(e.name) ? [path.join(d, e.name)] : []);
  for (const f of walk('src')) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /tribe/i, f);
});

test('cuisines count only when the toggle is on and something is picked', () => {
  assert.deepEqual(preferredCuisines({ homeCuisines: ['Hausa'], includeHomeCuisines: false }), []);
  assert.deepEqual(preferredCuisines({ homeCuisines: [], includeHomeCuisines: true }), []);
  assert.deepEqual(preferredCuisines({ homeCuisines: ['Hausa', 'Nope'], includeHomeCuisines: true }), ['Hausa']);
  assert.deepEqual(preferredCuisines(null), []);
});

const base: PlannerInput = {
  userId: 'u', totalBudget: 150000, durationDays: 30, selectedDays: dayLabelsFor(30), householdAdults: 2,
  householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph', marketName: 'Mile 1 / Creek Road Market',
  dietType: 'none', allergies: [], dislikes: [], pantryItems: [], includeLogisticsBuffer: true,
};
const share = (r: ReturnType<typeof generatePlan>, cuisine: string) => {
  const by = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t.cuisine]));
  return r.meals.filter((m) => by.get(m.name) === cuisine).length / r.meals.length;
};

test('with the toggle on, plans lean towards the chosen cuisine and stay in budget', () => {
  for (const cuisine of ['Hausa', 'Igbo', 'Yoruba']) {
    const off = generatePlan(base, undefined, 'p');
    const on = generatePlan({ ...base, preferCuisines: [cuisine] }, undefined, 'p');
    assert.ok(share(on, cuisine) >= share(off, cuisine) + 0.15, `${cuisine}: ${share(off, cuisine)} → ${share(on, cuisine)}`);
    assert.ok(share(on, cuisine) >= 0.2, `${cuisine}: ${share(on, cuisine)}`);
    assert.ok(on.plan.estimatedMaxTotal <= base.totalBudget);
    assert.equal(on.meals.length, 90);
  }
});

test('cuisine plans still rotate: no dish more than 3 times in a week, several different dishes each meal time', () => {
  const r = generatePlan({ ...base, preferCuisines: ['Hausa', 'Igbo'] }, undefined, 'p');
  for (const p of ['Breakfast', 'Lunch', 'Dinner'] as const) {
    const ms = r.meals.filter((m) => m.period === p);
    assert.ok(new Set(ms.map((m) => m.name)).size >= 4, p);
    for (let start = 0; start < 24; start++) {
      const seen = new Map<string, number>();
      for (const m of ms) if (m.dayIndex >= start && m.dayIndex < start + 7) seen.set(m.name, (seen.get(m.name) || 0) + 1);
      assert.ok(Math.max(...seen.values()) <= 3, `${p} week ${start}`);
    }
  }
});

test('with no cuisine chosen, plans are exactly what they were', () => {
  const names = (r: ReturnType<typeof generatePlan>) => r.meals.map((m) => `${m.dayIndex}${m.period}${m.name}`);
  assert.deepEqual(names(generatePlan({ ...base, preferCuisines: [] }, undefined, 'p')), names(generatePlan(base, undefined, 'p')));
});

test('the diet still wins: a vegan household never gets a dish with meat or fish from its cuisine', () => {
  const r = generatePlan({ ...base, dietType: 'vegan', preferCuisines: ['Igbo'] }, undefined, 'p');
  const by = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
  for (const m of r.meals) assert.ok(by.get(m.name)!.dietTags.includes('vegan'), m.name);
});

test('the planner form starts from the profile choice, and onboarding/settings keep it', async () => {
  const { plannerSeedFromProfile } = await import('../src/lib/plannerSeed.ts');
  const { profileFormSeed } = await import('../src/lib/profileSeed.ts').then((m) => ({ profileFormSeed: (m as Record<string, unknown>).profileSeedFromProfile as (p: unknown) => { homeCuisines: string[]; includeHomeCuisines: boolean } }));
  const profile = { homeCuisines: ['Yoruba'], includeHomeCuisines: true } as never;
  assert.deepEqual(plannerSeedFromProfile(profile).preferCuisines, ['Yoruba']);
  assert.deepEqual(plannerSeedFromProfile({ homeCuisines: ['Yoruba'], includeHomeCuisines: false } as never).preferCuisines, []);
  assert.deepEqual(profileFormSeed(profile).homeCuisines, ['Yoruba']);
  assert.equal(profileFormSeed(profile).includeHomeCuisines, true);
  assert.equal(profileFormSeed(null).includeHomeCuisines, false);
});
