// Run: npm run test:chowieplan
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { LOGISTICS_ITEM_NAME } from '../src/lib/listFirst.ts';
import {
  buildChowieCandidates,
  buildChowiePlanRequest,
  CHOWIE_CANDIDATES_PER_PERIOD,
  generatePlanFromTimetable,
  timetableCost,
  validateTimetable,
  type ChowieMealCandidate,
} from '../src/lib/chowiePlan.ts';
import { planWithChowie } from '../src/lib/chowiePlanClient.ts';
import { isMealCompatible, type PlannerInput } from '../src/lib/plannerEngine.ts';
import { handleChowiePlan, validateChowiePlanBody, type ChowiePlanDeps } from '../server/chowiePlan.ts';
import type { MealPeriod } from '../src/types/chowkart';

const { foods, recipes } = starterCatalogRows();
applyCatalog(foods, recipes);
after(() => applyCatalog([], []));

const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

const input = (over: Partial<PlannerInput> = {}): PlannerInput => ({
  userId: 'user-1',
  totalBudget: 100_000,
  durationDays: 7,
  selectedDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  householdAdults: 2,
  householdChildren: 1,
  locationArea: 'Yaba, Lagos',
  marketId: 'mkt_mile12',
  marketName: 'Mile 12 International Market',
  dietType: 'none',
  allergies: [],
  dislikes: [],
  pantryItems: [],
  includeLogisticsBuffer: false,
  ...over,
});

type Cycle = Array<Record<MealPeriod, string>>;

/** A stand-in for Chowie: richest dishes that keep the plan under `target`, varied by day. */
function pickCycle(cands: ChowieMealCandidate[], days: number, totalDays: number, target: number): Cycle {
  const per = (p: MealPeriod) => cands.filter((c) => c.periods.includes(p)).sort((a, b) => b.costMax - a.costMax);
  const lists = { Breakfast: per('Breakfast'), Lunch: per('Lunch'), Dinner: per('Dinner') };
  for (let start = 0; start < 40; start += 1) {
    const cycle: Cycle = Array.from({ length: days }, (_, d) => ({
      Breakfast: lists.Breakfast[Math.min(lists.Breakfast.length - 1, start + d)].id,
      Lunch: lists.Lunch[Math.min(lists.Lunch.length - 1, start + d)].id,
      Dinner: lists.Dinner[Math.min(lists.Dinner.length - 1, start + d + 1)].id,
    }));
    if (timetableCost(cycle, cands, totalDays).max <= target) return cycle;
  }
  throw new Error('no cycle fits');
}

test('candidates cover the full price range and every kind of protein, and are all safe', () => {
  const cands = buildChowieCandidates(input());
  const byId = new Map(SAMPLE_MEAL_TEMPLATES.map((t) => [t.id, t]));
  for (const p of ['Breakfast', 'Lunch', 'Dinner'] as MealPeriod[]) {
    const n = cands.filter((c) => c.periods.includes(p)).length;
    assert.ok(n > 0 && n <= CHOWIE_CANDIDATES_PER_PERIOD * 3, `${p}: ${n}`);
  }
  const proteins = new Set(cands.map((c) => c.protein));
  for (const p of ['meat', 'poultry', 'fish', 'legume'] as const) assert.ok(proteins.has(p), `missing ${p}`);
  assert.ok(cands.some((c) => c.budgetTier === 'rich'), 'rich dishes are offered');
  assert.ok(cands.every((c) => c.costMax >= c.costMin && c.costMax > 0));

  const allergic = buildChowieCandidates(input({ allergies: ['fish'], healthConditions: ['diabetes'] }));
  for (const c of allergic) {
    assert.ok(isMealCompatible(byId.get(c.id)!, 'none', ['fish'], [], ['diabetes']), `${c.name} must be safe`);
  }
});

test('the request carries at most 7 days and passes the server check', () => {
  const inp = input({ durationDays: 14, selectedDays: [] });
  const req = buildChowiePlanRequest(inp, buildChowieCandidates(inp));
  assert.equal(req.cycleDays, 7);
  assert.equal(req.totalDays, 14);
  assert.deepEqual(req.dayLabels, ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7']);
  const checked = validateChowiePlanBody(JSON.parse(JSON.stringify(req)));
  assert.equal(checked.ok, true, checked.ok ? '' : checked.message);
});

test('validateTimetable rejects unknown recipes, wrong meal times and missing days', () => {
  const cands = buildChowieCandidates(input());
  const b = cands.find((c) => c.periods.includes('Breakfast') && !c.periods.includes('Lunch'))!;
  const l = cands.find((c) => c.periods.includes('Lunch'))!;
  const d = cands.find((c) => c.periods.includes('Dinner'))!;
  const good = { day: 'Mon', breakfast: b.id, lunch: l.id, dinner: d.id };
  assert.equal(validateTimetable([good], cands, 1).ok, true);
  assert.equal(validateTimetable([{ ...good, lunch: 'made_up' }], cands, 1).ok, false);
  assert.equal(validateTimetable([{ ...good, lunch: b.id }], cands, 1).ok, false);
  assert.equal(validateTimetable([good], cands, 2).ok, false);
  assert.equal(validateTimetable(undefined, cands, 1).ok, false);
});

test('a ₦100k week built from Chowie-style picks has meat or fish, few eggs, and fits the budget', () => {
  const inp = input();
  const cands = buildChowieCandidates(inp);
  const cycle = pickCycle(cands, 7, 7, 72_000);
  const result = generatePlanFromTimetable(inp, cycle);
  assert.equal(result.meals.length, 21);
  assert.ok(result.groceryItems.length > 0);
  assert.equal(result.isOverBudget, false, `list max ₦${result.plan.estimatedMaxTotal}`);
  assert.ok(result.plan.estimatedMaxTotal > 50_000, `uses the budget: ₦${result.plan.estimatedMaxTotal}`);
  const names = result.groceryItems.map((g) => g.name).join(' | ');
  assert.match(names, /beef|goat|chicken|turkey|fish|catfish|mackerel|titus|ponmo/i);
  const eggs = result.groceryItems.find((g) => /egg/i.test(g.name) && !/garden egg/i.test(g.name));
  assert.ok(!eggs || eggs.quantity <= 30, `eggs: ${eggs?.quantity}`);
});

test('a 14-day plan repeats the 7-day cycle; logistics is added when asked', () => {
  const inp = input({ durationDays: 14, selectedDays: [], includeLogisticsBuffer: true, totalBudget: 200_000 });
  const cands = buildChowieCandidates(inp);
  const cycle = pickCycle(cands, 7, 14, 150_000);
  const result = generatePlanFromTimetable(inp, cycle);
  assert.equal(result.meals.length, 42);
  assert.equal(result.meals[21].name, result.meals[0].name);
  assert.equal(result.plan.durationDays, 14);
  assert.ok(result.groceryItems.some((g) => g.name === LOGISTICS_ITEM_NAME));
});

test('generatePlanFromTimetable refuses an unsafe recipe', () => {
  const fishDish = SAMPLE_MEAL_TEMPLATES.find((t) => t.allergenTags.includes('fish') && t.periods.includes('Lunch'))!;
  const cands = buildChowieCandidates(input());
  const b = cands.find((c) => c.periods.includes('Breakfast'))!.id;
  const d = cands.find((c) => c.periods.includes('Dinner'))!.id;
  assert.throws(
    () => generatePlanFromTimetable(input({ allergies: ['fish'], durationDays: 1 }), [{ Breakfast: b, Lunch: fishDish.id, Dinner: d }]),
    /does not suit/
  );
});

// ---- server ----

const okDeps = (callAi: ChowiePlanDeps['callAi']): ChowiePlanDeps => ({
  env: { NODE_ENV: 'production', ANTHROPIC_API_KEY: 'sk-ant-test', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k' },
  verifyToken: async () => ({ status: 'ok', user: { id: '11111111-1111-1111-1111-111111111111' } }),
  consumeRateLimit: async () => ({ allowed: true, reason: 'ok', retryAfterSeconds: 0 }),
  callAi,
});

const smallReq = () => {
  const inp = input({ durationDays: 2, selectedDays: ['Mon', 'Tue'] });
  return buildChowiePlanRequest(inp, buildChowieCandidates(inp));
};
const toolCall = (days: unknown[]) => ({
  ok: true as const,
  data: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_1', name: 'submit_meal_timetable', input: { days, note: 'Enjoy!' } }] },
});
const daysFrom = (cycle: Cycle, labels: string[]) =>
  cycle.map((c, i) => ({ day: labels[i], breakfast: c.Breakfast, lunch: c.Lunch, dinner: c.Dinner }));

test('server returns a checked timetable and offers only listed ids as tool enums', async () => {
  const req = smallReq();
  const cycle = pickCycle(req.candidates, 2, 2, req.budget * 0.9);
  let payload: Record<string, unknown> | undefined;
  const res = await handleChowiePlan(
    { authorization: `Bearer ${FAKE_JWT}`, ip: '203.0.113.1', body: req },
    okDeps(async (p) => {
      payload = p;
      return toolCall(daysFrom(cycle, req.dayLabels));
    })
  );
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal((res.json.days as unknown[]).length, 2);
  const tool = (payload!.tools as Array<{ input_schema: { properties: { days: { items: { properties: Record<string, { enum?: string[] }> } } } }; strict: boolean }>)[0];
  assert.equal(tool.strict, true);
  const lunchEnum = tool.input_schema.properties.days.items.properties.lunch.enum!;
  assert.deepEqual(lunchEnum.sort(), req.candidates.filter((c) => c.periods.includes('Lunch')).map((c) => c.id).sort());
  assert.deepEqual(payload!.thinking, { type: 'between_tools' });
  assert.deepEqual(payload!.tool_choice, { type: 'auto' });
});

test('server asks again when the plan is over budget, or far under it', async () => {
  const req = smallReq();
  const sorted = [...req.candidates].sort((a, b) => a.costMax - b.costMax);
  const cheapest = (p: MealPeriod) => sorted.find((c) => c.periods.includes(p))!.id;
  const dearest = (p: MealPeriod) => [...sorted].reverse().find((c) => c.periods.includes(p))!.id;
  const cheap = [0, 1].map((i) => ({ day: req.dayLabels[i], breakfast: cheapest('Breakfast'), lunch: cheapest('Lunch'), dinner: cheapest('Dinner') }));
  const rich = [0, 1].map((i) => ({ day: req.dayLabels[i], breakfast: dearest('Breakfast'), lunch: dearest('Lunch'), dinner: dearest('Dinner') }));

  // Over budget first: a tiny budget makes the rich plan too dear.
  const tight = { ...req, budget: 1000 };
  const feedback: string[] = [];
  let n = 0;
  const res = await handleChowiePlan(
    { authorization: `Bearer ${FAKE_JWT}`, ip: '203.0.113.2', body: tight },
    okDeps(async (p) => {
      n += 1;
      const last = (p.messages as Array<{ content: unknown }>).at(-1)!.content;
      if (Array.isArray(last)) feedback.push(String((last[0] as { content: string }).content));
      return toolCall(n === 1 ? rich : cheap);
    })
  );
  assert.equal(n, 2);
  assert.match(feedback[0], /above the/);
  assert.equal(res.status, 200);

  // Far under a big budget: asks for richer food once.
  n = 0;
  feedback.length = 0;
  const big = await handleChowiePlan(
    { authorization: `Bearer ${FAKE_JWT}`, ip: '203.0.113.3', body: { ...req, budget: 10_000_000 } },
    okDeps(async (p) => {
      n += 1;
      const last = (p.messages as Array<{ content: unknown }>).at(-1)!.content;
      if (Array.isArray(last)) feedback.push(String((last[0] as { content: string }).content));
      return toolCall(n === 1 ? cheap : rich);
    })
  );
  assert.equal(n, 2);
  assert.match(feedback[0], /richer dishes/);
  assert.equal(big.status, 200);
});

test('server rejects bad requests, no sign-in, refusals and rate limits', async () => {
  const req = smallReq();
  const call = (body: unknown, deps: ChowiePlanDeps, auth = `Bearer ${FAKE_JWT}`) =>
    handleChowiePlan({ authorization: auth, ip: '203.0.113.4', body }, deps);
  const never = okDeps(async () => {
    throw new Error('should not call the model');
  });
  assert.equal((await call(req, never, '')).status, 401);
  assert.equal((await call({ ...req, candidates: [] }, never)).status, 400);
  assert.equal((await call({ ...req, candidates: [{ ...req.candidates[0], id: 'bad id!' }] }, never)).status, 400);
  assert.equal((await call({ ...req, budget: -5 }, never)).status, 400);
  const limited = { ...never, consumeRateLimit: async () => ({ allowed: false, reason: 'user_limit' as const, retryAfterSeconds: 60 }) };
  assert.equal((await call(req, limited)).status, 429);
  const refused = await call(req, okDeps(async () => ({ ok: true, data: { stop_reason: 'refusal', content: [] } })));
  assert.equal(refused.status, 422);
  const off = await call(req, { ...never, env: {} });
  assert.equal(off.status, 503);
});

// ---- client ----

test('planWithChowie builds the plan, retries once when the list is over budget, and reports failures', async () => {
  const inp = input({ durationDays: 3, selectedDays: ['Mon', 'Tue', 'Wed'] });
  const cands = buildChowieCandidates(inp);
  const labels = ['Mon', 'Tue', 'Wed'];
  const rich = pickCycle(cands, 3, 3, Number.POSITIVE_INFINITY);
  const fits = pickCycle(cands, 3, 3, 20_000);
  const bodies: Array<{ budget: number }> = [];
  let n = 0;
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    n += 1;
    const cycle = n === 1 ? rich : fits;
    return new Response(JSON.stringify({ days: daysFrom(cycle, labels), note: 'Here you go' }), { status: 200 });
  }) as typeof fetch;

  const tightInp = { ...inp, totalBudget: Math.round(generatePlanFromTimetable(inp, fits).plan.estimatedMaxTotal * 1.05) };
  const out = await planWithChowie(tightInp, 'token', undefined, fetchImpl);
  if (generatePlanFromTimetable(tightInp, rich).isOverBudget) {
    assert.equal(n, 2);
    assert.ok(bodies[1].budget < bodies[0].budget);
  }
  assert.equal(out.ok, true, out.ok ? '' : `${out.message} budget ${tightInp.totalBudget} fits ${generatePlanFromTimetable(tightInp, fits).plan.estimatedMaxTotal}`);

  const down = await planWithChowie(inp, 'token', undefined, (async () =>
    new Response(JSON.stringify({ message: 'Chowie is busy right now.' }), { status: 503 })) as typeof fetch);
  assert.deepEqual(down, { ok: false, message: 'Chowie is busy right now.' });

  const offline = await planWithChowie(inp, 'token', undefined, (async () => {
    throw new TypeError('network');
  }) as typeof fetch);
  assert.equal(offline.ok, false);
});
