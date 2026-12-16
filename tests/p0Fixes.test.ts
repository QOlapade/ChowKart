// Run: npm run test:p0
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MARKET_ID, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.js';
import { annotateStockPantry } from '../src/lib/listFirst.js';
import { nextPlannerSeed } from '../src/lib/plannerSeed.js';
import { generatePlan } from '../src/lib/plannerEngine.js';
import { resolveProfileSeedState, type ProfileFormSeed } from '../src/lib/profileSeed.js';
import type { UserProfile } from '../src/types/chowkart';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const USER_A_PROFILE: UserProfile = {
  uid: 'user-a',
  fullName: 'Amina Bello',
  email: 'amina@example.com',
  themePreference: 'chowkart-original',
  locationState: 'FCT Abuja',
  locationCity: 'Abuja',
  locationArea: 'Wuse II',
  preferredMarketId: 'mkt_wuse_abuja',
  preferredMarketName: 'Wuse Market',
  householdAdults: 3,
  householdChildren: 1,
  defaultBudgetNgn: 35000,
  defaultDurationDays: 5,
  pantryItems: ['Red Palm Oil (75cl Bottle)'],
  allergies: ['fish'],
  dislikes: ['okro'],
  dietType: 'halal',
  foodNotes: '',
  onboardingCompleted: true,
};

const USER_B_PROFILE: UserProfile = {
  ...USER_A_PROFILE,
  uid: 'user-b',
  fullName: 'Chidi Okafor',
  email: 'chidi@example.com',
  householdAdults: 1,
  householdChildren: 0,
  defaultBudgetNgn: 12000,
  allergies: ['nuts'],
  onboardingCompleted: false,
};

// ── P0.3: Kitchen stock during plan search & meal sync ──────────────────────

test('P0.3: kitchen stock enables a full 5-day 3-meal plan on a tight budget instead of truncating', () => {
  const baseInput = {
    userId: 'u-stock',
    // The selected market's current upper price estimates put this stock-covered
    // basket at roughly ₦8,750. ₦3,500 was based on an obsolete market fixture.
    totalBudget: 9000,
    durationDays: 5,
    selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    householdAdults: 1,
    householdChildren: 0,
    locationArea: 'Ikeja',
    marketId: DEFAULT_MARKET_ID,
    marketName: 'Mile 12 International Market',
    dietType: 'none' as const,
    allergies: [],
    dislikes: [],
    pantryItems: ['Seasoning Cubes & Salt Pack'],
    includeLogisticsBuffer: false,
  };

  // Without stock, the same ₦9,000 budget cannot cover 5 full balanced days.
  const withoutStock = generatePlan({ ...baseInput, stockOnHand: {} }, undefined, 'p-nostock');
  assert.equal(withoutStock.requestedPlanFits, false);
  assert.ok(withoutStock.minimumBudgetNeeded > baseInput.totalBudget);

  // With core staples already in kitchen stock, the full 5-day 3-meal balanced plan fits!
  const withStock = generatePlan(
    {
      ...baseInput,
      stockOnHand: {
        'Rice (Local / Long Grain)': 5,
        'Honey Beans (Oloyin)': 5,
        'Garri (Ijebu / Yellow)': 5,
        'Fresh Tomatoes': 3,
        'Tatashe & Rodo (Pepper Mix)': 5,
        'Red Onions': 5,
        'Red Palm Oil (75cl Bottle)': 2,
        'Groundnut / Vegetable Oil (75cl)': 2,
        'Eggs (Fresh Poultry)': 24,
        'Ugu (Fluted Pumpkin Leaves)': 4,
        'Ripe Plantain': 3,
        'Titus / Mackerel Fish': 2,
        'Beef (With Bone)': 1,
        'Tomato Paste (70g Sachet)': 6,
      },
    },
    undefined,
    'p-stock'
  );

  // Stock stretches the same money over more days of varied meals (Quadri: "i might have somethings
  // in my house, that makes my money enough").
  assert.equal(withStock.plan.durationDays, 5, `${withStock.plan.durationDays} days; fits=${withStock.requestedPlanFits}; min=${withStock.minimumBudgetNeeded}; meals=${withStock.meals.map((m) => m.name).join(' | ')}`);
  assert.equal(withStock.requestedPlanFits, true);
  assert.ok(withStock.plan.estimatedMaxTotal <= baseInput.totalBudget);
  assert.ok(withStock.plan.durationDays > withoutStock.plan.durationDays);
});

test('P0.3: 100%-stock-covered plan (₦0 needed) marks requestedPlanFits true with no contradictory message', () => {
  const fullStock: Record<string, number> = {
    'Rice (Local / Long Grain)': 10,
    'Honey Beans (Oloyin)': 10,
    'Garri (Ijebu / Yellow)': 10,
    'Yam (Medium Tuber)': 10,
    'Ripe Plantain': 10,
    'Spaghetti (500g Pack)': 10,
    'Semovita / Wheat Flour (1kg)': 10,
    'Instant Noodles (Super Pack)': 20,
    'Agege / Sliced Bread (Loaf)': 10,
    'Ogi / Akamu (Fresh Pap Wrap)': 10,
    'Fresh Tomatoes': 10,
    'Tatashe & Rodo (Pepper Mix)': 10,
    'Red Onions': 10,
    'Ugu (Fluted Pumpkin Leaves)': 10,
    'Fresh Okro': 10,
    'Egusi (Ground Melon Seeds)': 10,
    'Red Palm Oil (75cl Bottle)': 5,
    'Groundnut / Vegetable Oil (75cl)': 5,
    'Eggs (Fresh Poultry)': 30,
    'Titus / Mackerel Fish': 10,
    'Panla / Hake Fish (Budget)': 10,
    'Chicken (Frozen Cuts)': 5,
    'Ground Crayfish': 10,
    'Seasoning Cubes & Salt Pack': 10,
    'Tomato Paste (70g Sachet)': 10,
    'Roasted Groundnut & Milk Sachet': 10,
    'Sweet Oranges': 10,
    'Watermelon Slice': 10,
  };

  const res = generatePlan(
    {
      userId: 'u-full',
      totalBudget: 2000,
      durationDays: 3,
      selectedDays: ['Mon', 'Tue', 'Wed'],
      householdAdults: 1,
      householdChildren: 0,
      locationArea: 'Ikeja',
      marketId: DEFAULT_MARKET_ID,
      marketName: 'Mile 12 International Market',
      dietType: 'none',
      allergies: [],
      dislikes: [],
      pantryItems: [],
      stockOnHand: fullStock,
      includeLogisticsBuffer: false,
    },
    undefined,
    'p-zero'
  );

  // Stock covers the staples; the small budget left goes on meat (Quadri, 5 Dec: stock savings go back into the plan).
  assert.ok(res.minimumBudgetNeeded <= 2000);
  assert.equal(res.requestedPlanFits, true);
  assert.equal(res.budgetMessage, null);
  assert.ok(res.plan.estimatedMaxTotal <= 2000);
  assert.equal(res.meals.length, 9);
});

test('P0.3: listFirst.ts searches with real stockOnHand and PlanContext passes stockOnHand into syncMealsAndGroceries and regenerateDayMeals', () => {
  const listFirstSrc = fs.readFileSync(path.join(ROOT, 'src/lib/listFirst.ts'), 'utf8');
  assert.match(listFirstSrc, /const hitWithStock = firstFittingMatch\(\s*ctx,\s*band,\s*requestedDays,\s*hasStock,/);
  assert.doesNotMatch(listFirstSrc, /const selectionInput/);

  const planCtxSrc = fs.readFileSync(path.join(ROOT, 'src/context/PlanContext.tsx'), 'utf8');
  const syncIdx = planCtxSrc.indexOf('const syncMealsAndGroceries');
  const replaceIdx = planCtxSrc.indexOf('const replacePlannedMeal');
  const syncBlock = planCtxSrc.slice(syncIdx, replaceIdx);
  assert.match(syncBlock, /plannerStock\(plan\.id\)/);
  assert.match(syncBlock, /annotateStockPantry\(/);
  assert.match(syncBlock, /stockOnHand/);

  const regenIdx = planCtxSrc.indexOf('const regenerateDayMeals');
  const regenEntireIdx = planCtxSrc.indexOf('const regenerateEntirePlan');
  const regenBlock = planCtxSrc.slice(regenIdx, regenEntireIdx);
  assert.match(regenBlock, /\.\.\.plannerStock\(\)/);

  // Verify annotateStockPantry marks stock-covered ingredients as pantryIngredients
  const template = SAMPLE_MEAL_TEMPLATES[0];
  const sampleMeal = {
    id: 'm1',
    planId: 'p1',
    userId: 'u1',
    dayIndex: 0,
    dayLabel: 'Mon',
    period: 'Lunch' as const,
    name: template.name,
    servings: 1,
    ingredients: template.ingredients.map((i) => i.itemName),
    neededIngredients: template.ingredients.map((i) => i.itemName),
    pantryIngredients: [] as string[],
    cookingSteps: template.cookingSteps,
    estimatedCostMin: 1000,
    estimatedCostMax: 1500,
    dietTags: template.dietTags,
    allergenTags: template.allergenTags,
    tags: [],
  };
  annotateStockPantry(
    [sampleMeal],
    new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t])),
    [],
    { 'Rice (Local / Long Grain)': 5 },
    DEFAULT_MARKET_ID,
    []
  );
  assert.ok(sampleMeal.pantryIngredients.includes('Rice (Local / Long Grain)'));
  assert.ok(!sampleMeal.neededIngredients.includes('Rice (Local / Long Grain)'));
});

// ── P0.4: Profile async load race, form seeding gates & onboarding guard ────

test('P0.4: resolveProfileSeedState blocks defaults while loading, prevents overwrite on fetch error, and re-seeds on account switch', () => {
  // 1. While profile is loading, never return a seed.
  const loading = resolveProfileSeedState(null, {
    profile: null,
    profileLoading: true,
    expectedUid: 'user-a',
    allowFallbackWithoutProfile: false,
  });
  assert.equal(loading.status, 'loading');
  assert.equal(loading.seed, null);

  // 2. If signed-in profile fetch failed (profileLoading=false, profile=null), return error — NOT blank defaults!
  const errored = resolveProfileSeedState(null, {
    profile: null,
    profileLoading: false,
    expectedUid: 'user-a',
    allowFallbackWithoutProfile: false,
  });
  assert.equal(errored.status, 'error');
  assert.equal(errored.seed, null);

  // 3. Once User A profile loads, capture seed cleanly.
  const readyA = resolveProfileSeedState(null, {
    profile: USER_A_PROFILE,
    profileLoading: false,
    expectedUid: 'user-a',
    allowFallbackWithoutProfile: false,
  });
  assert.equal(readyA.status, 'ready');
  assert.equal(readyA.seed?.fullName, 'Amina Bello');
  assert.equal(readyA.seed?.defaultBudgetNgn, 35000);
  assert.deepEqual(readyA.seed?.allergies, ['fish']);

  // 4. Background profile update for SAME account does not clobber captured seed.
  const sameAfterBgUpdate = resolveProfileSeedState(readyA.seed, {
    profile: { ...USER_A_PROFILE, fullName: 'Changed Externally' },
    profileLoading: false,
    expectedUid: 'user-a',
    allowFallbackWithoutProfile: false,
  });
  assert.equal(sameAfterBgUpdate.status, 'ready');
  assert.equal(sameAfterBgUpdate.seed, readyA.seed);

  // 5. Switching to User B discards User A's seed, waits during load, then seeds User B.
  const switching = resolveProfileSeedState(readyA.seed as ProfileFormSeed, {
    profile: null,
    profileLoading: true,
    expectedUid: 'user-b',
    allowFallbackWithoutProfile: false,
  });
  assert.equal(switching.status, 'loading');
  assert.equal(switching.seed, null);

  const readyB = resolveProfileSeedState(null, {
    profile: USER_B_PROFILE,
    profileLoading: false,
    expectedUid: 'user-b',
    allowFallbackWithoutProfile: false,
  });
  assert.equal(readyB.status, 'ready');
  assert.equal(readyB.seed?.fullName, 'Chidi Okafor');
  assert.deepEqual(readyB.seed?.allergies, ['nuts']);
});

test('P0.4: nextPlannerSeed resets stale seed on account switch instead of locking onto fallback or previous account', () => {
  const seedA = nextPlannerSeed(null, {
    profile: USER_A_PROFILE,
    profileLoading: false,
    expectedUid: 'user-a',
  });
  assert.equal(seedA?.budgetNgn, 35000);

  // Switch to user-b while loading -> must return null (not stay stuck on user-a!)
  const duringSwitch = nextPlannerSeed(seedA, {
    profile: null,
    profileLoading: true,
    expectedUid: 'user-b',
  });
  assert.equal(duringSwitch, null);

  const seedB = nextPlannerSeed(duringSwitch, {
    profile: USER_B_PROFILE,
    profileLoading: false,
    expectedUid: 'user-b',
  });
  assert.equal(seedB?.budgetNgn, 12000);
  assert.equal(seedB?.uid, 'user-b');
});

test('P0.4: ProfileSettingsPage, OnboardingPage, App, AuthPages, and AuthContext enforce async load & onboarding guards', () => {
  const profilePageSrc = fs.readFileSync(path.join(ROOT, 'src/pages/ProfileSettingsPage.tsx'), 'utf8');
  assert.match(profilePageSrc, /resolveProfileSeedState\(/);
  assert.match(profilePageSrc, /key=\{state\.seed\.uid\}/);
  const profileFormIdx = profilePageSrc.indexOf('const ProfileSettingsForm');
  assert.ok(profileFormIdx > 0);
  assert.doesNotMatch(profilePageSrc.slice(profileFormIdx), /useState\(profile\?/);

  const onboardingSrc = fs.readFileSync(path.join(ROOT, 'src/pages/OnboardingPage.tsx'), 'utf8');
  assert.match(onboardingSrc, /resolveProfileSeedState\(/);
  assert.match(onboardingSrc, /key=\{state\.seed\.uid\}/);
  const onboardingFormIdx = onboardingSrc.indexOf('const OnboardingForm');
  assert.ok(onboardingFormIdx > 0);
  assert.doesNotMatch(onboardingSrc.slice(onboardingFormIdx), /useState\(profile\?/);

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const protectedStart = appSrc.indexOf('const ProtectedRoute');
  const onboardingStart = appSrc.indexOf('const OnboardingRoute');
  const marketsStart = appSrc.indexOf('const MarketsRoute');
  const protectedBlock = appSrc.slice(protectedStart, onboardingStart);
  const onboardingBlock = appSrc.slice(onboardingStart, marketsStart);
  assert.match(protectedBlock, /if \(user && profileLoading\) return <FullScreenLoader \/>/);
  assert.match(protectedBlock, /if \(user && profile && !profile\.onboardingCompleted\)/);
  assert.match(onboardingBlock, /if \(user && profileLoading && !profile\) return <FullScreenLoader \/>/);

  const authPagesSrc = fs.readFileSync(path.join(ROOT, 'src/pages/AuthPages.tsx'), 'utf8');
  assert.doesNotMatch(authPagesSrc, /navigate\(['"]\/home['"]\)/);
  assert.match(authPagesSrc, /navigate\(['"]\/['"],\s*\{\s*replace:\s*true\s*\}\)/);

  const authCtxSrc = fs.readFileSync(path.join(ROOT, 'src/context/AuthContext.tsx'), 'utf8');
  assert.match(authCtxSrc, /if \(profileLoading \|\| !profile \|\| profile\.uid !== user\.uid\)/);
});

// ── P0.5: npm start boots cleanly & dotenv loads before hoisted ESM imports ─

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

test('P0.5: server.ts imports ./server/loadEnv.js FIRST before any sibling ESM imports', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  const firstImport = serverSrc.trimStart().split('\n')[0].trim();
  assert.equal(firstImport, "import './server/loadEnv.js';");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  assert.equal(pkg.scripts.start, 'tsx server.ts');
  assert.ok(pkg.scripts['build:server']?.includes('esbuild server.ts'));
});

test('P0.5: npm start boots cleanly without ERR_MODULE_NOT_FOUND and serves /api/health', async () => {
  const port = await getFreePort();
  const child = spawn('npm', ['start'], {
    cwd: ROOT,
    detached: true,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      ANTHROPIC_MODEL: 'claude-sonnet-5-5-test-boot',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (d) => {
    stdout += d.toString();
  });
  child.stderr?.on('data', (d) => {
    stderr += d.toString();
  });

  const killTree = (signal: NodeJS.Signals) => {
    if (!child.pid) return;
    try {
      process.kill(-child.pid, signal);
    } catch {
      try {
        child.kill(signal);
      } catch {
        // already exited
      }
    }
  };

  try {
    // Poll /api/health until ready (up to 10s)
    const deadline = Date.now() + 10000;
    let healthJson: Record<string, unknown> | null = null;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        assert.fail(`npm start exited early (${child.exitCode}):\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) {
          healthJson = (await res.json()) as Record<string, unknown>;
          break;
        }
      } catch {
        // Server still binding
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    assert.ok(healthJson, `Timed out waiting for npm start on port ${port}.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'chowkart-api');
    assert.equal(healthJson.chowieModel, 'claude-sonnet-5-5-test-boot');
  } finally {
    killTree('SIGTERM');
    await new Promise<void>((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        killTree('SIGKILL');
        resolve();
      }, 1500);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    child.stdout?.destroy();
    child.stderr?.destroy();
  }
});
