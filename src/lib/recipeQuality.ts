import type { MealIngredientSpec, MealPeriod } from '../types/chowkart';
import { classifyIngredient, classifyRecipeIngredients } from './foodOntology.js';

export interface RecipeQualityInput {
  name: string;
  ingredients: MealIngredientSpec[];
  periods?: MealPeriod[];
  cookingSteps?: string[];
  baseServings?: number;
}

export interface RecipeQualityIssue {
  code: 'pap-with-egg' | 'pap-with-fruit' | 'garri-with-groundnut';
  message: string;
}

export type RecipeQualityStatus = 'rejected' | 'needs-review' | 'eligible-for-planning';

export interface RecipeQualityFinding {
  code:
    | 'missing-name'
    | 'missing-ingredients'
    | 'invalid-quantity'
    | 'missing-unit'
    | 'missing-cooking-steps'
    | 'missing-meal-period'
    | 'meal-slot-mismatch'
    | 'invalid-serving-count'
    | 'unknown-ingredient'
    | RecipeQualityIssue['code'];
  severity: 'blocker' | 'warning';
  message: string;
}

export interface RecipeQualityAssessment {
  status: RecipeQualityStatus;
  score: number;
  findings: RecipeQualityFinding[];
  ontology: ReturnType<typeof classifyRecipeIngredients>;
}

/**
 * Pairing rules apply to the complete planned meal, not every ingredient
 * nested inside a composite dish. Egg inside moi moi is not a separate egg side.
 */
export function recipeQualityIssues(recipe: RecipeQualityInput): RecipeQualityIssue[] {
  const recipeIngredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  const ingredients = recipeIngredients.map((item) => String(item?.itemName ?? '').toLocaleLowerCase());
  const title = String(recipe.name ?? '').toLocaleLowerCase();
  const has = (pattern: RegExp) => ingredients.some((name) => pattern.test(name));
  const pap = /\b(ogi|akamu|pap)\b/.test(title) || has(/\b(ogi|akamu|pap)\b/);
  const compositeBeansCake = /\b(moi\s*moi|moin\s*moi|moin\s*moin|moinmoi|moinmoin)\b/.test(title);
  const explicitlySeparateEgg = /\b(with|and|plus)\s+(a\s+)?(boiled\s+|fried\s+)?eggs?\b|\begg\s+sauce\b/.test(title);
  const egg = has(/\beggs?\b/);
  const fruit = has(/banana|orange|pawpaw|papaya|pineapple|mango|watermelon|sweet fruit/);
  const garri = /\bgarri\b/.test(title) || has(/\bgarri\b/);
  const groundnut = ingredients.some((name) => /(groundnut|peanut)/.test(name) && !/oil/.test(name));
  const issues: RecipeQualityIssue[] = [];

  if (pap && egg && (!compositeBeansCake || explicitlySeparateEgg)) {
    issues.push({ code: 'pap-with-egg', message: 'Do not combine pap with a separate egg item. If egg is part of moi moi, name the moi moi as the accompanying dish.' });
  }
  if (pap && fruit) {
    issues.push({ code: 'pap-with-fruit', message: 'Do not pair pap with fruit in the same planned meal. Plan fruit separately as a snack.' });
  }
  if (garri && groundnut) {
    issues.push({ code: 'garri-with-groundnut', message: 'Do not combine garri and groundnut in one planned meal.' });
  }
  return issues;
}

export function isRecipeCombinationSensible(recipe: RecipeQualityInput): boolean {
  return recipeQualityIssues(recipe).length === 0;
}

/**
 * Three-level quality gate:
 * 1. Structural and pairing blockers reject a recipe.
 * 2. Missing metadata or unrecognised ingredients require human review.
 * 3. Only complete, classified and pairing-valid recipes are planning-eligible.
 *
 * A high score never overrides a blocker. Unknown ingredients are not guessed.
 */
export function assessRecipeQuality(recipe: RecipeQualityInput): RecipeQualityAssessment {
  const findings: RecipeQualityFinding[] = [];
  const add = (code: RecipeQualityFinding['code'], severity: RecipeQualityFinding['severity'], message: string) =>
    findings.push({ code, severity, message });

  const recipeName = String(recipe.name ?? '');
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  if (!recipeName.trim()) add('missing-name', 'blocker', 'Recipe name is required.');
  if (!ingredients.length) add('missing-ingredients', 'blocker', 'At least one ingredient is required.');

  for (const ingredient of ingredients) {
    const itemName = String(ingredient?.itemName ?? '');
    const unit = String(ingredient?.unit ?? '');
    if (!itemName.trim()) add('missing-ingredients', 'blocker', 'An ingredient has no name.');
    if (!Number.isFinite(ingredient?.baseQty) || Number(ingredient?.baseQty) <= 0) {
      add('invalid-quantity', 'blocker', `${itemName || 'An ingredient'} must have a quantity greater than zero.`);
    }
    if (!unit.trim()) add('missing-unit', 'blocker', `${itemName || 'An ingredient'} needs a unit.`);
  }

  for (const issue of recipeQualityIssues(recipe)) add(issue.code, 'blocker', issue.message);

  if (!Array.isArray(recipe.cookingSteps) || !recipe.cookingSteps.some((step) => String(step ?? '').trim())) {
    add('missing-cooking-steps', 'warning', 'Cooking instructions are missing or incomplete.');
  }
  const recipePeriods = Array.isArray(recipe.periods) ? recipe.periods : [];
  if (!recipePeriods.length) add('missing-meal-period', 'warning', 'Assign at least one suitable meal period.');
  else {
    const primaryConcepts = ingredients
      .map((ingredient) => classifyIngredient(String(ingredient?.itemName ?? '')).concept)
      .filter((concept) => concept && concept.roles.some((role) =>
        role === 'staple' || role === 'main-protein' || role === 'composite-dish' || role === 'beverage'
      ));
    const mismatched = primaryConcepts.filter((concept) =>
      !recipePeriods.some((period) => concept!.suitableMealSlots.includes(period))
    );
    if (mismatched.length) {
      const names = [...new Set(mismatched.map((concept) => concept!.canonicalName))];
      add('meal-slot-mismatch', 'warning', `The assigned meal period does not match the default meal-slot guidance for: ${names.join(', ')}. Review the recipe's intended serving period.`);
    }
  }
  if (!Number.isFinite(recipe.baseServings) || (recipe.baseServings ?? 0) <= 0) {
    add('invalid-serving-count', 'warning', 'A valid base serving count is needed for portion and grocery calculations.');
  }

  const ontology = classifyRecipeIngredients(ingredients.map((ingredient) => ({ itemName: String(ingredient?.itemName ?? '') })));
  for (const name of ontology.unknownIngredients) {
    add('unknown-ingredient', 'warning', `“${name}” is not yet mapped in the food ontology and needs classification review.`);
  }

  const blockers = findings.filter((finding) => finding.severity === 'blocker').length;
  const warnings = findings.filter((finding) => finding.severity === 'warning').length;
  const score = Math.max(0, 100 - blockers * 35 - warnings * 8);
  const status: RecipeQualityStatus = blockers > 0
    ? 'rejected'
    : warnings > 0
      ? 'needs-review'
      : 'eligible-for-planning';

  return { status, score, findings, ontology };
}

/** True only when the complete recipe passes every deterministic Phase 1 gate. */
export function isRecipeEligibleForPlanning(recipe: RecipeQualityInput): boolean {
  return assessRecipeQuality(recipe).status === 'eligible-for-planning';
}
