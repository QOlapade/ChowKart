/**
 * Where the planner form starts from.
 *
 * The profile loads after the first render (guest profile: read from
 * localStorage in an effect; signed-in profile: fetched from Supabase), so a
 * form that reads `profile` in useState() on mount captures the built-in
 * defaults instead. The planner therefore waits until the profile has
 * finished loading, takes one seed from it, and keeps that seed for the life
 * of the page: later profile updates never replace what the user has typed.
 */
import { clampPlanDays, dayLabelsFor } from './planningDays.js';
import { preferredCuisines } from './cuisines.js';
import { savedCookingStyle } from './cookingSetup.js';
import type { CookingStyle, DietType, UserProfile } from '../types/chowkart';

export type PlannerSeed = {
  uid?: string | null;
  adults: number;
  children: number;
  /** Saved ages of the children, for portion sizes. */
  childAges: number[];
  budgetNgn: number;
  days: number;
  selectedDays: string[];
  state: string;
  area: string;
  marketId: string | undefined;
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  pantryItems: string[];
  preferCuisines: string[];
  /** The saved cooking setup, for plans that don't have their own yet. */
  cookingStyle: CookingStyle;
};

/** Used only when there is no profile to read (loading finished, none found). */
export const PLANNER_FALLBACK = {
  adults: 1,
  children: 0,
  budgetNgn: 18000,
  days: 7,
  state: 'Lagos',
  area: 'Ikeja / Ojodu / Berger',
} as const;

export function plannerSeedFromProfile(profile: UserProfile | null | undefined): PlannerSeed {
  const days = clampPlanDays(profile?.defaultDurationDays || PLANNER_FALLBACK.days);
  return {
    uid: profile?.uid ?? null,
    adults: profile?.householdAdults || PLANNER_FALLBACK.adults,
    children: profile?.householdChildren || PLANNER_FALLBACK.children,
    childAges: profile?.householdChildAges ? [...profile.householdChildAges] : [],
    budgetNgn: profile?.defaultBudgetNgn || PLANNER_FALLBACK.budgetNgn,
    days,
    selectedDays: dayLabelsFor(days, profile?.defaultSelectedDays),
    state: profile?.locationState || PLANNER_FALLBACK.state,
    area: profile?.locationArea || PLANNER_FALLBACK.area,
    marketId: profile?.preferredMarketId,
    dietType: profile?.dietType || 'none',
    allergies: profile?.allergies || [],
    dislikes: profile?.dislikes || [],
    pantryItems: profile?.pantryItems || [],
    preferCuisines: preferredCuisines(profile),
    cookingStyle: savedCookingStyle(profile?.defaultCookingStyle),
  };
}

/**
 * The seed to render the form with, or null while the profile is still loading.
 * Once a seed exists for the active account it is returned unchanged: it is
 * never re-derived from a newer profile update. If the active account changes
 * (`expectedUid`), the stale seed is discarded and re-seeded once loaded.
 */
export function nextPlannerSeed(
  current: PlannerSeed | null,
  input: {
    profile: UserProfile | null | undefined;
    profileLoading: boolean;
    expectedUid?: string | null;
  }
): PlannerSeed | null {
  const { profile, profileLoading, expectedUid } = input;
  const accountChanged =
    expectedUid !== undefined &&
    current !== null &&
    current.uid !== expectedUid;

  if (current && !accountChanged) return current;
  if (profileLoading) return null;
  if (expectedUid && expectedUid !== 'guest' && profile && profile.uid !== expectedUid) {
    return null;
  }
  const seed = plannerSeedFromProfile(profile);
  if (expectedUid !== undefined && seed.uid === null) {
    return { ...seed, uid: expectedUid };
  }
  return seed;
}
