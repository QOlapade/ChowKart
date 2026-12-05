import type { MealTemplate, UserProfile } from '../types/chowkart';

export const HEALTH_DISCLAIMER = 'General guidance, not medical advice. Follow your doctor or dietitian’s advice.';

interface HealthRule {
  label: string;
  /** Foods that are left out of every plan and every swap. */
  avoid: string[];
  /** Foods and cooking methods a dish is "limited" for; limited dishes appear far less often. */
  limit: string[];
  limitDish?: RegExp;
  tip: string;
}

/** Edit this table to change what each condition avoids or limits. Names are catalogue food names. */
export const HEALTH_RULES = {
  hypertension: {
    label: 'High blood pressure',
    avoid: ['Instant Noodles (Super Pack)'],
    limit: ['Smoked Catfish (Dried)', 'Stockfish (Okporoko)', 'Sardines (Tin)', 'Locust Beans (Iru / Dawadawa)'],
    tip: 'Use less salt and fewer seasoning cubes, and taste before adding more.',
  },
  diabetes: {
    label: 'Diabetes or high blood sugar',
    avoid: ['Sugar (500g Pack)'],
    limit: [
      'Rice (Local / Long Grain)', 'Agege / Sliced Bread (Loaf)', 'Garri (Ijebu / Yellow)', 'Ripe Plantain', 'Spaghetti (500g Pack)',
      'Semovita / Wheat Flour (1kg)', 'Poundo Yam Flour (1kg)', 'Fufu / Akpu (Wet Wrap)', 'Amala Flour (Elubo Isu)', 'Ogi / Akamu (Fresh Pap Wrap)',
      'Custard Powder (400g)', 'Roasted Groundnut & Milk Sachet',
    ],
    tip: 'Keep rice, swallow and bread portions small, and fill half the plate with vegetables or beans.',
  },
  ulcer: {
    label: 'Ulcer or acid reflux',
    avoid: ['Pepper Soup Spice (Sachet)'],
    limit: ['Tea Bags (Lipton, 25-Pack)', 'Sweet Oranges', 'Pineapple'],
    limitDish: /pepper|fried|akara|dodo|suya/i,
    tip: 'Go easy on hot pepper, avoid frying where you can, and skip fizzy drinks.',
  },
} satisfies Record<string, HealthRule>;

export type HealthCondition = keyof typeof HEALTH_RULES;
export const HEALTH_CONDITIONS = Object.keys(HEALTH_RULES) as HealthCondition[];

const rulesFor = (conditions: readonly string[] | undefined): HealthRule[] =>
  (conditions ?? []).filter((c): c is HealthCondition => c in HEALTH_RULES).map((c) => HEALTH_RULES[c]);

export function savedHealthConditions(profile: Pick<UserProfile, 'healthConditions'> | null | undefined): HealthCondition[] {
  return (profile?.healthConditions ?? []).filter((c): c is HealthCondition => c in HEALTH_RULES);
}

/** True when the recipe has a food this condition should never get. */
export function hasAvoidedFood(t: Pick<MealTemplate, 'ingredients'>, conditions: readonly string[] | undefined): boolean {
  return rulesFor(conditions).some((r) => t.ingredients.some((i) => r.avoid.includes(i.itemName)));
}

/**
 * The label of the first saved condition that avoids this food, or null.
 * Matches the catalogue name or any of its local names, ignoring case.
 */
export function avoidingCondition(foodNames: readonly string[], conditions: readonly string[] | undefined): string | null {
  const names = new Set(foodNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean));
  if (names.size === 0) return null;
  const rule = rulesFor(conditions).find((r) => r.avoid.some((a) => names.has(a.toLowerCase())));
  return rule ? rule.label : null;
}

/** True when the recipe has a food or cooking method this condition should limit. */
export function isLimitedDish(t: Pick<MealTemplate, 'name' | 'ingredients'>, conditions: readonly string[] | undefined): boolean {
  return rulesFor(conditions).some((r) => r.limitDish?.test(t.name) || t.ingredients.some((i) => r.limit.includes(i.itemName)));
}

export function healthTips(conditions: readonly string[] | undefined): string[] {
  return rulesFor(conditions).map((r) => r.tip);
}

/** The notice for a finished plan: how many meals still include a limited dish, and why. */
export function healthNote(
  meals: { name: string }[],
  templates: Pick<MealTemplate, 'name' | 'ingredients'>[],
  conditions: readonly string[] | undefined,
  budget: number
): string | null {
  if (!rulesFor(conditions).length) return null;
  const byName = new Map(templates.map((t) => [t.name, t]));
  const n = meals.filter((m) => byName.has(m.name) && isLimitedDish(byName.get(m.name)!, conditions)).length;
  if (n === 0) return null;
  return `To stay within ₦${Math.round(budget).toLocaleString('en-NG')}, ${n} of ${meals.length} meals still include foods your health guidance says to limit. A higher budget leaves more room.`;
}
