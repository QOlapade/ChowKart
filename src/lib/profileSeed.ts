import { clampPlanDays, dayLabelsFor } from './planningDays.js';
import { savedCookingStyle } from './cookingSetup.js';
import type { CookingStyle, DietType, UserProfile } from '../types/chowkart';

/**
 * Safe one-shot form seeding for ProfileSettingsPage and OnboardingPage.
 *
 * Neither page should ever capture built-in defaults while `profile` is still
 * loading from Supabase, nor allow a signed-in user to save empty defaults over
 * their real database record if the initial profile fetch failed. Once a valid
 * seed is captured for the active `uid`, later background updates for that same
 * `uid` (such as changing theme) will not clobber what the user is typing —
 * while switching to a different `uid` cleanly resets and re-seeds the form.
 */

export interface ProfileFormSeed {
  uid: string;
  fullName: string;
  locationState: string;
  locationArea: string;
  preferredMarketId: string | undefined;
  householdAdults: number;
  householdChildren: number;
  householdChildAges: number[];
  defaultBudgetNgn: number;
  defaultDurationDays: number;
  defaultSelectedDays: string[];
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  homeCuisines: string[];
  includeHomeCuisines: boolean;
  healthConditions: string[];
  pantryItems: string[];
  defaultCookingStyle: CookingStyle;
}

export type ProfileSeedState =
  | { status: 'loading'; seed: null }
  | { status: 'error'; seed: null }
  | { status: 'ready'; seed: ProfileFormSeed };

export interface ResolveProfileSeedInput {
  profile: UserProfile | null | undefined;
  profileLoading: boolean;
  expectedUid: string | null;
  /** Default area when profile has no saved locationArea yet. */
  defaultArea?: string;
  /** Default pantry list when profile has no saved pantryItems yet. */
  defaultPantry?: string[];
  /**
   * Guest preview can fall back to defaults when no local profile exists.
   * Signed-in accounts must NOT fall back to blank defaults on a failed fetch
   * because clicking Save would overwrite their real Supabase row.
   */
  allowFallbackWithoutProfile?: boolean;
}

export function profileSeedFromProfile(
  profile: UserProfile | null | undefined,
  opts?: { expectedUid?: string | null; defaultArea?: string; defaultPantry?: string[] }
): ProfileFormSeed {
  const durationDays = clampPlanDays(profile?.defaultDurationDays || 7);
  return {
    uid: profile?.uid || opts?.expectedUid || 'guest',
    fullName: profile?.fullName || '',
    locationState: profile?.locationState || 'Lagos',
    locationArea: profile?.locationArea || opts?.defaultArea || '',
    preferredMarketId: profile?.preferredMarketId,
    householdAdults: profile?.householdAdults || 1,
    householdChildren: profile?.householdChildren || 0,
    householdChildAges: profile?.householdChildAges ? [...profile.householdChildAges] : [],
    defaultBudgetNgn: profile?.defaultBudgetNgn || 18000,
    defaultDurationDays: durationDays,
    defaultSelectedDays: dayLabelsFor(durationDays, profile?.defaultSelectedDays),
    dietType: profile?.dietType || 'none',
    allergies: profile?.allergies ? [...profile.allergies] : [],
    dislikes: profile?.dislikes ? [...profile.dislikes] : [],
    homeCuisines: profile?.homeCuisines ? [...profile.homeCuisines] : [],
    includeHomeCuisines: profile?.includeHomeCuisines ?? false,
    healthConditions: profile?.healthConditions ? [...profile.healthConditions] : [],
    pantryItems:
      profile?.pantryItems !== undefined
        ? [...profile.pantryItems]
        : [...(opts?.defaultPantry || [])],
    defaultCookingStyle: savedCookingStyle(profile?.defaultCookingStyle),
  };
}

export function resolveProfileSeedState(
  current: ProfileFormSeed | null,
  input: ResolveProfileSeedInput
): ProfileSeedState {
  const {
    profile,
    profileLoading,
    expectedUid,
    defaultArea = '',
    defaultPantry = [],
    allowFallbackWithoutProfile = false,
  } = input;

  // Keep an already-captured seed for the SAME account so typing is never clobbered.
  if (current && (!expectedUid || current.uid === expectedUid)) {
    return { status: 'ready', seed: current };
  }

  if (profileLoading) {
    return { status: 'loading', seed: null };
  }

  // For a signed-in user, require a profile belonging to that exact uid.
  if (expectedUid && expectedUid !== 'guest') {
    if (!profile || profile.uid !== expectedUid) {
      if (allowFallbackWithoutProfile) {
        return {
          status: 'ready',
          seed: profileSeedFromProfile(null, { expectedUid, defaultArea, defaultPantry }),
        };
      }
      return { status: 'error', seed: null };
    }
    return {
      status: 'ready',
      seed: profileSeedFromProfile(profile, { expectedUid, defaultArea, defaultPantry }),
    };
  }

  // Guest or anonymous preview.
  if (profile && (!expectedUid || profile.uid === expectedUid)) {
    return {
      status: 'ready',
      seed: profileSeedFromProfile(profile, { expectedUid, defaultArea, defaultPantry }),
    };
  }

  if (allowFallbackWithoutProfile) {
    return {
      status: 'ready',
      seed: profileSeedFromProfile(null, { expectedUid, defaultArea, defaultPantry }),
    };
  }

  return { status: 'loading', seed: null };
}
