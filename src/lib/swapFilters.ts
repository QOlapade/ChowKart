import { isSwallowMeal } from './plannerEngine';
import type { MealTemplate } from '../types/chowkart';

export type SwapChip = 'swallow' | 'rice' | 'quick' | 'budget';

export const SWAP_CHIPS: { id: SwapChip; label: string }[] = [
  { id: 'swallow', label: 'Swallow' },
  { id: 'rice', label: 'Rice' },
  { id: 'quick', label: 'Quick' },
  { id: 'budget', label: 'Budget' },
];

/** Dishes ready in 30 minutes or less count as quick. */
export const QUICK_MINUTES = 30;

type SwapTemplate = Pick<MealTemplate, 'name' | 'ingredients' | 'budgetTier' | 'prepMinutes'>;

export function matchesSwapChip(t: SwapTemplate, chip: SwapChip): boolean {
  switch (chip) {
    case 'swallow':
      return isSwallowMeal(t);
    case 'rice':
      return /\brice\b/i.test(t.name) || t.ingredients.some((i) => /\brice\b/i.test(i.itemName));
    case 'quick':
      return typeof t.prepMinutes === 'number' && t.prepMinutes <= QUICK_MINUTES;
    case 'budget':
      return t.budgetTier === 'budget';
  }
}

/** Search by dish name (any word order) and narrow by the picked chips (all must match). */
export function filterSwapOptions<T extends { template: SwapTemplate }>(
  options: T[],
  query: string,
  chips: SwapChip[]
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter(({ template }) => {
    const name = template.name.toLowerCase();
    if (!words.every((w) => name.includes(w))) return false;
    return chips.every((c) => matchesSwapChip(template, c));
  });
}
