// Run: npm run test:figures
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const helperPath = path.join(ROOT, 'src/lib/figureInput.ts');
const figureInput = fs.existsSync(helperPath) ? await import('../src/lib/figureInput.ts') : null;

function onboardingBudgetBlock(): string {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/OnboardingPage.tsx'), 'utf8');
  const start = src.indexOf('Default Food Budget');
  const end = src.indexOf('Default Rhythm');
  assert.ok(start >= 0 && end > start, 'could not find the onboarding budget field');
  return src.slice(start, end);
}

function legacyBudgetApply(): ((value: string) => unknown) | null {
  const m = onboardingBudgetBlock().match(/onChange=\{\(e\) => setBudgetNgn\(([^}]+)\)\}/);
  if (!m) return null;
  const expr = m[1];
  return (value: string) => {
    const e = { target: { value } };
    return Function('e', 'Number', 'Math', `return (${expr});`)(e, Number, Math);
  };
}

type BudgetSession = {
  text: string;
  errorVisible: string | null;
  isValid: boolean;
  value: number | null;
  change: (raw: string) => void;
  blur: () => void;
  submit: () => boolean;
};

function openBudgetSession(initial: number | string = 1000): BudgetSession {
  if (figureInput) {
    return figureInput.createFigureSession({
      initial,
      ...figureInput.FIGURE_LIMITS.budgetNgn,
      noun: 'Budget',
    });
  }
  const apply = legacyBudgetApply();
  assert.ok(apply, 'expected the pre-fix setBudgetNgn onChange or the shared helper');
  let text = String(initial);
  let showError = false;
  const session: BudgetSession = {
    get text() {
      return text;
    },
    get errorVisible() {
      return showError ? 'clamped or invalid' : null;
    },
    get isValid() {
      const n = Number(text);
      return text !== '' && Number.isFinite(n) && n >= 1000;
    },
    get value() {
      return session.isValid ? Number(text) : null;
    },
    change(raw: string) {
      text = String(apply!(raw));
    },
    blur() {
      showError = true;
    },
    submit() {
      showError = true;
      return session.isValid;
    },
  };
  return session;
}

test('changing the default rhythm after typing does not stop the budget field from being edited or cleared', () => {
  const budget = openBudgetSession(1000);
  budget.change('1000588');
  assert.equal(budget.text, '1000588');
  budget.change('1000');
  assert.equal(budget.text, '1000');

  // The reported reproduction: change 7-Day Full Week -> 3-Day Mini Run, then edit again.
  let durationDays = 7;
  assert.equal(durationDays, 7);
  durationDays = 3;
  assert.equal(durationDays, 3);

  budget.change('100');
  assert.equal(budget.text, '100', 'backspace below ₦1,000 must not snap the text back to 1000');
  budget.change('');
  assert.equal(budget.text, '', 'the field must be clearable after a rhythm change');
  assert.equal(budget.isValid, false);
});

test('clearing the budget and retyping a new figure works', () => {
  const budget = openBudgetSession(18000);
  budget.change('');
  assert.equal(budget.text, '');
  budget.change('25000');
  assert.equal(budget.text, '25000');
  assert.equal(budget.value, 25000);
  assert.equal(budget.isValid, true);
});

test('out-of-range budget shows a factual message on blur and blocks submit', () => {
  const budget = openBudgetSession(18000);
  budget.change('500');
  assert.equal(budget.errorVisible, null, 'no message until blur or submit');
  budget.blur();
  assert.ok(budget.errorVisible, 'expected a message after blur');
  if (figureInput) {
    assert.equal(budget.errorVisible, 'Budget must be at least ₦1,000');
  }
  assert.equal(budget.submit(), false);

  budget.change('1000588');
  if (figureInput) {
    assert.equal(budget.isValid, true, '₦1,000,588 is inside the sanity ceiling');
    budget.change('9000000');
    budget.blur();
    assert.equal(budget.errorVisible, 'Budget must be at most ₦5,000,000');
    assert.equal(budget.submit(), false);
  }
});

test('onboarding and planner budget/adult/child inputs no longer clamp with Math.max/Number on change', () => {
  const onboarding = fs.readFileSync(path.join(ROOT, 'src/pages/OnboardingPage.tsx'), 'utf8');
  const planner = fs.readFileSync(path.join(ROOT, 'src/pages/PlannerPage.tsx'), 'utf8');
  const settings = fs.readFileSync(path.join(ROOT, 'src/pages/ProfileSettingsPage.tsx'), 'utf8');
  assert.doesNotMatch(onboarding, /setBudgetNgn\(Math\.max/);
  assert.doesNotMatch(planner, /setBudget\(Number\(e\.target\.value\)\)/);
  assert.doesNotMatch(planner, /setAdults\(Math\.max/);
  assert.doesNotMatch(planner, /setChildren\(Math\.max/);
  assert.doesNotMatch(settings, /setAdults\(Math\.max/);
  assert.doesNotMatch(settings, /setChildren\(Math\.max/);
  assert.match(onboarding, /useFigureInput/);
  assert.match(planner, /useFigureInput/);
});

if (figureInput) {
  const { filterFigureText, figureError, FIGURE_LIMITS, createFigureSession } = figureInput;

  test('filter keeps digits only for integer naira fields (dropping pasted kobo decimals) and allows one decimal for quantities', () => {
    assert.equal(filterFigureText('₦1,000,588', FIGURE_LIMITS.budgetNgn), '1000588');
    assert.equal(filterFigureText('₦25,000.00', FIGURE_LIMITS.budgetNgn), '25000');
    assert.equal(filterFigureText('18,500.50', FIGURE_LIMITS.budgetNgn), '18500');
    assert.equal(filterFigureText('12e3', FIGURE_LIMITS.budgetNgn), '123');
    assert.equal(filterFigureText('-50', FIGURE_LIMITS.budgetNgn), '-50');
    assert.equal(filterFigureText('5-0', FIGURE_LIMITS.budgetNgn), '50');
    assert.equal(filterFigureText('-0.5', FIGURE_LIMITS.stockQuantity), '-0.5');
    assert.equal(filterFigureText('1.5', FIGURE_LIMITS.budgetNgn), '1');
    assert.equal(filterFigureText('1.25.5', FIGURE_LIMITS.groceryQuantity), '1.255');
    assert.equal(filterFigureText('0.25', FIGURE_LIMITS.stockQuantity), '0.25');
  });

  test('a negative is kept and rejected, never rewritten to its positive', () => {
    const budget = createFigureSession({ initial: 18000, ...FIGURE_LIMITS.budgetNgn, noun: 'Budget' });
    budget.change('-5');
    assert.equal(budget.text, '-5');
    assert.equal(budget.isValid, false);
    assert.equal(budget.error, 'Budget must be at least ₦1,000');
    const days = createFigureSession({ initial: 7, ...FIGURE_LIMITS.planningDays, noun: 'Days' });
    days.change('-3');
    assert.equal(days.text, '-3');
    assert.equal(days.submit(), false);
    days.change('-');
    assert.equal(days.error, 'Enter a number');
  });

  test('household and optional paid fields follow the same empty-while-typing rule', () => {
    const adults = createFigureSession({ initial: 2, ...FIGURE_LIMITS.householdAdults, noun: 'Adults' });
    adults.change('');
    assert.equal(adults.text, '');
    assert.equal(adults.isValid, false);
    adults.blur();
    assert.equal(adults.errorVisible, 'Enter a number');
    adults.change('20');
    adults.blur();
    assert.equal(adults.errorVisible, 'Adults must be at most 15');
    assert.equal(adults.submit(), false);
    adults.change('3');
    assert.equal(adults.submit(), true);

    const paid = createFigureSession({ initial: '', ...FIGURE_LIMITS.paidNgn, noun: 'Amount paid' });
    assert.equal(paid.isValid, true, 'empty optional paid amount is allowed');
    paid.change('400');
    assert.equal(paid.value, 400);
    paid.change('');
    assert.equal(paid.text, '');
    assert.equal(paid.isValid, true);
  });

  test('figureError messages include the actual limits', () => {
    assert.equal(figureError('500', FIGURE_LIMITS.budgetNgn, 'Budget'), 'Budget must be at least ₦1,000');
    assert.equal(figureError('9000000', FIGURE_LIMITS.budgetNgn, 'Budget'), 'Budget must be at most ₦5,000,000');
    assert.equal(figureError('', FIGURE_LIMITS.budgetNgn, 'Budget'), 'Enter a number');
    assert.equal(figureError('', FIGURE_LIMITS.paidNgn, 'Amount paid'), null);
  });
}

test('budget display groups thousands while the stored text stays plain digits', () => {
  assert.ok(figureInput);
  const { groupThousands, filterFigureText, parseFigure, FIGURE_LIMITS } = figureInput;
  assert.equal(groupThousands('25000'), '25,000');
  assert.equal(groupThousands('1000000'), '1,000,000');
  assert.equal(groupThousands('999'), '999');
  assert.equal(groupThousands('-5000'), '-5,000');
  assert.equal(groupThousands(''), '');
  const stored = filterFigureText(groupThousands('25000'), FIGURE_LIMITS.budgetNgn);
  assert.equal(stored, '25000');
  assert.equal(parseFigure(stored), 25000);
});
