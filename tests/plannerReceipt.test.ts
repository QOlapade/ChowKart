// Run: npx tsx --test tests/plannerReceipt.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog } from '../src/lib/catalog.ts';
import { dayLabelsFor } from '../src/lib/planningDays.ts';
import { generatePlan, type PlannerInput } from '../src/lib/plannerEngine.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);

const input: PlannerInput = {
  userId: 'u', totalBudget: 100000, durationDays: 7, selectedDays: dayLabelsFor(7),
  householdAdults: 2, householdChildren: 0, locationArea: '', marketId: 'mkt_mile1_ph',
  marketName: '', dietType: 'none', allergies: [], dislikes: [], pantryItems: ['Seasoning Cubes & Salt Pack'],
  includeLogisticsBuffer: true,
};
const totals = (r: ReturnType<typeof generatePlan>) =>
  [r.groceryItems.length, r.plan.estimatedMinTotal, r.plan.estimatedMaxTotal].join('|');

test('the plan id seeds the meal choices: one id gives one list, new ids give different ones', () => {
  const same = new Set([1, 2, 3].map(() => totals(generatePlan(input, undefined, 'plan_one'))));
  assert.equal(same.size, 1);
  const fresh = new Set(Array.from({ length: 6 }, (_, i) => totals(generatePlan(input, undefined, `plan_${i}`))));
  assert.ok(fresh.size > 1, 'different plan ids are expected to vary the plan');
});

test('the planner shows its receipt and saves its plan under one plan id', () => {
  const page = fs.readFileSync(path.join(ROOT, 'src/pages/PlannerPage.tsx'), 'utf8');
  assert.match(page, /const \[planId\] = useState/);
  assert.match(page, /marketPrices,\s*planId,\s*markets/, 'preview uses the shared id');
  assert.match(page, /\}, planId\);/, 'save uses the shared id');
  const ctx = fs.readFileSync(path.join(ROOT, 'src/context/PlanContext.tsx'), 'utf8');
  assert.match(ctx, /marketPrices, planId\);/, 'createAndActivatePlan generates under the given id');
});
