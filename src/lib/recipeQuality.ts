import type { MealIngredientSpec, MealPeriod } from '../types/chowkart';

export interface RecipeQualityInput {
  name: string;
  ingredients: MealIngredientSpec[];
  periods?: MealPeriod[];
}

export interface RecipeQualityIssue {
  code: 'pap-with-egg' | 'pap-with-fruit' | 'pap-with-plantain' | 'garri-with-groundnut';
  message: string;
}

/**
 * ChowKart's pairing rules describe a complete planned meal, not every
 * ingredient nested inside a composite dish. For example, egg used inside
 * moi moi does not mean pap is being served with a separate boiled egg.
 */
export function recipeQualityIssues(recipe: RecipeQualityInput): RecipeQualityIssue[] {
  const ingredients = recipe.ingredients.map((item) => item.itemName.toLocaleLowerCase());
  const title = recipe.name.toLocaleLowerCase();
  const has = (pattern: RegExp) => ingredients.some((name) => pattern.test(name));
  const pap = /\b(ogi|akamu|pap)\b/.test(title) ||
    has(/\b(ogi|akamu|pap)\b/);
  const compositeBeansCake = /\b(moi\s*moi|moin\s*moin|moinmoin)\b/.test(title);
  const egg = has(/\beggs?\b/);
  const fruit = has(/banana|orange|pawpaw|papaya|pineapple|mango|watermelon|sweet fruit/);
  const plantain = has(/plantain/);
  const garri = /\bgarri\b/.test(title) || has(/\bgarri\b/);
  const groundnut = has(/groundnut|peanut/);
  const issues: RecipeQualityIssue[] = [];

  if (pap && egg && !compositeBeansCake) {
    issues.push({ code: 'pap-with-egg', message: 'Do not combine pap with a separate egg item. If egg is part of moi moi, name the moi moi as the accompanying dish.' });
  }
  if (pap && fruit) {
    issues.push({ code: 'pap-with-fruit', message: 'Do not pair pap with fruit in the same planned meal. Plan fruit separately as a snack.' });
  }
  if (pap && plantain) {
    issues.push({ code: 'pap-with-plantain', message: 'Do not pair pap with plantain in the same planned meal. Choose a recognised pap accompaniment instead.' });
  }
  if (garri && groundnut) {
    issues.push({ code: 'garri-with-groundnut', message: 'Do not combine garri and groundnut in one planned meal.' });
  }
  return issues;
}

export function isRecipeCombinationSensible(recipe: RecipeQualityInput): boolean {
  return recipeQualityIssues(recipe).length === 0;
}
