// Run: npm run test:chowiehealth
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.js';
import { checkFoodSafety, checkMealSafety } from '../src/lib/dietarySafety.js';
import { avoidingCondition } from '../src/lib/healthConditions.js';
import { CHOWIE_DECLINED_REPLY, handleChowieChat, type ChowieDeps } from '../server/chowie.js';
import { loadChowieContext } from '../server/chowieContext.js';
import { sanitizeProposedActions } from '../server/chowieSecurity.js';
import type { FoodCatalogItem } from '../src/types/chowkart';

const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';
const NONE = { dietType: 'none' as const, allergies: [], dislikes: [] };

const SUGAR: FoodCatalogItem = {
  id: 'db_sugar',
  name: 'Sugar (500g Pack)',
  localAliases: ['sugar'],
  category: 'Other Essentials',
  defaultUnit: 'pack',
  supportedUnits: ['pack'],
  unitMultipliers: { pack: 1 },
  allergenTags: [],
  dietaryExclusion: [],
  shelfLifeDays: 365,
};

test('avoidingCondition matches catalogue and local names, ignoring case', () => {
  assert.equal(avoidingCondition(['sugar (500G pack)'], ['diabetes']), 'Diabetes or high blood sugar');
  assert.equal(avoidingCondition(['Sugar (500g Pack)'], ['hypertension']), null);
  assert.equal(avoidingCondition(['Sugar (500g Pack)'], []), null);
  assert.equal(avoidingCondition(['Sugar (500g Pack)'], ['not-a-condition']), null);
});

test('checkFoodSafety blocks a food the saved health condition avoids', () => {
  assert.equal(checkFoodSafety('Sugar (500g Pack)', NONE, [SUGAR]).safe, true);
  const diabetic = checkFoodSafety('sugar', { ...NONE, healthConditions: ['diabetes'] }, [SUGAR]);
  assert.equal(diabetic.safe, false);
  assert.match(String(diabetic.reason), /avoid with diabetes/i);

  const noodles = checkFoodSafety('Instant Noodles (Super Pack)', { ...NONE, healthConditions: ['hypertension'] });
  assert.equal(noodles.safe, false);
  assert.equal(checkFoodSafety('Instant Noodles (Super Pack)', { ...NONE, healthConditions: ['diabetes'] }).safe, true);
});

test('checkMealSafety blocks a recipe with an avoided ingredient', () => {
  const noodleDish = SAMPLE_MEAL_TEMPLATES.find((t) =>
    t.ingredients.some((i) => i.itemName === 'Instant Noodles (Super Pack)')
  );
  assert.ok(noodleDish, 'catalogue should have a noodle recipe');
  assert.equal(checkMealSafety(noodleDish, NONE).safe, true);
  assert.equal(checkMealSafety(noodleDish, { ...NONE, healthConditions: ['hypertension'] }).safe, false);
});

test('Chowie proposal filter blocks adding sugar for a diabetic user', () => {
  const call = {
    callId: 'toolu_sugar',
    name: 'propose_add_grocery_item',
    args: {
      name: 'Sugar (500g Pack)',
      category: 'Other Essentials',
      quantity: 1,
      unit: 'pack',
      estimatedUnitMin: 900,
      estimatedUnitMax: 1200,
      reason: 'For your tea',
    },
  };
  const blocked = sanitizeProposedActions([call], { ...NONE, healthConditions: ['diabetes'] }, { foods: [SUGAR], recipes: [] });
  assert.equal(blocked.safeActions.length, 0);
  assert.equal(blocked.blockedCount, 1);

  const allowed = sanitizeProposedActions([call], NONE, { foods: [SUGAR], recipes: [] });
  assert.equal(allowed.safeActions.length, 1);
});

test('loadChowieContext reads health_conditions into safety, profile data and safe meals', async () => {
  const tables: Record<string, unknown> = {
    profiles: {
      id: 'user-1',
      full_name: 'Ada',
      diet_type: 'none',
      allergies: [],
      dislikes: [],
      pantry_items: [],
      health_conditions: ['hypertension', 'unknown'],
    },
    plans: [],
    kitchen_stock: [],
    chowie_memories: [],
    chowie_messages: [],
    chowie_threads: [],
    catalog_foods: [],
    catalog_recipes: [],
    market_prices: [],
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
      then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  };
  const fakeDb = { from: (table: string) => makeBuilder(table) } as unknown as Parameters<typeof loadChowieContext>[0];
  const ctx = await loadChowieContext(fakeDb, { userId: 'user-1' });

  assert.deepEqual(ctx.safety.healthConditions, ['hypertension']);
  const health = (ctx.data.profile as { healthConditions: { conditions: string[]; avoid: string[]; note: string } | null })
    .healthConditions;
  assert.ok(health);
  assert.deepEqual(health.conditions, ['High blood pressure']);
  assert.ok(health.avoid.includes('Instant Noodles (Super Pack)'));
  assert.match(health.note, /not medical advice/i);

  const safeMeals = ctx.data.availableSafeMeals as Record<string, string[]>;
  const all = [...safeMeals.Breakfast, ...safeMeals.Lunch, ...safeMeals.Dinner];
  assert.ok(!all.includes('Quick Noodles Stir-Fry & Boiled Egg'));
});

const baseDeps = (callAi: ChowieDeps['callAi']): ChowieDeps => ({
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
    safety: { ...NONE, healthConditions: ['diabetes'] },
    catalog: { foods: [SUGAR], recipes: [] },
  }),
  callAi,
});

const ask = (deps: ChowieDeps) =>
  handleChowieChat(
    {
      authorization: `Bearer ${FAKE_JWT}`,
      ip: '203.0.113.9',
      body: { messages: [{ role: 'user', content: 'What should I cook tonight?' }] },
    },
    deps
  );

test('Chowie shows a friendly reply, not "Done.", when Claude declines', async () => {
  let calls = 0;
  const res = await ask(
    baseDeps(async () => {
      calls += 1;
      return { ok: true, data: { stop_reason: 'refusal', content: [] } };
    })
  );
  assert.equal(res.status, 200);
  assert.equal(calls, 1);
  assert.equal(res.json.reply, CHOWIE_DECLINED_REPLY);
  assert.equal(res.json.declined, true);
  assert.deepEqual(res.json.proposedActions, []);
});

test('Chowie uses the friendly reply when the follow-up turn is declined', async () => {
  let calls = 0;
  const res = await ask(
    baseDeps(async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: true,
          data: {
            stop_reason: 'tool_use',
            content: [
              {
                type: 'tool_use',
                id: 'toolu_sugar',
                name: 'propose_add_grocery_item',
                input: {
                  name: 'Sugar (500g Pack)',
                  category: 'Other Essentials',
                  quantity: 1,
                  unit: 'pack',
                  estimatedUnitMin: 900,
                  estimatedUnitMax: 1200,
                  reason: 'For pap',
                },
              },
            ],
          },
        };
      }
      return { ok: true, data: { stop_reason: 'refusal', content: [] } };
    })
  );
  assert.equal(calls, 2);
  assert.equal(res.json.reply, CHOWIE_DECLINED_REPLY);
  assert.deepEqual(res.json.proposedActions, [], 'sugar must be blocked for a diabetic user');
});
