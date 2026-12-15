import { FOOD_CATALOG } from '../data/nigerianCatalog.js';
import type { DietType, FoodCatalogItem, MealPeriod, MealTemplate } from '../types/chowkart';
import { avoidingCondition, savedHealthConditions } from './healthConditions.js';
import { isRecipeEligibleForPlanning } from './recipeQuality.js';

/**
 * Deterministic dietary, allergen, and dislike safety engine shared by the
 * planner, nutrition helpers, Chowie server-side tool validator, and Chowie
 * client-side apply/render guards (SRS FR-23, FR-24, FR-44).
 */

export interface SafetyProfile {
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  /** Saved health conditions (e.g. "diabetes"); foods a condition avoids are treated as unsafe. */
  healthConditions?: string[];
}

export interface SafetyCheckResult {
  safe: boolean;
  reason?: string;
}

export interface SafeMealResolution {
  ok: boolean;
  template?: MealTemplate;
  reason?: string;
}

/**
 * Canonical allergen groups and Nigerian + standard food keywords.
 * Used both to expand user-entered allergy terms (e.g. "peanuts" -> "nuts",
 * "seafood" -> "fish" + "shellfish") and to catch free-text food/meal names
 * that are not yet in FOOD_CATALOG.
 */
const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  fish: [
    'fish', 'titus', 'mackerel', 'panla', 'hake', 'stockfish', 'okporoko', 'catfish',
    'croaker', 'tilapia', 'sardine', 'sardines', 'kote', 'shawa', 'bonga', 'mangala',
    'eja', 'dry fish', 'smoked fish', 'iced fish', 'dried fish', 'tuna', 'salmon',
  ],
  shellfish: [
    'shellfish', 'crayfish', 'prawn', 'prawns', 'shrimp', 'shrimps', 'crab', 'lobster',
    'periwinkle', 'isam', 'snail', 'clam', 'oyster', 'mussel', 'squid',
  ],
  nuts: [
    'nut', 'nuts', 'peanut', 'peanuts', 'groundnut', 'groundnuts', 'kuli-kuli', 'kulikuli',
    'cashew', 'almond', 'walnut', 'ukpa', 'asala', 'epa', 'geda', 'miyan geda',
    'tiger nut', 'tigernut', 'hazelnut', 'pistachio', 'pecan',
  ],
  dairy: [
    'dairy', 'milk', 'cheese', 'wara', 'butter', 'yoghurt', 'yogurt', 'cream', 'whey',
    'lactose', 'evaporated milk', 'condensed milk', 'peak milk', 'nunu', 'nono',
    'fura da nono', 'ghee', 'casein',
  ],
  eggs: ['egg', 'eggs', 'omelette', 'omelet', 'mayonnaise', 'mayo'],
  gluten: [
    'gluten', 'wheat', 'bread', 'agege', 'pasta', 'spaghetti', 'macaroni', 'noodle',
    'noodles', 'indomie', 'semovita', 'semolina', 'semo', 'flour', 'couscous',
    'chin chin', 'puff puff', 'meat pie', 'buns', 'barley', 'rye',
  ],
  soy: ['soy', 'soya', 'tofu', 'awara', 'beske', 'soybean', 'soybeans', 'soy sauce'],
  sesame: ['sesame', 'beniseed', 'ridi', 'tahini'],
};

const ALLERGEN_GROUP_ALIASES: Record<string, string[]> = {
  seafood: ['fish', 'shellfish'],
  fish: ['fish'],
  shellfish: ['shellfish'],
  crayfish: ['shellfish'],
  shrimp: ['shellfish'],
  shrimps: ['shellfish'],
  prawn: ['shellfish'],
  prawns: ['shellfish'],
  nut: ['nuts'],
  nuts: ['nuts'],
  peanut: ['nuts'],
  peanuts: ['nuts'],
  groundnut: ['nuts'],
  groundnuts: ['nuts'],
  'tree nuts': ['nuts'],
  dairy: ['dairy'],
  milk: ['dairy'],
  lactose: ['dairy'],
  egg: ['eggs'],
  eggs: ['eggs'],
  gluten: ['gluten'],
  wheat: ['gluten'],
  soy: ['soy'],
  soya: ['soy'],
  sesame: ['sesame'],
  beniseed: ['sesame'],
};

const MEAT_KEYWORDS = [
  'beef', 'chicken', 'turkey', 'goat', 'goat meat', 'ram', 'mutton', 'lamb',
  'pork', 'bacon', 'ham', 'lard', 'suya', 'kilishi', 'kpomo', 'ponmo', 'shaki',
  'tripe', 'gizzard', 'liver', 'kidney', 'sausage', 'corned beef', 'meat', 'assorted meat',
  'bush meat', 'cow leg', 'bokoto', 'asun',
];

const DIET_FORBIDDEN_KEYWORDS: Record<Exclude<DietType, 'none'>, string[]> = {
  vegetarian: [...MEAT_KEYWORDS, ...ALLERGEN_KEYWORDS.fish, ...ALLERGEN_KEYWORDS.shellfish],
  vegan: [
    ...MEAT_KEYWORDS,
    ...ALLERGEN_KEYWORDS.fish,
    ...ALLERGEN_KEYWORDS.shellfish,
    ...ALLERGEN_KEYWORDS.dairy,
    ...ALLERGEN_KEYWORDS.eggs,
    'honey',
  ],
  pescatarian: [...MEAT_KEYWORDS],
  halal: ['pork', 'bacon', 'ham', 'lard', 'prosciutto', 'pepperoni', 'alcohol', 'wine', 'beer', 'rum'],
};

const DIET_FORBIDDEN_TAGS: Record<Exclude<DietType, 'none'>, string[]> = {
  vegetarian: ['fish', 'shellfish'],
  vegan: ['fish', 'shellfish', 'dairy', 'eggs'],
  pescatarian: [],
  halal: [],
};

export function normalizeSafetyList(values: readonly string[] | undefined | null): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function normalizeSafetyProfile(profile: Partial<SafetyProfile> | undefined | null): SafetyProfile {
  return {
    dietType: profile?.dietType || 'none',
    allergies: normalizeSafetyList(profile?.allergies),
    dislikes: normalizeSafetyList(profile?.dislikes),
    healthConditions: savedHealthConditions({ healthConditions: profile?.healthConditions }),
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const termRegexCache = new Map<string, RegExp>();

/**
 * Plural-aware word-boundary match so "egg" matches "Eggs" or "Boiled Egg"
 * without falsely matching "Eggplant", and "tomato" matches "Fresh Tomatoes".
 */
function textContainsTerm(text: string, term: string): boolean {
  const hay = text.toLowerCase();
  const needle = term.toLowerCase().trim();
  if (!needle) return false;
  let re = termRegexCache.get(needle);
  if (!re) {
    re = new RegExp(`(?<![a-z0-9])${escapeRegExp(needle)}(?:e?s)?(?![a-z0-9])`, 'i');
    termRegexCache.set(needle, re);
  }
  return re.test(hay);
}

/** Expand a user allergy term into canonical allergen tag(s) and matching keywords. */
function expandAllergyTerm(rawTerm: string): { canonicalTags: string[]; keywords: string[] } {
  const term = rawTerm.toLowerCase().trim();
  const canonicalTags = new Set<string>();
  const keywords = new Set<string>([term]);

  const direct = ALLERGEN_GROUP_ALIASES[term];
  if (direct) {
    for (const tag of direct) canonicalTags.add(tag);
  }

  for (const [group, words] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (term === group || words.includes(term)) {
      canonicalTags.add(group);
    }
  }

  for (const tag of canonicalTags) {
    keywords.add(tag);
    for (const w of ALLERGEN_KEYWORDS[tag] || []) keywords.add(w);
  }

  return { canonicalTags: [...canonicalTags], keywords: [...keywords] };
}

function findCatalogFood(
  itemName: string,
  extraFoods?: readonly FoodCatalogItem[]
): FoodCatalogItem | undefined {
  const target = itemName.trim().toLowerCase();
  if (!target) return undefined;

  const pools: readonly (readonly FoodCatalogItem[])[] = extraFoods?.length
    ? [extraFoods, FOOD_CATALOG]
    : [FOOD_CATALOG];

  for (const pool of pools) {
    const exact = pool.find((f) => f.name.trim().toLowerCase() === target);
    if (exact) return exact;
  }

  for (const pool of pools) {
    const aliasHit = pool.find((f) =>
      f.localAliases.some((a) => a.trim().toLowerCase() === target)
    );
    if (aliasHit) return aliasHit;
  }

  return undefined;
}

/**
 * Deterministic safety check for any food item (known catalog food, starter/DB
 * food, or free-text AI-proposed item name).
 */
export function checkFoodSafety(
  itemName: string,
  rawSafety: SafetyProfile,
  extraFoods?: readonly FoodCatalogItem[]
): SafetyCheckResult {
  const trimmed = String(itemName || '').trim();
  if (!trimmed) return { safe: false, reason: 'Empty food item name.' };

  const safety = normalizeSafetyProfile(rawSafety);
  if (
    safety.dietType === 'none' &&
    safety.allergies.length === 0 &&
    safety.dislikes.length === 0 &&
    !safety.healthConditions?.length
  ) {
    return { safe: true };
  }

  const food = findCatalogFood(trimmed, extraFoods);
  const searchableTexts = food
    ? [trimmed, food.name, ...food.localAliases]
    : [trimmed];
  const foodAllergenTags = new Set((food?.allergenTags || []).map((t) => t.toLowerCase().trim()));

  // 1. Diet restrictions (catalog exclusions + allergen-tag rules + free-text keywords for uncataloged foods)
  if (safety.dietType !== 'none') {
    if (food?.dietaryExclusion.includes(safety.dietType)) {
      return { safe: false, reason: `"${trimmed}" conflicts with your ${safety.dietType} diet.` };
    }
    for (const badTag of DIET_FORBIDDEN_TAGS[safety.dietType]) {
      if (foodAllergenTags.has(badTag)) {
        return { safe: false, reason: `"${trimmed}" contains ${badTag}, which conflicts with your ${safety.dietType} diet.` };
      }
    }
    if (!food) {
      const normalized = trimmed.toLowerCase();
      for (const kw of DIET_FORBIDDEN_KEYWORDS[safety.dietType]) {
        // Nigerian "Honey Beans (Oloyin)" is a vegan cowpea variety, not bee honey.
        if (kw === 'honey' && /\bhoney\s+beans?\b/i.test(normalized)) continue;
        if (textContainsTerm(trimmed, kw)) {
          return { safe: false, reason: `"${trimmed}" conflicts with your ${safety.dietType} diet.` };
        }
      }
    }
  }

  // 2. Allergies (canonical tags + expanded Nigerian synonyms + word-boundary matching)
  for (const allergy of safety.allergies) {
    const { canonicalTags, keywords } = expandAllergyTerm(allergy);
    if (canonicalTags.some((t) => foodAllergenTags.has(t))) {
      return { safe: false, reason: `"${trimmed}" conflicts with your "${allergy}" allergy.` };
    }
    for (const foodTag of foodAllergenTags) {
      if (foodTag === allergy || textContainsTerm(foodTag, allergy) || textContainsTerm(allergy, foodTag)) {
        return { safe: false, reason: `"${trimmed}" conflicts with your "${allergy}" allergy.` };
      }
    }
    if (keywords.some((kw) => searchableTexts.some((txt) => textContainsTerm(txt, kw)))) {
      return { safe: false, reason: `"${trimmed}" conflicts with your "${allergy}" allergy.` };
    }
  }

  // 3. Dislikes (canonical tags + word-boundary match against item name & aliases)
  for (const dislike of safety.dislikes) {
    const { canonicalTags, keywords } = expandAllergyTerm(dislike);
    if (
      canonicalTags.some((t) => foodAllergenTags.has(t)) ||
      keywords.some((kw) => searchableTexts.some((txt) => textContainsTerm(txt, kw)))
    ) {
      return { safe: false, reason: `"${trimmed}" matches your disliked food "${dislike}".` };
    }
  }

  // 4. Health conditions (foods a saved condition says to avoid, e.g. sugar for diabetes)
  const condition = avoidingCondition(searchableTexts, safety.healthConditions);
  if (condition) {
    return { safe: false, reason: `"${trimmed}" is a food to avoid with ${condition.toLowerCase()}.` };
  }

  return { safe: true };
}

/**
 * Deterministic safety check for a recipe/meal template: inspects recipe tags,
 * recipe name, and every single ingredient (resolved against core + DB foods).
 */
export function checkMealSafety(
  meal: MealTemplate,
  rawSafety: SafetyProfile,
  extraFoods?: readonly FoodCatalogItem[]
): SafetyCheckResult {
  const safety = normalizeSafetyProfile(rawSafety);
  if (
    safety.dietType === 'none' &&
    safety.allergies.length === 0 &&
    safety.dislikes.length === 0 &&
    !safety.healthConditions?.length
  ) {
    return { safe: true };
  }

  if (safety.dietType !== 'none' && !meal.dietTags.includes(safety.dietType)) {
    return { safe: false, reason: `"${meal.name}" is not compatible with your ${safety.dietType} diet.` };
  }

  const mealAllergenTags = new Set((meal.allergenTags || []).map((t) => t.toLowerCase().trim()));
  const mealDislikeTags = new Set((meal.dislikeTags || []).map((t) => t.toLowerCase().trim()));

  for (const allergy of safety.allergies) {
    const { canonicalTags, keywords } = expandAllergyTerm(allergy);
    if (
      canonicalTags.some((t) => mealAllergenTags.has(t)) ||
      [...mealAllergenTags].some((tag) => tag === allergy || textContainsTerm(tag, allergy) || textContainsTerm(allergy, tag)) ||
      keywords.some((kw) => textContainsTerm(meal.name, kw))
    ) {
      return { safe: false, reason: `"${meal.name}" conflicts with your "${allergy}" allergy.` };
    }
  }

  for (const dislike of safety.dislikes) {
    if (
      [...mealDislikeTags].some((dTag) => dTag === dislike || textContainsTerm(dTag, dislike) || textContainsTerm(dislike, dTag)) ||
      textContainsTerm(meal.name, dislike)
    ) {
      return { safe: false, reason: `"${meal.name}" matches your dislike "${dislike}".` };
    }
  }

  for (const ing of meal.ingredients) {
    const check = checkFoodSafety(ing.itemName, safety, extraFoods);
    if (!check.safe) {
      return {
        safe: false,
        reason: `"${meal.name}" contains ${ing.itemName}: ${check.reason}`,
      };
    }
  }

  // Guard mis-tagged custom recipes whose name explicitly mentions a diet-forbidden food.
  if (safety.dietType !== 'none') {
    for (const kw of DIET_FORBIDDEN_KEYWORDS[safety.dietType]) {
      if (kw === 'honey' && /\bhoney\s+beans?\b/i.test(meal.name)) continue;
      if (textContainsTerm(meal.name, kw)) {
        return { safe: false, reason: `"${meal.name}" conflicts with your ${safety.dietType} diet.` };
      }
    }
  }

  return { safe: true };
}

/**
 * Resolve a proposed meal swap name against the user's available recipe pool
 * (core + DB starter/custom recipes).
 *
 * Never falls back to `SAMPLE_MEAL_TEMPLATES[0]` (which contains fish!).
 * Rejects any meal that is unknown, incompatible with the target period, or
 * violates allergies, diet, or dislikes.
 */
export function resolveSafeMealTemplate(
  mealName: string,
  period: MealPeriod | string | undefined,
  rawSafety: SafetyProfile,
  templates: readonly MealTemplate[],
  extraFoods?: readonly FoodCatalogItem[]
): SafeMealResolution {
  const query = String(mealName || '').trim().toLowerCase();
  if (!query) return { ok: false, reason: 'Meal name is empty.' };

  const exactMatches = templates.filter((t) => t.name.trim().toLowerCase() === query);
  const partialMatches =
    exactMatches.length > 0
      ? exactMatches
      : templates.filter(
          (t) =>
            t.name.trim().toLowerCase().includes(query) ||
            query.includes(t.name.trim().toLowerCase())
        );

  if (partialMatches.length === 0) {
    return {
      ok: false,
      reason: `"${mealName}" is not a verified recipe in your ChowKart catalogue, so its ingredients cannot be checked for allergies.`,
    };
  }

  let firstUnsafeReason: string | undefined;
  let firstQualityReason: string | undefined;
  let periodMismatchMeal: string | undefined;

  for (const candidate of partialMatches) {
    if (!isRecipeEligibleForPlanning(candidate)) {
      if (!firstQualityReason) firstQualityReason = `\"${candidate.name}\" has unresolved recipe quality findings and cannot be selected.`;
      continue;
    }
    const safety = checkMealSafety(candidate, rawSafety, extraFoods);
    if (!safety.safe) {
      if (!firstUnsafeReason) firstUnsafeReason = safety.reason;
      continue;
    }
    if (period && !candidate.periods.includes(period as MealPeriod)) {
      if (!periodMismatchMeal) periodMismatchMeal = candidate.name;
      continue;
    }
    return { ok: true, template: candidate };
  }

  if (firstUnsafeReason) return { ok: false, reason: firstUnsafeReason };
  if (firstQualityReason) return { ok: false, reason: firstQualityReason };
  if (periodMismatchMeal && period) {
    return {
      ok: false,
      reason: `"${periodMismatchMeal}" is not a ${period} meal.`,
    };
  }
  return { ok: false, reason: `No safe recipe matched "${mealName}".` };
}

/**
 * Shared validator for any Chowie proposed action — used both on the server
 * before returning confirmation cards and on the client before rendering or
 * applying saved confirmation cards.
 */
export function checkProposedActionSafety(
  action: { type: string; payload: Record<string, unknown> },
  rawSafety: SafetyProfile,
  templates: readonly MealTemplate[],
  extraFoods?: readonly FoodCatalogItem[]
): SafetyCheckResult {
  const p = action.payload || {};

  if (action.type === 'propose_add_grocery_item') {
    return checkFoodSafety(String(p.name || ''), rawSafety, extraFoods);
  }
  if (action.type === 'propose_replace_grocery_item') {
    return checkFoodSafety(String(p.newItemName || ''), rawSafety, extraFoods);
  }
  if (action.type === 'propose_swap_meal') {
    const res = resolveSafeMealTemplate(
      String(p.newMealName || ''),
      typeof p.period === 'string' ? p.period : undefined,
      rawSafety,
      templates,
      extraFoods
    );
    return res.ok ? { safe: true } : { safe: false, reason: res.reason };
  }

  return { safe: true };
}

type FoodRuleSource = {
  dietType?: DietType | null;
  allergies?: readonly string[] | null;
  dislikes?: readonly string[] | null;
} | null | undefined;

/**
 * The diet, allergies and dislikes every screen should filter by.
 *
 * The profile is the source of truth. A plan keeps a copy taken when it was
 * built, and that copy goes stale when the profile changes later; screens that
 * read it first kept suggesting eggs and fish after Funke had saved them as
 * allergies. Allergies from both are kept, so one is never dropped by mistake;
 * diet and dislikes follow the profile once it has loaded.
 */
export function currentFoodRules(
  profile: FoodRuleSource,
  plan: FoodRuleSource
): { dietType: DietType; allergies: string[]; dislikes: string[] } {
  const profileLoaded = Boolean(profile);
  return {
    dietType: (profileLoaded ? profile?.dietType : plan?.dietType) || plan?.dietType || 'none',
    allergies: normalizeSafetyList([...(profile?.allergies || []), ...(plan?.allergies || [])]),
    dislikes: normalizeSafetyList(profileLoaded ? profile?.dislikes : plan?.dislikes),
  };
}
