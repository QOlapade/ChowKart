// Run: npm run test:days
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOlderThan14Days, STALE_AFTER_DAYS } from '../src/lib/marketFreshness.ts';
import { createFigureSession, FIGURE_LIMITS } from '../src/lib/figureInput.ts';
import {
  clampPlanDays,
  dayLabelsFor,
  formatDayCount,
  MAX_PLAN_DAYS,
  RHYTHM_OPTIONS,
} from '../src/lib/planningDays.ts';
import { generatePlan, householdServings, type PlannerInput } from '../src/lib/plannerEngine.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MKT = 'mkt_mile12_lagos';
const RHYTHM_DAYS = [1, 3, 7, 14, 30] as const;

function labels(days: number): string[] {
  return dayLabelsFor(days);
}

function base(
  partial: Partial<PlannerInput> & Pick<PlannerInput, 'totalBudget' | 'durationDays' | 'householdAdults' | 'householdChildren'>
): PlannerInput {
  return {
    userId: 'u',
    locationArea: 'Ikeja',
    marketId: MKT,
    marketName: 'Mile 12 International Market',
    dietType: 'none',
    allergies: [],
    dislikes: [],
    pantryItems: ['Seasoning Cubes & Salt Pack'],
    includeLogisticsBuffer: true,
    selectedDays: labels(partial.durationDays),
    ...partial,
  };
}

test('rhythm options include Daily, existing choices, and Monthly', () => {
  const byDays = new Map(RHYTHM_OPTIONS.map((o) => [o.days, o]));
  assert.equal(byDays.get(1)?.label, 'Daily');
  assert.equal(byDays.get(1)?.shortLabel, 'Daily');
  assert.equal(byDays.get(3)?.label, '3-Day Mini Run');
  assert.equal(byDays.get(5)?.label, '5-Day Work/School Week');
  assert.equal(byDays.get(7)?.label, '7-Day Full Week');
  assert.equal(byDays.get(7)?.shortLabel, '1 week');
  assert.equal(byDays.get(14)?.label, '14-Day Bi-Weekly Stockup');
  assert.equal(byDays.get(14)?.shortLabel, '2 weeks');
  assert.equal(byDays.get(30)?.label, 'Monthly');
  assert.equal(byDays.get(30)?.shortLabel, 'Monthly');
  assert.deepEqual(
    RHYTHM_OPTIONS.map((o) => o.days),
    [1, 3, 5, 7, 14, 30]
  );
});

test('onboarding, settings and the planner share the rhythm option list', () => {
  const onboarding = fs.readFileSync(path.join(ROOT, 'src/pages/OnboardingPage.tsx'), 'utf8');
  const settings = fs.readFileSync(path.join(ROOT, 'src/pages/ProfileSettingsPage.tsx'), 'utf8');
  const planner = fs.readFileSync(path.join(ROOT, 'src/pages/PlannerPage.tsx'), 'utf8');
  for (const src of [onboarding, settings, planner]) {
    assert.match(src, /RHYTHM_OPTIONS/);
    assert.match(src, /planningDays\.js/);
  }
  assert.match(planner, /FIGURE_LIMITS\.planningDays/);
  assert.match(planner, /Custom days/);
  assert.doesNotMatch(onboarding, /<option value=\{3\}>3-Day Mini Run<\/option>/);
});

test('formatDayCount uses the singular for one day', () => {
  assert.equal(formatDayCount(1), '1 day');
  assert.equal(formatDayCount(3), '3 days');
  assert.equal(formatDayCount(30), '30 days');
  const onboarding = fs.readFileSync(path.join(ROOT, 'src/pages/OnboardingPage.tsx'), 'utf8');
  const homepage = fs.readFileSync(path.join(ROOT, 'src/pages/HomePage.tsx'), 'utf8');
  const planner = fs.readFileSync(path.join(ROOT, 'src/pages/PlannerPage.tsx'), 'utf8');
  assert.match(onboarding, /formatDayCount\(durationDays\)/);
  assert.doesNotMatch(onboarding, /across \$\{durationDays\} days/);
  assert.match(homepage, /formatDayCount\(activePlan\.durationDays\)/);
  assert.doesNotMatch(homepage, /activePlan\.durationDays\} days/);
  assert.match(planner, /formatDayCount/);
});

test('day labels stay unique and fill weekdays for short plans', () => {
  assert.deepEqual(dayLabelsFor(1), ['Mon']);
  assert.deepEqual(dayLabelsFor(3, ['Wed', 'Fri']), ['Wed', 'Fri', 'Mon']);
  assert.deepEqual(dayLabelsFor(7), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  const month = dayLabelsFor(30);
  assert.equal(month.length, 30);
  assert.equal(month[0], 'Day 1');
  assert.equal(month[29], 'Day 30');
  assert.equal(new Set(month).size, 30);
  assert.equal(clampPlanDays(0), 1);
  assert.equal(clampPlanDays(45), MAX_PLAN_DAYS);
});

test('custom days field allows empty text while typing and validates 1–31 on blur', () => {
  const days = createFigureSession({ initial: 7, ...FIGURE_LIMITS.planningDays, noun: 'Days' });
  days.change('');
  assert.equal(days.text, '');
  assert.equal(days.isValid, false);
  assert.equal(days.errorVisible, null, 'no message until blur or submit');
  days.blur();
  assert.equal(days.errorVisible, 'Enter a number');

  days.change('0');
  days.blur();
  assert.equal(days.errorVisible, 'Days must be at least 1');
  assert.equal(days.submit(), false);

  days.change('32');
  days.blur();
  assert.equal(days.errorVisible, 'Days must be at most 31');
  assert.equal(days.submit(), false);

  days.change('30');
  assert.equal(days.value, 30);
  assert.equal(days.submit(), true);
});

test('the list total stays within budget for daily through monthly rhythms at tiny and generous sample-price budgets', () => {
  const household = { householdAdults: 2, householdChildren: 2 };
  assert.equal(householdServings(2, 2), 4); // 3.3 portions round up
  for (const days of RHYTHM_DAYS) {
    for (const budget of [2000, 200000]) {
      const r = generatePlan(base({ totalBudget: budget, durationDays: days, ...household }), undefined, `cap-${days}-${budget}`);
      assert.ok(
        r.plan.estimatedMaxTotal <= budget,
        `${days}d ₦${budget}: max ₦${r.plan.estimatedMaxTotal} exceeds the budget`
      );
      assert.equal(r.isOverBudget, false);
      const lineSum = r.groceryItems.reduce((s, g) => s + g.lineTotalMax, 0);
      assert.equal(r.plan.estimatedMaxTotal, lineSum);
      if (budget === 2000) {
        assert.equal(r.requestedPlanFits, false);
        assert.ok(r.budgetMessage);
        assert.match(r.budgetMessage!, /sample prices/i);
        assert.ok(r.minimumBudgetNeeded > budget);
        assert.ok(r.budgetMessage!.includes(`₦${r.minimumBudgetNeeded.toLocaleString('en-NG')}`));
        assert.match(r.budgetMessage!, new RegExp(`requested ${days}-day plan`));
      }
    }
  }
});

test('a generous monthly budget keeps all 30 days and does not clamp to 14', () => {
  const r = generatePlan(
    base({ totalBudget: 500000, durationDays: 30, householdAdults: 2, householdChildren: 2 }),
    undefined,
    'month-full'
  );
  assert.equal(r.requestedPlanFits, true);
  assert.equal(r.budgetMessage, null);
  assert.equal(r.plan.durationDays, 30);
  assert.equal(r.plan.selectedDays.length, 30);
  assert.equal(r.meals.length, 90);
  assert.ok(r.plan.estimatedMaxTotal <= 500000);
  assert.ok(r.minimumBudgetNeeded > 74025, '30-day minimum must exceed the old 14-day cap minimum');
});

test('portions scale up with household size at the same rhythm', () => {
  const small = generatePlan(
    base({ totalBudget: 200000, durationDays: 7, householdAdults: 1, householdChildren: 0 }),
    undefined,
    'hh-small'
  );
  const large = generatePlan(
    base({ totalBudget: 200000, durationDays: 7, householdAdults: 2, householdChildren: 2 }),
    undefined,
    'hh-large'
  );
  assert.equal(small.plan.durationDays, 7);
  assert.equal(large.plan.durationDays, 7);
  assert.ok(small.meals.length > 0 && large.meals.length > 0);
  const food = (items: typeof small.groceryItems) =>
    items.filter((g) => g.name !== 'Market Transport, Pepper Grinding & Gas Reserve');
  const smallQty = food(small.groceryItems).reduce((s, g) => s + g.quantity, 0);
  const largeQty = food(large.groceryItems).reduce((s, g) => s + g.quantity, 0);
  assert.ok(largeQty > smallQty, `expected larger household qty ${largeQty} > ${smallQty}`);
  assert.ok(large.plan.estimatedMaxTotal > small.plan.estimatedMaxTotal);
});

test('price staleness stays at 14 days and is unchanged by plan length', () => {
  assert.equal(STALE_AFTER_DAYS, 14);
  const freshness = fs.readFileSync(path.join(ROOT, 'src/lib/marketFreshness.ts'), 'utf8');
  assert.match(freshness, /STALE_AFTER_DAYS = 14/);
  const now = new Date();
  const iso = (daysAgo: number) => new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  assert.equal(isOlderThan14Days(iso(14)), false);
  assert.equal(isOlderThan14Days(iso(15)), true);
});
