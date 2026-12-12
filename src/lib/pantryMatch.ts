/**
 * Does the user's pantry already cover a catalogue item?
 *
 * Onboarding chips use exact catalogue names, but people also type their own
 * ("Indomie noodles", "veg oil", "rice"). Matching only exact names left those
 * staples on the shopping list. This matches exact names first, then a few
 * common local names, then a typed word that names the item's base (the part
 * before any brackets), e.g. "rice" covers "Rice (Local / Long Grain)".
 */
const ALIASES: Record<string, string[]> = {
  'instant noodles': ['indomie', 'noodles', 'golden penny noodles', 'dangote noodles'],
  'groundnut / vegetable oil': ['veg oil', 'vegetable oil', 'groundnut oil', 'oil'],
  'red palm oil': ['palm oil', 'red oil'],
  'seasoning cubes & salt pack': ['maggi', 'knorr', 'seasoning', 'salt'],
  'garri': ['gari', 'garri'],
  'honey beans': ['beans', 'oloyin'],
  'semovita / wheat flour': ['semo', 'semovita', 'wheat'],
  'tomato paste': ['tomato paste', 'tin tomato', 'tomatoes paste'],
};

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9/& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function makePantryMatcher(pantryItems: readonly string[]): (itemName: string) => boolean {
  const exact = new Set(pantryItems.map((p) => p.trim().toLowerCase()));
  const typed = pantryItems.map(clean).filter(Boolean);
  const cache = new Map<string, boolean>();
  return (itemName: string) => {
    const hit = cache.get(itemName);
    if (hit !== undefined) return hit;
    let covered = exact.has(itemName.trim().toLowerCase());
    if (!covered && typed.length > 0) {
      const base = clean(itemName);
      const aliases = ALIASES[base] || [];
      covered = typed.some(
        (t) =>
          t === base ||
          aliases.includes(t) ||
          aliases.some((a) => a.length >= 4 && t.includes(a)) ||
          // "rice" names "rice"; but "oil" alone must not cover every oil.
          (t.length >= 4 && base.split(' ')[0] === t)
      );
    }
    cache.set(itemName, covered);
    return covered;
  };
}
