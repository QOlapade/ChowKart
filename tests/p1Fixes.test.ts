import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyPendingActionsToItems,
  coalescePendingAction,
  normalizePurchasePaid,
} from '../src/lib/offlineSync';
import {
  buildChowieSendPlan,
  consumeLocalThreadSkip,
} from '../src/lib/chowieChatHelpers';
import { FIGURE_LIMITS, filterFigureText } from '../src/lib/figureInput';
import { generatePlan } from '../src/lib/plannerEngine';
import { SAMPLE_MARKETS, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog';
import type { ChowieMessage, GroceryItem } from '../src/types/chowkart';
import type { PendingMarketAction } from '../src/lib/offlineDb';

const MKT = 'mkt_mile12_lagos';

function makeItem(overrides: Partial<GroceryItem> = {}): GroceryItem {
  return {
    id: 'gi_1',
    planId: 'plan_1',
    userId: 'user_1',
    name: 'Rice (Local / Long Grain)',
    category: 'Grains & Staples',
    quantity: 2,
    unit: 'derica',
    unitPriceMin: 1400,
    unitPriceMax: 1700,
    lineTotalMin: 2800,
    lineTotalMax: 3400,
    priceSource: 'Sample Price',
    priceUpdatedAt: '2026-12-03',
    isPurchased: false,
    actualPaid: null,
    linkedMealIds: ['m1'],
    isCustom: false,
    ...overrides,
  };
}

test('#13A: unchecking a purchased item always clears actualPaid', () => {
  assert.equal(normalizePurchasePaid(false, 1500, 1500), null);
  assert.equal(normalizePurchasePaid(false, undefined, 1500), null);
  assert.equal(normalizePurchasePaid(true, 1600, 1500), 1600);
  assert.equal(normalizePurchasePaid(true, undefined, 1500), 1500);
  assert.equal(normalizePurchasePaid(true, null, 1500), null);

  const grocerySrc = fs.readFileSync(path.resolve('src/pages/GroceryListPage.tsx'), 'utf8');
  assert.doesNotMatch(
    grocerySrc,
    /toggleMarketPurchase\(item\.id,\s*!item\.isPurchased,\s*item\.actualPaid\)/
  );
});

test('#13B & #13C: offline edit coalescing and server-overlay merge prevent stale overwrite', () => {
  const edited = makeItem({ id: 'gi_1', quantity: 3, lineTotalMin: 4200, lineTotalMax: 5100 });
  const custom = makeItem({ id: 'gi_custom_1', name: 'Crayfish', isCustom: true });

  // Coalescing: offline edit + offline toggle keeps op='upsert_item' with updated purchase state
  const queuedEdit: PendingMarketAction = {
    id: 'plan_1_gi_1',
    userId: 'user_1',
    planId: 'plan_1',
    itemId: 'gi_1',
    op: 'upsert_item',
    isPurchased: false,
    actualPaid: null,
    item: edited,
    queuedAt: '2026-12-03T10:00:00.000Z',
  };
  const queuedToggle: PendingMarketAction = {
    id: 'plan_1_gi_1',
    userId: 'user_1',
    planId: 'plan_1',
    itemId: 'gi_1',
    op: 'toggle_purchase',
    isPurchased: true,
    actualPaid: 4500,
    queuedAt: '2026-12-03T10:01:00.000Z',
  };
  const coalesced = coalescePendingAction(queuedEdit, queuedToggle);
  assert.equal(coalesced.op, 'upsert_item');
  assert.equal(coalesced.item?.quantity, 3);
  assert.equal(coalesced.item?.isPurchased, true);
  assert.equal(coalesced.item?.actualPaid, 4500);

  // Overlay pending actions on top of stale server rows
  const serverItems = [
    makeItem({ id: 'gi_1', quantity: 2, isPurchased: false, actualPaid: null }),
    makeItem({ id: 'gi_2', name: 'Red Onions' }),
  ];
  const pending: PendingMarketAction[] = [
    coalesced,
    {
      id: 'plan_1_gi_2',
      userId: 'user_1',
      planId: 'plan_1',
      itemId: 'gi_2',
      op: 'delete_item',
      isPurchased: false,
      actualPaid: null,
      queuedAt: '2026-12-03T10:02:00.000Z',
    },
    {
      id: 'plan_1_gi_custom_1',
      userId: 'user_1',
      planId: 'plan_1',
      itemId: 'gi_custom_1',
      op: 'upsert_item',
      isPurchased: false,
      actualPaid: null,
      item: custom,
      queuedAt: '2026-12-03T10:03:00.000Z',
    },
    // Different plan's pending action must be ignored
    {
      id: 'plan_2_gi_1',
      userId: 'user_1',
      planId: 'plan_2',
      itemId: 'gi_1',
      op: 'delete_item',
      isPurchased: false,
      actualPaid: null,
      queuedAt: '2026-12-03T10:04:00.000Z',
    },
  ];

  const merged = applyPendingActionsToItems(serverItems, pending, 'plan_1');
  assert.equal(merged.length, 2);
  assert.equal(merged.find((i) => i.id === 'gi_1')?.quantity, 3);
  assert.equal(merged.find((i) => i.id === 'gi_1')?.isPurchased, true);
  assert.equal(merged.find((i) => i.id === 'gi_1')?.actualPaid, 4500);
  assert.equal(merged.find((i) => i.id === 'gi_2'), undefined);
  assert.equal(merged.find((i) => i.id === 'gi_custom_1')?.name, 'Crayfish');
});

test('#16A: consumeLocalThreadSkip clears one-shot guard so re-opening newly created thread fetches messages', () => {
  // Right after local thread creation: skip initial refetch AND clear guard
  const first = consumeLocalThreadSkip('thr_1', 'thr_1');
  assert.equal(first.skipFetch, true);
  assert.equal(first.nextLocalThreadId, null);

  // User clicks "New chat" (activeThreadId = null)
  const newChat = consumeLocalThreadSkip(first.nextLocalThreadId, null);
  assert.equal(newChat.skipFetch, true);
  assert.equal(newChat.nextLocalThreadId, null);

  // User clicks "thr_1" in Past Conversations: MUST fetch messages from DB
  const reopen = consumeLocalThreadSkip(newChat.nextLocalThreadId, 'thr_1');
  assert.equal(reopen.skipFetch, false);
  assert.equal(reopen.nextLocalThreadId, null);
});

test('#16B: buildChowieSendPlan prevents duplicate user messages on Retry after API failure', () => {
  const existingMsg: ChowieMessage = {
    id: 'msg_1_u',
    threadId: 'thr_1',
    userId: 'user_1',
    role: 'user',
    content: 'What can I cook with ₦3,000?',
  };

  // Retry after user message was already saved & appended
  const retryPlan = buildChowieSendPlan({
    content: 'What can I cook with ₦3,000?',
    messages: [existingMsg],
    activeThreadId: 'thr_1',
    failedTurn: {
      prompt: 'What can I cook with ₦3,000?',
      userMessageSaved: true,
      threadId: 'thr_1',
    },
    isRetry: true,
  });
  assert.equal(retryPlan.skipUserInsert, true);
  assert.equal(retryPlan.targetThreadId, 'thr_1');
  assert.equal(retryPlan.historyForApi.length, 1);
  assert.equal(retryPlan.nextMessageCountAfterAssistant, 2);

  // Retry when failure happened BEFORE user message was saved
  const retryUnsaved = buildChowieSendPlan({
    content: 'Hello Chowie',
    messages: [],
    activeThreadId: null,
    failedTurn: {
      prompt: 'Hello Chowie',
      userMessageSaved: false,
      threadId: null,
    },
    isRetry: true,
  });
  assert.equal(retryUnsaved.skipUserInsert, false);
  assert.equal(retryUnsaved.historyForApi.length, 1);
  assert.equal(retryUnsaved.nextMessageCountAfterAssistant, 2);
});

test('#17A: cookingStyle (quick / batch) and focusMode (stretch_budget) respect their planning targets', () => {
  const baseInput = {
    userId: 'u1',
    totalBudget: 65000,
    durationDays: 5,
    selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    householdAdults: 2,
    householdChildren: 0,
    locationArea: 'Yaba, Lagos',
    marketId: MKT,
    marketName: 'Mile 12 International Market',
    dietType: 'none' as const,
    allergies: [],
    dislikes: [],
    pantryItems: [],
  };

  const byName = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.name, t]));
  const balanced = generatePlan({ ...baseInput, focusMode: 'balanced', cookingStyle: 'all' }, undefined, 'p_bal');
  // Use the same plan seed so this comparison isolates focusMode rather than random tie-breaking.
  const stretched = generatePlan({ ...baseInput, focusMode: 'stretch_budget', cookingStyle: 'all' }, undefined, 'p_bal');
  const quick = generatePlan({ ...baseInput, focusMode: 'balanced', cookingStyle: 'quick' }, undefined, 'p_qck');
  const batch = generatePlan({ ...baseInput, focusMode: 'balanced', cookingStyle: 'batch' }, undefined, 'p_bat');

  assert.equal(balanced.plan.focusMode, 'balanced');
  assert.equal(stretched.plan.focusMode, 'stretch_budget');
  const stretchCeiling = baseInput.totalBudget * 0.8;
  assert.ok(
    stretched.plan.estimatedMaxTotal <= stretchCeiling,
    `stretch_budget (${stretched.plan.estimatedMaxTotal}) should stay within 80% of the budget (${stretchCeiling})`
  );

  const quickCount = (res: typeof quick) =>
    res.meals.filter((m) => (SAMPLE_MEAL_TEMPLATES.find((t) => t.id === m.recipeId)?.prepMinutes ?? 35) <= 25).length;
  // A pot-mode leftover eats its pot's dish (it has no recipe of its own).
  const recipeIdOf = (res: typeof batch, m: (typeof batch)['meals'][number]) => {
    const source = m.tags.find((t) => t.startsWith('leftover-of:'))?.slice('leftover-of:'.length);
    return source ? res.meals.find((x) => x.id === source)?.recipeId : m.recipeId;
  };
  const batchCount = (res: typeof batch) =>
    res.meals.filter((m) => Boolean(SAMPLE_MEAL_TEMPLATES.find((t) => t.id === recipeIdOf(res, m))?.batchFriendly)).length;

  assert.ok(
    quickCount(quick) > quickCount(batch),
    `quick style should pick more <=25m meals (${quickCount(quick)}) than batch style (${quickCount(batch)})`
  );
  assert.ok(
    batchCount(batch) > batchCount(quick),
    `batch style should pick more batch-friendly meals (${batchCount(batch)}) than quick style (${batchCount(quick)})`
  );
});

test('#17B & #17C & #17D: empty plan save blocked, pasted decimals sanitized, and baseline markets honestly marked', () => {
  // #17B: impossibly tiny budget produces empty plan, and both PlannerPage & PlanContext guard against saving it
  const tiny = generatePlan(
    {
      userId: 'u1',
      totalBudget: 50,
      durationDays: 7,
      selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      householdAdults: 2,
      householdChildren: 2,
      locationArea: 'Yaba, Lagos',
      marketId: MKT,
      marketName: 'Mile 12 International Market',
      dietType: 'none',
      allergies: [],
      dislikes: [],
      pantryItems: [],
    },
    undefined,
    'p_tiny'
  );
  assert.equal(tiny.groceryItems.length, 0);
  assert.equal(tiny.meals.length, 0);

  const plannerSrc = fs.readFileSync(path.resolve('src/pages/PlannerPage.tsx'), 'utf8');
  const planCtxSrc = fs.readFileSync(path.resolve('src/context/PlanContext.tsx'), 'utf8');
  assert.match(plannerSrc, /isEmptyPreview/);
  assert.match(planCtxSrc, /generated\.groceryItems\.length === 0 && generated\.meals\.length === 0/);

  // #17C: pasted kobo decimals do not multiply integer naira amounts by 100
  assert.equal(filterFigureText('₦25,000.00', FIGURE_LIMITS.budgetNgn), '25000');
  assert.equal(filterFigureText('18,500.50', FIGURE_LIMITS.priceNgn), '18500');
  assert.equal(filterFigureText('0.25', FIGURE_LIMITS.stockQuantity), '0.25');

  // #17D: baseline markets are not falsely marked isVerified: true or >5 verified vendors
  assert.equal(SAMPLE_MARKETS.length, 30);
  for (const m of SAMPLE_MARKETS) {
    if (m.partnerStatus === 'Baseline') {
      assert.equal(m.isVerified, false, `${m.id} baseline market must not be marked isVerified: true`);
      assert.equal(m.verifiedVendorsCount, 0, `${m.id} baseline market must not claim verified stalls`);
    }
    assert.ok(m.verifiedVendorsCount <= 5, `${m.id} exceeds 5 verified stalls cap`);
  }

  const seedSql = fs.readFileSync(path.resolve('supabase/seed.sql'), 'utf8');
  assert.doesNotMatch(seedSql, /'Baseline',\s*true/);
});
