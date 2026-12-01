// Run: npm run test:plannerseed
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  nextPlannerSeed,
  PLANNER_FALLBACK,
  plannerSeedFromProfile,
  type PlannerSeed,
} from '../src/lib/plannerSeed.ts';
import type { UserProfile } from '../src/types/chowkart.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PROFILE: UserProfile = {
  uid: 'guest',
  fullName: 'Guest Preview',
  email: '',
  themePreference: 'chowkart-original',
  locationState: 'Oyo',
  locationCity: 'Ibadan',
  locationArea: 'Bodija',
  preferredMarketId: 'mkt_bodija_ibadan',
  preferredMarketName: 'Bodija Market',
  householdAdults: 2,
  householdChildren: 2,
  defaultBudgetNgn: 45000,
  defaultDurationDays: 14,
  pantryItems: ['Garri'],
  allergies: ['Peanuts'],
  dislikes: ['Okra'],
  dietType: 'halal',
  foodNotes: '',
  onboardingCompleted: true,
};

test('(a) a profile that is available straight away (guest) seeds the form, not the defaults', () => {
  const seed = nextPlannerSeed(null, { profile: PROFILE, profileLoading: false });
  assert.ok(seed);
  assert.equal(seed.adults, 2);
  assert.equal(seed.children, 2);
  assert.equal(seed.budgetNgn, 45000);
  assert.equal(seed.days, 14);
  assert.equal(seed.state, 'Oyo');
  assert.equal(seed.area, 'Bodija');
  assert.equal(seed.marketId, 'mkt_bodija_ibadan');
  assert.equal(seed.dietType, 'halal');
  assert.deepEqual(seed.allergies, ['Peanuts']);
  assert.deepEqual(seed.dislikes, ['Okra']);
  assert.deepEqual(seed.pantryItems, ['Garri']);
});

test('(b) a profile that arrives later: nothing is seeded while loading, then it seeds once from the profile', () => {
  // First render: AuthProvider has no profile yet and is still loading.
  let seed: PlannerSeed | null = nextPlannerSeed(null, { profile: null, profileLoading: true });
  assert.equal(seed, null, 'must not seed (and so must not render the form) before the profile is ready');
  // Still loading on a re-render.
  seed = nextPlannerSeed(seed, { profile: null, profileLoading: true });
  assert.equal(seed, null);
  // Profile arrives and loading ends.
  seed = nextPlannerSeed(seed, { profile: PROFILE, profileLoading: false });
  assert.ok(seed);
  assert.equal(seed.adults, 2);
  assert.equal(seed.budgetNgn, 45000);
});

test('(c) once seeded, a later profile update never replaces the seed (so typing is never overwritten)', () => {
  const first = nextPlannerSeed(null, { profile: PROFILE, profileLoading: false });
  assert.ok(first);
  const updated: UserProfile = { ...PROFILE, householdAdults: 5, householdChildren: 0, defaultBudgetNgn: 99000 };
  const afterUpdate = nextPlannerSeed(first, { profile: updated, profileLoading: false });
  assert.equal(afterUpdate, first, 'same seed object is returned');
  assert.equal(afterUpdate?.adults, 2);
  assert.equal(afterUpdate?.budgetNgn, 45000);
  // A reload of the profile in the background does not unseed either.
  const duringReload = nextPlannerSeed(first, { profile: null, profileLoading: true });
  assert.equal(duringReload, first);
});

test('(d) the built-in defaults are never the initial state when a profile exists', () => {
  // Every render order that can occur around a profile: none of them yields the fallback seed.
  const renders: Array<{ profile: UserProfile | null; profileLoading: boolean }> = [
    { profile: null, profileLoading: true },
    { profile: null, profileLoading: true },
    { profile: PROFILE, profileLoading: false },
    { profile: PROFILE, profileLoading: false },
  ];
  let seed: PlannerSeed | null = null;
  const shown: PlannerSeed[] = [];
  for (const r of renders) {
    seed = nextPlannerSeed(seed, r);
    if (seed) shown.push(seed);
  }
  assert.ok(shown.length > 0);
  for (const s of shown) {
    assert.notEqual(s.adults, PLANNER_FALLBACK.adults);
    assert.notEqual(s.budgetNgn, PLANNER_FALLBACK.budgetNgn);
  }
});

test('with no profile after loading finishes, the form falls back to the defaults', () => {
  const seed = nextPlannerSeed(null, { profile: null, profileLoading: false });
  assert.deepEqual(seed, plannerSeedFromProfile(null));
  assert.equal(seed?.adults, 1);
  assert.equal(seed?.children, 0);
  assert.equal(seed?.budgetNgn, 18000);
  assert.equal(seed?.days, 7);
  assert.equal(seed?.state, 'Lagos');
});

test('out-of-range saved days are clamped to 1-31 and zero values fall back', () => {
  assert.equal(plannerSeedFromProfile({ ...PROFILE, defaultDurationDays: 90 }).days, 31);
  assert.equal(plannerSeedFromProfile({ ...PROFILE, defaultDurationDays: 0 }).days, 7);
  assert.equal(plannerSeedFromProfile({ ...PROFILE, householdAdults: 0 }).adults, 1);
});

test('PlannerPage wires the seed in: the form reads only the seed, and the page waits on the profile', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/PlannerPage.tsx'), 'utf8');
  const formStart = src.indexOf('const PlannerForm');
  assert.ok(formStart > 0, 'PlannerForm component exists');
  const wrapper = src.slice(0, formStart);
  const form = src.slice(formStart);
  assert.match(wrapper, /nextPlannerSeed\(/);
  assert.match(wrapper, /profileLoading/);
  assert.doesNotMatch(form, /\bprofile\b/, 'the form must not read the live profile (it would capture defaults)');
  assert.match(form, /seed\.adults/);
  assert.match(form, /seed\.budgetNgn/);
  assert.match(form, /seed\.children/);
});
