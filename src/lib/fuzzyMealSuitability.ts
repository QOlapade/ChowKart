/**
 * Phase 2 Mamdani fuzzy inference for contextual meal suitability.
 *
 * This is a soft ranking layer only. It must only receive recipes that have
 * passed Phase 1 eligibility and must never override safety or hard planner
 * constraints. Inputs are normalised to 0..100 and the output is transparent,
 * deterministic and independent of external model calls.
 */

export interface MealSuitabilityInputs {
  nutritionFit: number;
  budgetFit: number;
  varietyFit: number;
  preferenceFit: number;
  convenienceFit: number;
}

export interface MealSuitabilityResult {
  score: number;
  inputs: MealSuitabilityInputs;
  label: 'low' | 'moderate' | 'high';
}

type Term = 'low' | 'medium' | 'high';
type OutputTerm = 'low' | 'moderate' | 'high';

const clamp = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;

function triangle(x: number, a: number, b: number, c: number): number {
  if (x <= a || x >= c) return 0;
  if (x === b) return 1;
  return x < b ? (x - a) / (b - a) : (c - x) / (c - b);
}

function membership(value: number, term: Term): number {
  if (term === 'low') return value <= 0 ? 1 : value >= 50 ? 0 : (50 - value) / 50;
  if (term === 'high') return value >= 100 ? 1 : value <= 50 ? 0 : (value - 50) / 50;
  return triangle(value, 0, 50, 100);
}

function outputMembership(value: number, term: OutputTerm): number {
  if (term === 'low') return value <= 0 ? 1 : value >= 50 ? 0 : (50 - value) / 50;
  if (term === 'high') return value >= 100 ? 1 : value <= 50 ? 0 : (value - 50) / 50;
  return triangle(value, 0, 50, 100);
}

interface Rule {
  when: Partial<Record<keyof MealSuitabilityInputs, Term>>;
  then: OutputTerm;
}

const RULES: readonly Rule[] = [
  { when: { budgetFit: 'low' }, then: 'low' },
  { when: { nutritionFit: 'low', varietyFit: 'low' }, then: 'low' },
  { when: { nutritionFit: 'high', budgetFit: 'high', varietyFit: 'high' }, then: 'high' },
  { when: { nutritionFit: 'high', preferenceFit: 'high', budgetFit: 'medium' }, then: 'high' },
  { when: { varietyFit: 'high', preferenceFit: 'high', budgetFit: 'medium' }, then: 'high' },
  { when: { nutritionFit: 'medium', budgetFit: 'medium', varietyFit: 'medium' }, then: 'moderate' },
  { when: { preferenceFit: 'medium', convenienceFit: 'high', budgetFit: 'high' }, then: 'moderate' },
  { when: { nutritionFit: 'low', budgetFit: 'medium' }, then: 'low' },
  { when: { convenienceFit: 'low', preferenceFit: 'low' }, then: 'low' },
];

const INPUT_KEYS: (keyof MealSuitabilityInputs)[] = [
  'nutritionFit', 'budgetFit', 'varietyFit', 'preferenceFit', 'convenienceFit',
];

/** Mamdani min-AND, max aggregation and centroid defuzzification. */
export function inferMealSuitability(input: MealSuitabilityInputs): MealSuitabilityResult {
  const inputs: MealSuitabilityInputs = {
    nutritionFit: clamp(input.nutritionFit),
    budgetFit: clamp(input.budgetFit),
    varietyFit: clamp(input.varietyFit),
    preferenceFit: clamp(input.preferenceFit),
    convenienceFit: clamp(input.convenienceFit),
  };

  const output = Array.from({ length: 101 }, (_, i) => i);
  const aggregate = output.map(() => 0);

  for (const rule of RULES) {
    const memberships = Object.entries(rule.when).map(([key, term]) =>
      membership(inputs[key as keyof MealSuitabilityInputs], term as Term)
    );
    const strength = memberships.length ? Math.min(...memberships) : 0;
    if (strength <= 0) continue;
    for (let i = 0; i < output.length; i += 1) {
      aggregate[i] = Math.max(
        aggregate[i],
        Math.min(strength, outputMembership(output[i], rule.then))
      );
    }
  }

  const area = aggregate.reduce((sum, degree) => sum + degree, 0);
  const score = area > 0
    ? aggregate.reduce((sum, degree, i) => sum + degree * output[i], 0) / area
    : 50;
  const rounded = Math.round(score * 100) / 100;
  return {
    score: rounded,
    inputs,
    label: rounded < 40 ? 'low' : rounded < 70 ? 'moderate' : 'high',
  };
}

/** Convert the crisp suitability score to a deliberately modest ranking adjustment. */
export function mealSuitabilityAdjustment(score: number): number {
  return (clamp(score) - 50) * 0.08;
}
