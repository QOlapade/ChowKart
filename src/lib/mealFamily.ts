/** The base food a dish is built around, derived from its ingredients. Beans win over a bread or yam side. */

const FAMILY_ORDER = [
  'beans',
  'rice',
  'yam',
  'sweet-potato',
  'plantain',
  'swallow',
  'garri',
  'noodles',
  'bread',
  'pap',
] as const;

export type MealFamily = (typeof FAMILY_ORDER)[number] | 'other';

function foodFamily(itemName: string): MealFamily | null {
  const n = itemName.toLowerCase();
  if (/\bbeans\b|oloyin|black-eyed/.test(n)) return 'beans';
  if (/\brice\b/.test(n)) return 'rice';
  if (/poundo|amala flour|fufu|akpu|\bstarch\b|semovita|tuwo/.test(n)) return 'swallow';
  if (/\byam\b/.test(n)) return 'yam';
  if (/sweet potato/.test(n)) return 'sweet-potato';
  if (/plantain/.test(n)) return 'plantain';
  if (/\bgarri\b/.test(n)) return 'garri';
  if (/spaghetti|noodles/.test(n)) return 'noodles';
  if (/bread|agege/.test(n)) return 'bread';
  if (/\bogi\b|akamu|\bpap\b|custard|\boats\b|maize flour/.test(n)) return 'pap';
  return null;
}

export function mealFamily(dish: { name?: string; ingredients: Array<{ itemName: string }> }): MealFamily {
  const present = new Set<MealFamily>();
  for (const i of dish.ingredients) {
    const family = foodFamily(i.itemName);
    if (family) present.add(family);
  }
  if (present.has('garri') && /\b(eba|soup)\b/i.test(dish.name ?? '')) {
    present.add('swallow');
    present.delete('garri');
  }
  for (const family of FAMILY_ORDER) if (present.has(family)) return family;
  return 'other';
}

export type MealProtein = 'poultry' | 'meat' | 'fish' | 'legume' | 'egg' | 'wara' | 'dairy-nut' | 'none';

/** The main protein, from the ingredients. Crayfish, locust beans, green beans and groundnut oil are flavour, not protein. */
export function mealProtein(dish: { ingredients: Array<{ itemName: string }> }): MealProtein {
  const items = dish.ingredients
    .map((i) => i.itemName.toLowerCase())
    .filter((i) => !/crayfish|locust|green beans|oil|stock cube|seasoning/.test(i));
  const has = (re: RegExp) => items.some((i) => re.test(i));
  if (has(/chicken|turkey|guinea fowl/)) return 'poultry';
  if (has(/beef|goat|ponmo|cow skin|meat|shaki|kpomo|offal|suya/)) return 'meat';
  if (has(/fish|titus|mackerel|sardine|stockfish|okporoko|periwinkle|prawn|shrimp|snail/)) return 'fish';
  if (has(/beans|oloyin|black-eyed|cowpea|moin|akara|soya/)) return 'legume';
  if (has(/\begg/)) return 'egg';
  if (has(/wara|cheese/)) return 'wara';
  if (has(/groundnut|milk|nono|yoghurt/)) return 'dairy-nut';
  return 'none';
}
