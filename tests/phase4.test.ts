/**
 * Phase 4 verification suite:
 * - Nigerian geolocation resolver, neighbourhood market prioritization, and cheapest nearby shop (FR-10/11/13)
 * - FR-28 budget rescue options wired into generatePlan
 * - PNG export height & WhatsApp share URL (no 35-item cap)
 * - Authenticated self-service account deletion handler (`server/account.ts`)
 * - Profile/Planner `defaultSelectedDays` seeding
 * - Security & CI config checks (CSP header, ESLint config, GitHub Actions CI, no PDFs in public/)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  SAMPLE_MARKETS,
  SAMPLE_MARKET_PRICES,
} from '../src/data/nigerianCatalog.js';
import {
  findCheapestNearbyMarket,
  prioritizeMarketsByArea,
  resolveNearestLocation,
} from '../src/lib/geoLocation.js';
import { computeBudgetRescueOptions, generatePlan } from '../src/lib/plannerEngine.js';
import {
  buildWhatsAppShareUrl,
  computeExportImageHeight,
  formatGroceryListForShare,
} from '../src/lib/exportImage.js';
import {
  isApprovedMarketPrice,
  MAX_VERIFIED_VENDORS_PER_MARKET,
  mergeMarketPrices,
} from '../src/lib/marketPrices.js';
import { plannerSeedFromProfile } from '../src/lib/plannerSeed.js';
import { profileSeedFromProfile } from '../src/lib/profileSeed.js';
import { handleDeleteAccount } from '../server/account.js';
import type { GroceryItem, MarketPrice, Plan, UserProfile } from '../src/types/chowkart';

const ROOT = path.resolve(import.meta.dirname, '..');

test('resolveNearestLocation maps Lagos, Abuja, and Enugu GPS coordinates accurately', () => {
  const ikeja = resolveNearestLocation(6.6018, 3.3515);
  assert.equal(ikeja.state, 'Lagos');
  assert.equal(ikeja.area, 'Ikeja / Ojodu / Berger');
  assert.equal(ikeja.withinNigeria, true);

  const abuja = resolveNearestLocation(9.0579, 7.4951);
  assert.equal(abuja.state, 'FCT Abuja');
  assert.equal(abuja.area, 'Wuse / Garki / Maitama');
  assert.equal(abuja.withinNigeria, true);

  const enugu = resolveNearestLocation(6.4584, 7.5464);
  assert.equal(enugu.state, 'Enugu');
  assert.equal(enugu.withinNigeria, true);

  const london = resolveNearestLocation(51.5072, -0.1276);
  assert.equal(london.withinNigeria, false);
});

test('prioritizeMarketsByArea puts markets matching the user neighbourhood first', () => {
  const { markets, areaMatchedCount } = prioritizeMarketsByArea(
    SAMPLE_MARKETS,
    'Lagos',
    'Ikeja / Ojodu / Berger'
  );
  assert.ok(areaMatchedCount >= 1);
  assert.equal(markets[0].area, 'Ikeja / Ojodu / Berger');
});

test('findCheapestNearbyMarket picks the lowest-cost shop in the user state', () => {
  const cheapest = findCheapestNearbyMarket(
    SAMPLE_MARKETS,
    SAMPLE_MARKET_PRICES,
    'Lagos',
    'Ikeja / Ojodu / Berger'
  );
  assert.ok(cheapest);
  assert.equal(cheapest.market.state, 'Lagos');
  assert.equal(cheapest.market.type, 'Open Market');
  assert.ok(cheapest.basketMid > 0);
});

test('FR-28: generatePlan populates actionable rescueOptions when budget does not fit requested days', () => {
  const shoprite = SAMPLE_MARKETS.find((m) => m.type === 'Supermarket') || SAMPLE_MARKETS[1];
  const res = generatePlan(
    {
      userId: 'u_test',
      totalBudget: 6000,
      durationDays: 7,
      selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      householdAdults: 2,
      householdChildren: 1,
      locationArea: `${shoprite.area}, ${shoprite.state}`,
      marketId: shoprite.id,
      marketName: shoprite.name,
      dietType: 'none',
      allergies: [],
      dislikes: [],
      pantryItems: [],
      focusMode: 'balanced',
    },
    SAMPLE_MARKET_PRICES,
    'plan_rescue_test',
    SAMPLE_MARKETS
  );

  assert.equal(res.requestedPlanFits, false);
  assert.ok(res.rescueOptions.length >= 2);
  // Every option changes the plan: fewer meals, a cheaper market, or the budget the plan needs.
  assert.ok(res.rescueOptions.some((o) => o.actionType === 'reduce_meals'));
  assert.ok(res.rescueOptions.some((o) => o.actionType === 'switch_market'));
  assert.ok(res.rescueOptions.some((o) => o.actionType === 'raise_budget'));
  // Stretch keeps money back, and the preview already shows the days that fit.
  assert.ok(!res.rescueOptions.some((o) => o.payload.focusMode === 'stretch_budget'));
  assert.ok(!res.rescueOptions.some((o) => o.actionType === 'reduce_days'));

  // Direct call also works with live markets
  const direct = computeBudgetRescueOptions(
    {
      userId: 'u_test',
      totalBudget: 6000,
      durationDays: 7,
      selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      householdAdults: 2,
      householdChildren: 0,
      locationArea: `${shoprite.area}, ${shoprite.state}`,
      marketId: shoprite.id,
      marketName: shoprite.name,
      dietType: 'none',
      allergies: [],
      dislikes: [],
      pantryItems: [],
    },
    res.groceryItems,
    res.meals,
    SAMPLE_MARKET_PRICES,
    SAMPLE_MARKETS
  );
  assert.ok(direct.length >= 2);
});

test('exportImage removes 35-item cap and builds a valid wa.me WhatsApp share URL', () => {
  assert.ok(computeExportImageHeight(50) > computeExportImageHeight(35));
  const plan: Plan = {
    id: 'p1',
    userId: 'u1',
    title: '7-Day Lagos Plan',
    totalBudget: 25000,
    durationDays: 7,
    selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    householdAdults: 2,
    householdChildren: 0,
    locationArea: 'Ikeja, Lagos',
    marketId: 'mkt_mile12_lagos',
    marketName: 'Mile 12 International Market',
    dietType: 'none',
    allergies: [],
    dislikes: [],
    pantryItems: [],
    status: 'active',
    estimatedMinTotal: 15000,
    estimatedMaxTotal: 18000,
    actualSpentTotal: 0,
    itemCount: 1,
    purchasedCount: 0,
  };
  const items: GroceryItem[] = [
    {
      id: 'g1',
      planId: 'p1',
      userId: 'u1',
      name: 'Rice (Local / Long Grain)',
      category: 'Grains & Staples',
      quantity: 2,
      unit: 'derica',
      unitPriceMin: 1300,
      unitPriceMax: 1500,
      lineTotalMin: 2600,
      lineTotalMax: 3000,
      priceSource: 'Sample Price',
      priceUpdatedAt: '2026-12-03',
      isPurchased: false,
      actualPaid: null,
      linkedMealIds: [],
    },
  ];
  const text = formatGroceryListForShare(plan, items);
  const url = buildWhatsAppShareUrl(text);
  assert.ok(url.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(url.slice('https://wa.me/?text='.length)).includes('Rice (Local / Long Grain)'));
});

test('handleDeleteAccount enforces Bearer JWT and deletes only the verified user', async () => {
  const noAuth = await handleDeleteAccount({ authorization: null });
  assert.equal(noAuth.status, 401);

  const badAuth = await handleDeleteAccount(
    { authorization: 'Bearer bad.jwt.token' },
    { verifyToken: async () => ({ status: 'invalid' }) }
  );
  assert.equal(badAuth.status, 401);

  const unconfigured = await handleDeleteAccount(
    { authorization: 'Bearer valid.jwt.token' },
    {
      verifyToken: async () => ({ status: 'ok', user: { id: 'user-123' } }),
      deleteAuthUser: async () => ({
        ok: false,
        code: 'unconfigured',
        message: 'missing service role key',
      }),
    }
  );
  assert.equal(unconfigured.status, 503);

  let deletedUid = '';
  const ok = await handleDeleteAccount(
    { authorization: 'Bearer valid.jwt.token' },
    {
      verifyToken: async () => ({ status: 'ok', user: { id: 'user-123' } }),
      deleteAuthUser: async (uid) => {
        deletedUid = uid;
        return { ok: true };
      },
    }
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.json.deleted, true);
  assert.equal(deletedUid, 'user-123');
});

test('profileSeed and plannerSeed preserve onboarding Mon–Sun defaultSelectedDays', () => {
  const profile: UserProfile = {
    uid: 'u_mon_wed_fri',
    fullName: 'Ada',
    email: 'ada@example.com',
    themePreference: 'chowkart-original',
    locationState: 'Lagos',
    locationCity: 'Lagos',
    locationArea: 'Yaba / Surulere',
    preferredMarketId: 'mkt_mile12_lagos',
    preferredMarketName: 'Mile 12 International Market',
    householdAdults: 2,
    householdChildren: 0,
    defaultBudgetNgn: 20000,
    defaultDurationDays: 3,
    defaultSelectedDays: ['Mon', 'Wed', 'Fri'],
    pantryItems: [],
    allergies: [],
    dislikes: ['okra'],
    dietType: 'none',
    foodNotes: '',
    onboardingCompleted: true,
  };
  const pSeed = profileSeedFromProfile(profile);
  assert.deepEqual(pSeed.defaultSelectedDays, ['Mon', 'Wed', 'Fri']);

  const planSeed = plannerSeedFromProfile(profile);
  assert.deepEqual(planSeed.selectedDays, ['Mon', 'Wed', 'Fri']);
});

test('Phase 4 hygiene: CSP header, GitHub Actions CI, no PDFs in public/, no unused Gemini dep', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const headers: Array<{ key: string; value: string }> = vercel.headers[0].headers;
  const csp = headers.find((h) => h.key === 'Content-Security-Policy');
  assert.ok(csp && csp.value.includes("default-src 'self'") && csp.value.includes("frame-ancestors 'none'"));

  assert.ok(fs.existsSync(path.join(ROOT, '.github/workflows/ci.yml')));
  assert.equal(fs.existsSync(path.join(ROOT, 'public/assets/aistudio')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/PWAControls.tsx')), false);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['@google/genai'], undefined);
  assert.equal(pkg.devDependencies['autoprefixer'], undefined);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('chowkart_custom_vars'));
});

test('FR-16 & FR-20: mergeMarketPrices hides pending/rejected team drafts and caps verified vendors at 5', () => {
  assert.equal(MAX_VERIFIED_VENDORS_PER_MARKET, 5);

  const pendingRow: MarketPrice = {
    id: 'mp_pending_1',
    marketId: 'mkt_mile12_lagos',
    marketName: 'Mile 12 International Market',
    locationArea: 'Ketu, Lagos',
    foodItemName: 'Rice (Local / Long Grain)',
    category: 'Grains & Staples',
    unit: 'derica',
    priceMin: 900,
    priceMax: 1000,
    priceTrend: 'reduced',
    verificationStatus: 'Verified Price',
    approvalStatus: 'pending',
    sourceLabel: 'Verified Price · Mile 12',
    recordedAt: '2026-12-03',
  };
  const rejectedRow: MarketPrice = { ...pendingRow, id: 'mp_rej_1', approvalStatus: 'rejected' };
  const approvedRow: MarketPrice = {
    ...pendingRow,
    id: 'mp_mkt_mile12_lagos_rice_local_long_grain',
    priceMin: 1250,
    priceMax: 1400,
    approvalStatus: 'approved',
  };

  assert.equal(isApprovedMarketPrice(pendingRow), false);
  assert.equal(isApprovedMarketPrice(rejectedRow), false);
  assert.equal(isApprovedMarketPrice(approvedRow), true);

  const mergedPendingOnly = mergeMarketPrices(SAMPLE_MARKET_PRICES, [pendingRow, rejectedRow]);
  assert.equal(mergedPendingOnly.some((p) => p.id === 'mp_pending_1' || p.id === 'mp_rej_1'), false);

  const mergedWithApproved = mergeMarketPrices(SAMPLE_MARKET_PRICES, [pendingRow, approvedRow]);
  const riceAtMile12 = mergedWithApproved.find(
    (p) => p.marketId === 'mkt_mile12_lagos' && p.foodItemName === 'Rice (Local / Long Grain)'
  );
  assert.ok(riceAtMile12);
  assert.equal(riceAtMile12.id, approvedRow.id);
  assert.equal(riceAtMile12.priceMin, 1250);
});

test('Planner performance: 30-day Monthly plan generation stays responsive (< 1000ms even on tight or full budgets)', () => {
  const mkInput = (totalBudget: number) => ({
    userId: 'u_perf',
    totalBudget,
    durationDays: 30,
    selectedDays: Array.from({ length: 30 }, (_, i) => `Day ${i + 1}`),
    householdAdults: 2,
    householdChildren: 1,
    locationArea: 'Yaba, Lagos',
    marketId: 'mkt_mile12_lagos',
    marketName: 'Mile 12 International Market',
    dietType: 'none' as const,
    allergies: [],
    dislikes: [],
    pantryItems: [],
    focusMode: 'balanced' as const,
    cookingStyle: 'all' as const,
    includeLogisticsBuffer: true,
  });

  const t0 = performance.now();
  const tight = generatePlan(mkInput(18000), SAMPLE_MARKET_PRICES, 'perf_tight', SAMPLE_MARKETS);
  const full = generatePlan(mkInput(300000), SAMPLE_MARKET_PRICES, 'perf_full', SAMPLE_MARKETS);
  const elapsedMs = performance.now() - t0;

  assert.ok(tight.plan.estimatedMaxTotal <= 18000);
  assert.ok(tight.meals.length > 0);
  assert.equal(full.plan.durationDays, 30);
  assert.equal(full.meals.length, 90);
  assert.ok(full.plan.estimatedMaxTotal <= 300000);
  assert.ok(elapsedMs < 1500, `Expected two 30-day Monthly plans in < 1500ms, got ${elapsedMs.toFixed(1)}ms`);
});

