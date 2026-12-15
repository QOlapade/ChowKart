/**
 * ChowKart food ontology, Phase 1 foundation.
 *
 * This is a versioned, deterministic knowledge layer. It describes foods and
 * their culinary/nutritional roles; it does not decide whether a complete meal
 * is culturally appropriate. Pairing policy remains in recipeQuality.ts.
 */

export type FoodFamily =
  | 'rice' | 'beans' | 'yam' | 'cassava' | 'maize' | 'plantain'
  | 'pasta' | 'bread' | 'other-staple' | 'animal-protein' | 'legume-protein'
  | 'vegetable' | 'fruit' | 'soup-base' | 'oil-fat' | 'seasoning'
  | 'dairy' | 'nut' | 'composite-dish' | 'other';

export type IngredientRole =
  | 'staple' | 'main-protein' | 'supporting-protein' | 'vegetable'
  | 'fruit' | 'soup-base' | 'sauce' | 'cooking-fat' | 'seasoning'
  | 'dairy' | 'nut' | 'composite-dish' | 'beverage' | 'snack';

export type NutrientGroup =
  | 'carbohydrate' | 'protein' | 'vegetable' | 'fruit' | 'fat'
  | 'dairy' | 'fibre' | 'micronutrient-source';

export type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export interface FoodConcept {
  id: string;
  canonicalName: string;
  aliases: readonly string[];
  family: FoodFamily;
  roles: readonly IngredientRole[];
  nutrientGroups: readonly NutrientGroup[];
  suitableMealSlots: readonly MealSlot[];
  composite?: boolean;
  notes?: string;
}

/**
 * Seed ontology for foods currently represented in ChowKart's Nigerian
 * catalogue and common Nigerian prepared dishes. Extend through reviewed data,
 * not by silently guessing from arbitrary user-entered strings.
 */
export const FOOD_ONTOLOGY: readonly FoodConcept[] = [
  { id: 'rice', canonicalName: 'Rice', aliases: ['Rice (Local / Long Grain)', 'Ofada Rice (Local)', 'local rice', 'long grain rice', 'ofada', 'white rice', 'jollof rice'], family: 'rice', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'beans', canonicalName: 'Beans', aliases: ['Honey Beans (Oloyin)', 'Black-Eyed Beans (Drum)', 'honey beans', 'oloyin', 'ewa', 'ewa oloyin', 'cowpea', 'black eyed peas', 'baked beans'], family: 'beans', roles: ['staple', 'main-protein'], nutrientGroups: ['carbohydrate', 'protein', 'fibre'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'yam', canonicalName: 'Yam', aliases: ['Yam (Medium Tuber)', 'puna yam', 'isu', 'white yam'], family: 'yam', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'cassava', canonicalName: 'Cassava', aliases: ['Garri (Ijebu / Yellow)', 'garri', 'eba', 'akpu', 'fufu', 'fufu / akpu (wet wrap)', 'abacha', 'abacha (dried cassava shreds)', 'cassava flakes', 'starch (usi)'], family: 'cassava', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'maize', canonicalName: 'Maize and maize porridge', aliases: ['Ogi / Akamu (Fresh Pap Wrap)', 'ogi', 'akamu', 'pap', 'eko', 'agidi', 'corn', 'fresh maize (cob)', 'maize flour (garin masara)', 'garin masara'], family: 'maize', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'plantain', canonicalName: 'Plantain', aliases: ['Ripe Plantain', 'ripe plantain', 'unripe plantain', 'dodo', 'boli'], family: 'plantain', roles: ['staple'], nutrientGroups: ['carbohydrate', 'fibre'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'pasta', canonicalName: 'Pasta and noodles', aliases: ['Spaghetti (500g Pack)', 'Instant Noodles (Super Pack)', 'spaghetti', 'macaroni', 'instant noodles', 'indomie'], family: 'pasta', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'bread', canonicalName: 'Bread', aliases: ['Agege / Sliced Bread (Loaf)', 'bread', 'agege bread', 'sliced bread', 'loaf'], family: 'bread', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast'] },
  { id: 'other-staple', canonicalName: 'Semolina and other cereal staples', aliases: ['Semovita / Wheat Flour (1kg)', 'semovita', 'semo', 'semolina', 'wheat flour', 'tuwo flour', 'amala flour (elubo isu)', 'poundo yam flour (1kg)', 'oats (500g pack)', 'millet (gero / hura)', 'custard powder (400g)'], family: 'other-staple', roles: ['staple'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'chicken', canonicalName: 'Chicken', aliases: ['Chicken (Frozen Cuts)', 'frozen chicken', 'chicken cuts', 'chicken laps', 'wings'], family: 'animal-protein', roles: ['main-protein'], nutrientGroups: ['protein'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'red-meat', canonicalName: 'Beef and red meat', aliases: ['Beef (With Bone)', 'Goat Meat', 'beef', 'goat meat', 'goat', 'mutton', 'assorted meat', 'shaki', 'ponmo', 'ponmo (cow skin)', 'kpomo', 'bacon', 'sausage'], family: 'animal-protein', roles: ['main-protein'], nutrientGroups: ['protein'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'fish', canonicalName: 'Finfish', aliases: ['Titus / Mackerel Fish', 'Panla / Hake Fish (Budget)', 'titus', 'mackerel', 'panla', 'hake', 'catfish', 'fresh catfish', 'smoked catfish (dried)', 'tilapia', 'croaker', 'stockfish', 'stockfish (okporoko)', 'okporoko', 'sardine', 'sardines (tin)'], family: 'animal-protein', roles: ['main-protein'], nutrientGroups: ['protein'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'shellfish', canonicalName: 'Shellfish and seafood', aliases: ['crayfish', 'ground crayfish', 'prawn', 'shrimp', 'periwinkle', 'periwinkle (shelled)', 'snail'], family: 'animal-protein', roles: ['supporting-protein'], nutrientGroups: ['protein'], suitableMealSlots: ['Lunch', 'Dinner'] },
  { id: 'egg', canonicalName: 'Egg', aliases: ['Eggs (Fresh Poultry)', 'eggs', 'boiled egg', 'fried egg', 'omelette'], family: 'animal-protein', roles: ['main-protein'], nutrientGroups: ['protein'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'akara', canonicalName: 'Akara', aliases: ['bean cake', 'bean fritters'], family: 'composite-dish', roles: ['composite-dish', 'main-protein'], nutrientGroups: ['protein', 'fibre'], suitableMealSlots: ['Breakfast', 'Snack'], composite: true, notes: 'Prepared legume dish; do not classify as a raw bean ingredient.' },
  { id: 'moi-moi', canonicalName: 'Moi moi', aliases: ['moin moi', 'moin moin', 'moinmoin', 'moi-moin', 'bean pudding'], family: 'composite-dish', roles: ['composite-dish', 'main-protein'], nutrientGroups: ['protein', 'fibre'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'], composite: true, notes: 'Prepared legume dish; egg or fish may be nested recipe ingredients.' },
  { id: 'ugu', canonicalName: 'Ugu', aliases: ['Ugu (Fluted Pumpkin Leaves)', 'fluted pumpkin leaves', 'ugu leaves'], family: 'vegetable', roles: ['vegetable'], nutrientGroups: ['vegetable', 'fibre', 'micronutrient-source'], suitableMealSlots: ['Lunch', 'Dinner'] },
  { id: 'okro', canonicalName: 'Okro', aliases: ['Fresh Okro', 'okra', 'ila'], family: 'vegetable', roles: ['vegetable', 'soup-base'], nutrientGroups: ['vegetable', 'fibre'], suitableMealSlots: ['Lunch', 'Dinner'] },
  { id: 'tomato', canonicalName: 'Tomato', aliases: ['Fresh Tomatoes', 'Tomato Paste (70g Sachet)', 'tomatoes', 'fresh tomatoes', 'tomato paste'], family: 'vegetable', roles: ['vegetable', 'sauce'], nutrientGroups: ['vegetable', 'micronutrient-source'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'pepper', canonicalName: 'Pepper', aliases: ['Tatashe & Rodo (Pepper Mix)', 'tatashe', 'rodo', 'ata rodo', 'pepper mix'], family: 'vegetable', roles: ['vegetable', 'sauce'], nutrientGroups: ['vegetable'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'onion', canonicalName: 'Onion', aliases: ['Red Onions', 'onions', 'red onion', 'alubosa'], family: 'vegetable', roles: ['vegetable', 'seasoning'], nutrientGroups: ['vegetable'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'fruit', canonicalName: 'Fresh fruit', aliases: ['Sweet Oranges', 'Watermelon Slice', 'Bananas (Hand)', 'orange', 'oranges', 'mango', 'pawpaw', 'papaya', 'watermelon', 'pineapple', 'banana', 'bananas (hand)'], family: 'fruit', roles: ['fruit', 'snack'], nutrientGroups: ['fruit', 'fibre', 'micronutrient-source'], suitableMealSlots: ['Breakfast', 'Snack'] },
  { id: 'egusi', canonicalName: 'Egusi', aliases: ['Egusi (Ground Melon Seeds)', 'ground melon seeds', 'melon seeds', 'ogbono (ground)', 'palm fruit concentrate (banga tin)'], family: 'soup-base', roles: ['soup-base'], nutrientGroups: ['protein', 'fat'], suitableMealSlots: ['Lunch', 'Dinner'] },
  { id: 'palm-oil', canonicalName: 'Palm oil', aliases: ['Red Palm Oil (75cl Bottle)', 'red palm oil', 'epo pupa'], family: 'oil-fat', roles: ['cooking-fat'], nutrientGroups: ['fat'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'groundnut-oil', canonicalName: 'Groundnut oil', aliases: ['Groundnut / Vegetable Oil (75cl)', 'vegetable oil', 'ororo'], family: 'oil-fat', roles: ['cooking-fat'], nutrientGroups: ['fat'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'groundnut', canonicalName: 'Groundnut', aliases: ['peanut', 'peanuts', 'roasted groundnut', 'groundnut (raw, shelled)', 'epa', 'kuli kuli'], family: 'nut', roles: ['nut', 'snack'], nutrientGroups: ['protein', 'fat'], suitableMealSlots: ['Breakfast', 'Snack'] },
  { id: 'dairy', canonicalName: 'Milk and dairy', aliases: ['milk', 'powdered milk', 'evaporated milk', 'evaporated milk (small tin)', 'nono', 'yoghurt', 'yogurt', 'wara', 'wara (local soft cheese)'], family: 'dairy', roles: ['dairy'], nutrientGroups: ['protein', 'fat', 'dairy'], suitableMealSlots: ['Breakfast', 'Snack'] },
  { id: 'seasoning', canonicalName: 'Seasoning and aromatics', aliases: ['Seasoning Cubes & Salt Pack', 'seasoning cube', 'seasoning cubes', 'salt', 'curry', 'thyme', 'curry & thyme (sachets)', 'locust beans', 'locust beans (iru / dawadawa)', 'iru', 'dawadawa', 'pepper soup spice (sachet)', 'ginger & garlic'], family: 'seasoning', roles: ['seasoning'], nutrientGroups: [], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'leafy-vegetables', canonicalName: 'Nigerian leafy vegetables', aliases: ['Afang / Okazi Leaves (Sliced)', 'Afang leaves', 'Waterleaf', 'Bitterleaf (Washed)', 'Efo Shoko / Tete (Spinach)', 'Ewedu (Jute Leaves)', 'Oha Leaves', 'Scent Leaf (Nchanwu / Efirin)', 'Kuka (Baobab Leaf Powder)'], family: 'vegetable', roles: ['vegetable', 'soup-base'], nutrientGroups: ['vegetable', 'fibre', 'micronutrient-source'], suitableMealSlots: ['Lunch', 'Dinner'] },
  { id: 'garden-egg', canonicalName: 'Garden egg and other vegetables', aliases: ['Garden Egg', 'Cabbage', 'Carrots', 'Green Beans', 'Mushroom', 'Pumpkin (Kabewa)', 'Carrot', 'garden egg'], family: 'vegetable', roles: ['vegetable'], nutrientGroups: ['vegetable', 'fibre', 'micronutrient-source'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'root-tubers', canonicalName: 'Root and tuber vegetables', aliases: ['Sweet Potatoes', 'Irish Potatoes', 'Cocoyam (Ede / Ede Ofe)', 'sweet potato', 'irish potato', 'cocoyam'], family: 'other-staple', roles: ['staple'], nutrientGroups: ['carbohydrate', 'fibre'], suitableMealSlots: ['Breakfast', 'Lunch', 'Dinner'] },
  { id: 'sugar', canonicalName: 'Sugar', aliases: ['Sugar (500g Pack)', 'sugar'], family: 'seasoning', roles: ['seasoning'], nutrientGroups: ['carbohydrate'], suitableMealSlots: ['Breakfast', 'Snack'] },
  { id: 'tea', canonicalName: 'Tea', aliases: ['Tea Bags (Lipton, 25-Pack)', 'tea bags', 'black tea'], family: 'other', roles: ['beverage'], nutrientGroups: [], suitableMealSlots: ['Breakfast', 'Snack'] },
  { id: 'coconut', canonicalName: 'Coconut', aliases: ['Coconut'], family: 'fruit', roles: ['fruit', 'snack'], nutrientGroups: ['fat', 'fibre'], suitableMealSlots: ['Breakfast', 'Snack'] },
  { id: 'groundnut-milk-pack', canonicalName: 'Groundnut and milk snack sachet', aliases: ['Roasted Groundnut & Milk Sachet'], family: 'composite-dish', roles: ['composite-dish', 'snack'], nutrientGroups: ['protein', 'fat', 'dairy'], suitableMealSlots: ['Breakfast', 'Snack'], composite: true, notes: 'Packaged combination; represents both groundnut and milk rather than a single raw ingredient.' },
];

export interface IngredientClassification {
  concept: FoodConcept | null;
  matchedTerm: string | null;
  confidence: 'exact' | 'alias' | 'unknown';
}

export function normalizeFoodTerm(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const LOOKUP = new Map<string, { concept: FoodConcept; term: string; exact: boolean }>();
for (const concept of FOOD_ONTOLOGY) {
  for (const term of [concept.canonicalName, ...concept.aliases]) {
    const normalized = normalizeFoodTerm(term);
    if (normalized && !LOOKUP.has(normalized)) {
      LOOKUP.set(normalized, { concept, term, exact: normalized === normalizeFoodTerm(concept.canonicalName) });
    }
  }
}

export function classifyIngredient(value: string): IngredientClassification {
  const normalized = normalizeFoodTerm(value || '');
  const match = LOOKUP.get(normalized);
  if (!match) return { concept: null, matchedTerm: null, confidence: 'unknown' };
  return { concept: match.concept, matchedTerm: match.term, confidence: match.exact ? 'exact' : 'alias' };
}

export interface RecipeOntologySummary {
  conceptIds: string[];
  families: FoodFamily[];
  roles: IngredientRole[];
  nutrientGroups: NutrientGroup[];
  unknownIngredients: string[];
  hasStaple: boolean;
  hasMainProtein: boolean;
  hasVegetableOrFruit: boolean;
  compositeDishes: string[];
}

export function classifyRecipeIngredients(ingredients: readonly { itemName: string }[]): RecipeOntologySummary {
  const concepts = ingredients.map((ingredient) => ({
    name: ingredient.itemName,
    classification: classifyIngredient(ingredient.itemName),
  }));
  const known = concepts.flatMap(({ classification }) => classification.concept ? [classification.concept] : []);
  const unique = <T,>(values: readonly T[]): T[] => [...new Set(values)];
  const roles = unique(known.flatMap((concept) => [...concept.roles]));
  const nutrientGroups = unique(known.flatMap((concept) => [...concept.nutrientGroups]));
  return {
    conceptIds: unique(known.map((concept) => concept.id)),
    families: unique(known.map((concept) => concept.family)),
    roles,
    nutrientGroups,
    unknownIngredients: concepts.filter(({ classification }) => !classification.concept).map(({ name }) => name),
    hasStaple: roles.includes('staple'),
    hasMainProtein: roles.includes('main-protein'),
    hasVegetableOrFruit: roles.includes('vegetable') || roles.includes('fruit'),
    compositeDishes: unique(known.filter((concept) => concept.composite).map((concept) => concept.id)),
  };
}
