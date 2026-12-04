// Run: npm run test:safety
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.js';
import {
  checkFoodSafety,
  checkMealSafety,
  checkProposedActionSafety,
  resolveSafeMealTemplate,
} from '../src/lib/dietarySafety.js';
import { isMealCompatible } from '../src/lib/plannerEngine.js';
import { handleChowieChat, type ChowieDeps } from '../server/chowie.js';
import { loadChowieContext } from '../server/chowieContext.js';
import { sanitizeProposedActions } from '../server/chowieSecurity.js';
import type { FoodCatalogItem, MealTemplate } from '../src/types/chowkart';

const ROOT = path.resolve(import.meta.dirname, '..');
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

const STARTER_FOODS: FoodCatalogItem[] = [
  ...FOOD_CATALOG,
  {
    id: 'db_groundnuts',
    name: 'Groundnuts (Peanuts)',
    localAliases: ['groundnut', 'peanuts', 'epa', 'geda'],
    category: 'Proteins',
    defaultUnit: 'cups',
    supportedUnits: ['cups'],
    unitMultipliers: { cups: 1 },
    allergenTags: ['nuts'],
    dietaryExclusion: [],
    shelfLifeDays: 120,
  },
  {
    id: 'db_stockfish',
    name: 'Stockfish (Okporoko)',
    localAliases: ['okporoko', 'stockfish', 'dry fish'],
    category: 'Proteins',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces'],
    unitMultipliers: { pieces: 1 },
    allergenTags: ['fish'],
    dietaryExclusion: ['vegetarian', 'vegan'],
    shelfLifeDays: 180,
  },
];

const STARTER_RECIPES: MealTemplate[] = [
  ...SAMPLE_MEAL_TEMPLATES,
  {
    id: 'db_miyan_geda',
    name: 'Tuwo Shinkafa & Miyan Geda',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.2, unit: 'derica' },
      { itemName: 'Groundnuts (Peanuts)', baseQty: 0.5, unit: 'cups' },
      { itemName: 'Fresh Tomatoes', baseQty: 0.05, unit: 'paint rubber' },
    ],
    cookingSteps: ['Cook tuwo and groundnut soup.'],
    dietTags: ['none', 'vegetarian', 'vegan', 'halal'],
    allergenTags: ['nuts'],
    dislikeTags: [],
    budgetTier: 'budget',
  },
  {
    id: 'db_banga_okporoko',
    name: 'Banga Soup & Starch',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    ingredients: [
      { itemName: 'Stockfish (Okporoko)', baseQty: 0.5, unit: 'pieces' },
      { itemName: 'Ground Crayfish', baseQty: 0.25, unit: 'cups' },
    ],
    cookingSteps: ['Simmer palm fruit extract with stockfish and crayfish.'],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['fish', 'shellfish'],
    dislikeTags: [],
    budgetTier: 'moderate',
  },
  {
    id: 'db_okpa_breakfast',
    name: 'Steamed Okpa (Bambara Bean Pudding)',
    periods: ['Breakfast', 'Lunch'],
    baseServings: 1,
    ingredients: [
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.25, unit: 'derica' },
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.05, unit: 'bottle' },
    ],
    cookingSteps: ['Mix flour with warm palm oil and steam.'],
    dietTags: ['none', 'vegetarian', 'vegan', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: [],
    budgetTier: 'budget',
  },
];

test('checkFoodSafety catches catalog allergens, Nigerian synonyms, diet rules, and free-text foods', () => {
  // Nuts & Nigerian peanut aliases
  assert.equal(checkFoodSafety('Roasted Groundnut & Milk Sachet', { dietType: 'none', allergies: ['peanuts'], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Kuli-Kuli', { dietType: 'none', allergies: ['nuts'], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Groundnut / Vegetable Oil (75cl)', { dietType: 'none', allergies: ['groundnut'], dislikes: [] }).safe, false);

  // Seafood expands to fish + shellfish
  assert.equal(checkFoodSafety('Titus / Mackerel Fish', { dietType: 'none', allergies: ['seafood'], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Ground Crayfish', { dietType: 'none', allergies: ['seafood'], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Stockfish (Okporoko)', { dietType: 'none', allergies: ['fish'], dislikes: [] }, STARTER_FOODS).safe, false);

  // Vegan excludes milk sachet (fixed bug), eggs, meat, fish, and free-text dairy/meat
  assert.equal(checkFoodSafety('Roasted Groundnut & Milk Sachet', { dietType: 'vegan', allergies: [], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Evaporated Milk', { dietType: 'vegan', allergies: [], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Beef Suya', { dietType: 'vegetarian', allergies: [], dislikes: [] }).safe, false);
  assert.equal(checkFoodSafety('Pork Ribs', { dietType: 'halal', allergies: [], dislikes: [] }).safe, false);

  // Safe foods pass and empty-string allergies do not falsely block everything
  assert.equal(checkFoodSafety('Honey Beans (Oloyin)', { dietType: 'vegan', allergies: ['', '   '], dislikes: [''] }).safe, true);
  assert.equal(checkFoodSafety('Eggplant', { dietType: 'none', allergies: ['egg'], dislikes: [] }).safe, true);
});

test('isMealCompatible ignores empty allergy strings and respects vegan milk exclusion', () => {
  const jollof = SAMPLE_MEAL_TEMPLATES[0];
  assert.equal(isMealCompatible(jollof, 'none', [''], ['']), true);
  assert.equal(isMealCompatible(jollof, 'none', ['seafood'], []), false);
  assert.equal(isMealCompatible(jollof, 'none', ['fish'], []), false);

  const garriMilk = SAMPLE_MEAL_TEMPLATES.find((m) =>
    m.ingredients.some((i) => i.itemName === 'Roasted Groundnut & Milk Sachet')
  );
  if (garriMilk) {
    assert.equal(isMealCompatible(garriMilk, 'vegan', [], []), false);
  }
});

test('checkMealSafety and resolveSafeMealTemplate block DB starter recipes containing allergens and never fall back to Jollof', () => {
  const nutSafety = { dietType: 'none' as const, allergies: ['nuts'], dislikes: [] };
  const miyanGeda = STARTER_RECIPES.find((r) => r.id === 'db_miyan_geda')!;
  assert.equal(checkMealSafety(miyanGeda, nutSafety, STARTER_FOODS).safe, false);

  const swapNut = resolveSafeMealTemplate('Tuwo Shinkafa & Miyan Geda', 'Lunch', nutSafety, STARTER_RECIPES, STARTER_FOODS);
  assert.equal(swapNut.ok, false);

  // Hallucinated / unknown meal MUST be rejected (never fallback to SAMPLE_MEAL_TEMPLATES[0]!)
  const unknown = resolveSafeMealTemplate(
    'Chef Special Mystery Stew',
    'Dinner',
    { dietType: 'none', allergies: ['fish'], dislikes: [] },
    STARTER_RECIPES,
    STARTER_FOODS
  );
  assert.equal(unknown.ok, false);
  assert.equal(unknown.template, undefined);

  // Period mismatch is rejected (lunch/dinner swallow cannot be swapped into Breakfast)
  const bangaBreakfast = resolveSafeMealTemplate(
    'Banga Soup & Starch',
    'Breakfast',
    { dietType: 'none', allergies: [], dislikes: [] },
    STARTER_RECIPES,
    STARTER_FOODS
  );
  assert.equal(bangaBreakfast.ok, false);

  // Valid DB starter recipe passes when safe and period matches
  const okpa = resolveSafeMealTemplate(
    'Steamed Okpa (Bambara Bean Pudding)',
    'Breakfast',
    { dietType: 'vegan', allergies: ['fish', 'nuts'], dislikes: [] },
    STARTER_RECIPES,
    STARTER_FOODS
  );
  assert.equal(okpa.ok, true);
  assert.equal(okpa.template?.id, 'db_okpa_breakfast');
});

test('sanitizeProposedActions blocks unsafe DB recipes, free-text allergens, and hallucinated swaps', () => {
  const safety = { dietType: 'vegan' as const, allergies: ['nuts', 'fish'], dislikes: ['okro'] };
  const result = sanitizeProposedActions(
    [
      {
        callId: 'c1',
        name: 'propose_swap_meal',
        args: { dayLabel: 'Mon', period: 'Lunch', newMealName: 'Tuwo Shinkafa & Miyan Geda', reason: 'Try nut soup' },
      },
      {
        callId: 'c2',
        name: 'propose_swap_meal',
        args: { dayLabel: 'Mon', period: 'Dinner', newMealName: 'Unknown Hallucinated Stew', reason: 'Try this' },
      },
      {
        callId: 'c3',
        name: 'propose_add_grocery_item',
        args: {
          name: 'Evaporated Milk',
          category: 'Other Essentials',
          quantity: 2,
          unit: 'tin',
          estimatedUnitMin: 500,
          estimatedUnitMax: 650,
          reason: 'For tea',
        },
      },
      {
        callId: 'c4',
        name: 'propose_replace_grocery_item',
        args: {
          oldItemName: 'Ugu',
          newItemName: 'Fresh Okro',
          newCategory: 'Vegetables',
          quantity: 1,
          unit: 'heap',
          estimatedUnitMin: 350,
          estimatedUnitMax: 500,
          reason: 'Cheaper veg',
        },
      },
      {
        callId: 'c5',
        name: 'propose_swap_meal',
        args: {
          dayLabel: 'Tue',
          period: 'Breakfast',
          newMealName: 'Steamed Okpa (Bambara Bean Pudding)',
          reason: 'Safe high-protein vegan breakfast',
        },
      },
    ],
    safety,
    { foods: STARTER_FOODS, recipes: STARTER_RECIPES }
  );

  assert.equal(result.blockedCount, 4);
  assert.equal(result.safeActions.length, 1);
  assert.equal(result.safeActions[0].id, 'c5');
  assert.equal(result.safeActions[0].payload.newMealName, 'Steamed Okpa (Bambara Bean Pudding)');
});

test('handleChowieChat feeds blocked safety feedback back to AI and discards unsafe turn-1 prose', async () => {
  let callCount = 0;
  const capturedPayloads: Array<Record<string, unknown>> = [];

  const deps: ChowieDeps = {
    env: {
      NODE_ENV: 'production',
      ANTHROPIC_API_KEY: 'sk-ant-test',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
    },
    verifyToken: async () => ({ status: 'ok', user: { id: '11111111-1111-1111-1111-111111111111' } }),
    createDbClient: () => ({} as never),
    consumeRateLimit: async () => ({ allowed: true, reason: 'ok', retryAfterSeconds: 0 }),
    loadContext: async () => ({
      data: {},
      memories: [],
      recentConversation: [],
      safety: { dietType: 'none', allergies: ['fish'], dislikes: [] },
      catalog: { foods: STARTER_FOODS, recipes: STARTER_RECIPES },
    }),
    callAi: async (payload) => {
      callCount += 1;
      if (callCount === 1) {
        return {
          ok: true,
          data: {
            content: [
              { type: 'text', text: 'I prepared a swap to Jollof Rice with Fish — tap Confirm below!' },
              {
                type: 'tool_use',
                id: 'toolu_unsafe_fish',
                name: 'propose_swap_meal',
                input: {
                  dayLabel: 'Mon',
                  period: 'Lunch',
                  newMealName: 'Party-Style Jollof Rice & Fried Plantain',
                  reason: 'Swap lunch',
                },
              },
            ],
          },
        };
      }
      capturedPayloads.push(payload);
      return {
        ok: true,
        data: {
          content: [
            {
              type: 'text',
              text: 'Because of your fish allergy, I skipped Jollof with Titus fish. Would you prefer Steamed Okpa instead?',
            },
          ],
        },
      };
    },
  };

  const res = await handleChowieChat(
    {
      authorization: `Bearer ${FAKE_JWT}`,
      ip: '203.0.113.55',
      body: { messages: [{ role: 'user', content: 'Swap Monday lunch for something nice' }] },
    },
    deps
  );

  assert.equal(res.status, 200);
  assert.equal(callCount, 2, 'must re-prompt AI when a proposal is blocked even if turn-1 had text');
  assert.deepEqual(res.json.proposedActions, []);
  assert.match(String(res.json.reply), /fish allergy/i);
  assert.doesNotMatch(String(res.json.reply), /tap Confirm below/i);

  const secondTurnPayload = capturedPayloads[0];
  const followupMessages =
    (secondTurnPayload?.messages as Array<{ role?: string; content?: Array<{ type?: string; content?: string }> }>) || [];
  const toolMessage = followupMessages.find((item) => item.role === 'user' && Array.isArray(item.content));
  const blockedOutput = toolMessage?.content?.find((item) => item.type === 'tool_result');
  assert.ok(blockedOutput?.content?.includes('BLOCKED by ChowKart safety filter'));
  assert.equal(secondTurnPayload?.temperature, undefined);
  assert.deepEqual(secondTurnPayload?.thinking, { type: 'between_tools' });
});

test('loadChowieContext merges profile + plan allergies/dislikes/pantry, live DB prices, and DB catalog recipes', async () => {
  const tables: Record<string, unknown> = {
    profiles: {
      id: 'user-1',
      full_name: 'Ada',
      preferred_market_id: 'mkt_mile12',
      diet_type: 'none',
      allergies: ['eggs'],
      dislikes: ['okro'],
      pantry_items: ['Red Onions'],
    },
    plans: [
      {
        id: 'plan-1',
        title: 'Weekly Plan',
        status: 'active',
        total_budget: 15000,
        duration_days: 3,
        selected_days: ['Mon', 'Tue', 'Wed'],
        household_adults: 1,
        household_children: 0,
        market_id: 'mkt_mile12',
        market_name: 'Mile 12 International Market',
        diet_type: 'none',
        allergies: ['nuts'],
        dislikes: ['fish'],
        pantry_items: ['Seasoning Cubes & Salt Pack'],
        location_area: 'Ikeja',
        estimated_min_total: 8000,
        estimated_max_total: 10000,
        actual_spent_total: 0,
        item_count: 1,
        purchased_count: 0,
        created_at: '2026-12-01',
        updated_at: '2026-12-02',
      },
    ],
    grocery_items: [
      {
        name: 'Rice (Local / Long Grain)',
        category: 'Grains & Staples',
        quantity: 1,
        unit: 'derica',
        unit_price_min: 2200,
        unit_price_max: 2500,
        line_total_min: 2200,
        line_total_max: 2500,
        is_purchased: false,
        actual_paid: null,
      },
    ],
    meals: [],
    kitchen_stock: [],
    chowie_memories: [],
    chowie_messages: [],
    chowie_threads: [],
    catalog_foods: [
      {
        id: 'cf-1',
        owner_id: null,
        status: 'approved',
        name: 'Groundnuts (Peanuts)',
        local_aliases: ['groundnut', 'peanuts'],
        category: 'Proteins',
        default_unit: 'cups',
        supported_units: ['cups'],
        unit_multipliers: { cups: 1 },
        allergen_tags: ['nuts'],
        dietary_exclusion: [],
        food_groups: ['protein', 'fats'],
        shelf_life_days: 120,
      },
    ],
    catalog_recipes: [
      {
        id: 'cr-1',
        owner_id: null,
        status: 'approved',
        name: 'Tuwo Shinkafa & Miyan Geda',
        periods: ['Lunch', 'Dinner'],
        base_servings: 1,
        ingredients: [{ itemName: 'Groundnuts (Peanuts)', baseQty: 0.5, unit: 'cups' }],
        cooking_steps: ['Cook soup.'],
        diet_tags: ['none', 'vegetarian', 'vegan', 'halal'],
        allergen_tags: ['nuts'],
        dislike_tags: [],
        budget_tier: 'budget',
        prep_minutes: 30,
        batch_friendly: true,
      },
      {
        id: 'cr-2',
        owner_id: null,
        status: 'approved',
        name: 'Steamed Okpa (Bambara Bean Pudding)',
        periods: ['Breakfast', 'Lunch'],
        base_servings: 1,
        ingredients: [{ itemName: 'Honey Beans (Oloyin)', baseQty: 0.25, unit: 'derica' }],
        cooking_steps: ['Steam okpa.'],
        diet_tags: ['none', 'vegetarian', 'vegan', 'halal'],
        allergen_tags: [],
        dislike_tags: [],
        budget_tier: 'budget',
        prep_minutes: 35,
        batch_friendly: true,
      },
    ],
    market_prices: [
      {
        id: 'mp_mkt_mile12_rice',
        market_id: 'mkt_mile12',
        market_name: 'Mile 12 International Market',
        location_area: 'Ketu, Lagos',
        food_item_name: 'Rice (Local / Long Grain)',
        category: 'Grains & Staples',
        unit: 'derica',
        price_min: 2200,
        price_max: 2500,
        previous_price_avg: 1550,
        price_trend: 'increased',
        verification_status: 'Verified Price',
        source_label: 'Verified Price · Mile 12 International Market',
        recorded_at: '2026-12-03',
      },
    ],
  };

  const makeBuilder = (table: string) => {
    const result = { data: tables[table] ?? [], error: null };
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: () => Promise.resolve(result),
      then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  };

  const fakeDb = { from: (table: string) => makeBuilder(table) } as unknown as Parameters<typeof loadChowieContext>[0];
  const ctx = await loadChowieContext(fakeDb, { userId: 'user-1', activePlanId: 'plan-1' });

  // Merged profile + plan allergies, dislikes, and pantry items
  assert.deepEqual(ctx.safety.allergies.sort(), ['eggs', 'nuts']);
  assert.deepEqual(ctx.safety.dislikes.sort(), ['fish', 'okro']);
  assert.deepEqual((ctx.data.profile as { alwaysInKitchen: string[] }).alwaysInKitchen.sort(), [
    'Red Onions',
    'Seasoning Cubes & Salt Pack',
  ]);

  // Live DB price surfaced on activePlan groceryList
  const list = (ctx.data.activePlan as { groceryList: Array<{ item: string; priceSource: string; priceDate: string }> }).groceryList;
  assert.equal(list[0].priceSource, 'Verified Price');
  assert.equal(list[0].priceDate, '2026-12-03');

  // Available safe meals includes safe DB recipe (Okpa) and excludes nut-containing DB recipe (Miyan Geda)
  const safeMeals = ctx.data.availableSafeMeals as { Breakfast: string[]; Lunch: string[]; Dinner: string[] };
  assert.ok(safeMeals.Breakfast.includes('Steamed Okpa (Bambara Bean Pudding)'));
  assert.ok(!safeMeals.Lunch.includes('Tuwo Shinkafa & Miyan Geda'));
  assert.ok(!safeMeals.Lunch.includes('Party-Style Jollof Rice & Fried Plantain'));
});

test('client-side checkProposedActionSafety and ChowiePage prevent stale unsafe proposals and remove Jollof fallback', () => {
  const staleFishCard = {
    type: 'propose_swap_meal',
    payload: { dayLabel: 'Mon', period: 'Lunch', newMealName: 'Party-Style Jollof Rice & Fried Plantain' },
  };
  const check = checkProposedActionSafety(
    staleFishCard,
    { dietType: 'none', allergies: ['fish'], dislikes: [] },
    SAMPLE_MEAL_TEMPLATES,
    FOOD_CATALOG
  );
  assert.equal(check.safe, false);

  const chowiePageSrc = fs.readFileSync(path.join(ROOT, 'src/pages/ChowiePage.tsx'), 'utf8');
  assert.match(chowiePageSrc, /checkProposedActionSafety\(/);
  assert.match(chowiePageSrc, /resolveSafeMealTemplate\(/);
  assert.doesNotMatch(chowiePageSrc, /SAMPLE_MEAL_TEMPLATES\[0\]/);
});
