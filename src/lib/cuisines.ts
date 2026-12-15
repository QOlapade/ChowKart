import type { UserProfile } from '../types/chowkart';

/** Home cuisines a person can pick. Each needs dishes in the catalogue (tests/homeCuisines.test.ts checks). */
export const HOME_CUISINES = ['Hausa', 'Igbo', 'Yoruba', 'Niger Delta', 'Efik / Ibibio'] as const;

/** The cuisines the planner should use: the person's picks, only when "include in my meal plan" is on. */
export function preferredCuisines(profile: Pick<UserProfile, 'homeCuisines' | 'includeHomeCuisines'> | null | undefined): string[] {
  return profile?.includeHomeCuisines ? (profile.homeCuisines ?? []).filter((c) => (HOME_CUISINES as readonly string[]).includes(c)) : [];
}

/** Chosen home cuisines plus untagged / general dishes. Tagged dishes from an unchosen cuisine are left out. */
export function cuisineRestrictedPool<T extends { cuisine?: string }>(pool: T[], prefer?: string[]): T[] {
  if (!prefer?.length) return pool;
  return pool.filter((t) => !t.cuisine || prefer.includes(t.cuisine));
}

