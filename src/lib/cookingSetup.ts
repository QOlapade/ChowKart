import type { CookingStyle } from '../types/chowkart';

/**
 * How someone cooks, asked once in onboarding and saved on the profile
 * (profiles.default_cooking_style). Each answer maps to a planner cooking style.
 */
export const COOKING_SETUPS: ReadonlyArray<{ id: CookingStyle; label: string; hint: string }> = [
  { id: 'all', label: 'Gas or a full kitchen', hint: 'Any Nigerian dish, slow soups included.' },
  { id: 'quick', label: 'Hotplate or quick meals', hint: 'Dishes ready in about 25 minutes, good for a hostel or a busy week.' },
  { id: 'batch', label: 'Cook once, eat twice', hint: 'Bigger pots that keep, with leftover days in between.' },
];

const IDS = new Set<string>(COOKING_SETUPS.map((s) => s.id));

/** A saved value, or 'all' when nothing (or something unknown) was saved. */
export function savedCookingStyle(value: unknown): CookingStyle {
  return typeof value === 'string' && IDS.has(value) ? (value as CookingStyle) : 'all';
}
