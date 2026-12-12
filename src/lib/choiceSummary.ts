/**
 * One readable line for a list of picked items, used where a page shows what was
 * picked instead of repeating the full picker (plan item 24).
 */
export interface ChoiceLabel {
  id: string;
  label: string;
}

/** The label for an id, from the list it came from; a typed item keeps its own words. */
export function choiceLabel(id: string, labels: readonly ChoiceLabel[] = []): string {
  const hit = labels.find((l) => l.id === id);
  if (hit) return hit.label;
  const plain = id.split('(')[0].trim();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** "Eggs, Fish and Soy", or "Eggs, Fish, Soy and 2 more" past `max`, or `empty` with nothing picked. */
export function summarizeChoices(
  ids: readonly string[],
  labels: readonly ChoiceLabel[] = [],
  { max = 3, empty = 'None' }: { max?: number; empty?: string } = {},
): string {
  const names = Array.from(new Set(ids.map((id) => choiceLabel(id, labels)).filter(Boolean)));
  if (!names.length) return empty;
  if (names.length <= max) {
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}
