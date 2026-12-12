import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, LocateFixed, Palette, Plus, Sparkles, Tag, Users } from 'lucide-react';
import { ChowKartLogo } from '../components/ChowKartLogo';
import {
  CHOWKART_THEMES,
  LUXURY_JEWEL_PRESETS,
  CUSTOM_MARKET_ID,
  NIGERIAN_PANTRY_STAPLES,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';
import { AllergyPicker } from '../components/AllergyPicker';
import { DislikePicker } from '../components/DislikePicker';
import { HealthConditionPicker } from '../components/HealthConditionPicker';
import { HomeCuisinePicker } from '../components/HomeCuisinePicker';
import { PrivacyNoticeTrigger } from '../components/PrivacyNoticeModal';
import { MarketFreshness, useMarketUpdatedLabel } from '../components/MarketFreshness';
import { useAuth } from '../context/AuthContext';
import { useMarketPicker } from '../hooks/useMarketPicker';
import { useTheme, normalizeHexColor } from '../context/ThemeContext';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { FigureInput } from '../components/FigureInput.js';
import { ChildAgesInput } from '../components/ChildAgesInput';
import { normalizeChildAges } from '../lib/childAges';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import {
  dayLabelsFor,
  DAYS_OF_WEEK,
  formatDayCount,
  RHYTHM_OPTIONS,
  rhythmLabelFor,
} from '../lib/planningDays.js';
import { estimateBudgetFloor, formatNaira } from '../lib/plannerEngine';
import { ALL_MEAL_PERIODS } from '../lib/mealPeriods';
import { BudgetFloorHint } from '../components/BudgetFloorHint';
import { usePlan } from '../context/PlanContext';
import { useDebouncedValue } from '../hooks/useMediaQuery';
import {
  resolveProfileSeedState,
  type ProfileFormSeed,
} from '../lib/profileSeed.js';
import type { DietType } from '../types/chowkart';

/**
 * Waits until the active account's profile has finished loading before mounting
 * the onboarding wizard so saved values (such as name from registration) are
 * pre-filled and never overwritten with empty defaults.
 */
export const OnboardingPage: React.FC = () => {
  const { user, profile, isGuest, profileLoading, profileError, reloadProfile } = useAuth();
  const expectedUid = user ? user.uid : isGuest ? 'guest' : null;
  const seedRef = useRef<ProfileFormSeed | null>(null);
  const state = resolveProfileSeedState(seedRef.current, {
    profile,
    profileLoading,
    expectedUid,
    defaultArea: '',
    defaultPantry: ['Seasoning Cubes & Salt Pack'],
    allowFallbackWithoutProfile: isGuest,
  });
  seedRef.current = state.seed;

  if (state.status === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 gap-4">
        <ChowKartLogo />
        <p role="status" className="text-sm text-[var(--ck-text-muted)]">
          Loading your account details…
        </p>
      </div>
    );
  }

  if (state.status === 'error' || !state.seed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="ck-panel rounded-3xl p-8 max-w-lg w-full text-center space-y-4">
          <p className="font-editorial text-xl font-bold">Could not load your profile</p>
          <p className="text-sm text-[var(--ck-text-muted)]">
            {profileError || 'Please retry loading your account details before completing setup.'}
          </p>
          <button
            type="button"
            onClick={() => void reloadProfile()}
            className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return <OnboardingForm key={state.seed.uid} seed={state.seed} />;
};

const OnboardingForm: React.FC<{ seed: ProfileFormSeed }> = ({ seed }) => {
  const { saveUserProfile, logout } = useAuth();
  const { theme, customColor, setTheme, setCustomTheme } = useTheme();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [fullName, setFullName] = useState(seed.fullName);
  const {
    selectedState,
    changeState,
    area: areaInput,
    setArea: setAreaInput,
    marketId,
    setMarketId,
    customMarketName,
    setCustomMarketName,
    isCustomMarket,
    stateAreas,
    stateMarkets,
    cheapestNearby,
    locating,
    locationStatus,
    detectLocation,
    pickCheapestNearby,
    resolvedMarketId,
    resolvedMarketName,
    resolvedArea,
    resolvedCity,
  } = useMarketPicker({
    initialState: seed.locationState,
    initialArea: seed.locationArea,
    initialMarketId: seed.preferredMarketId,
  });
  const updatedLabel = useMarketUpdatedLabel();

  const [adults, setAdults] = useState(seed.householdAdults);
  const [children, setChildren] = useState(seed.householdChildren);
  const [childAges, setChildAges] = useState<(number | null)[]>(seed.householdChildAges);
  const budget = useFigureInput({
    initial: seed.defaultBudgetNgn,
    ...FIGURE_LIMITS.budgetNgn,
    noun: 'Budget',
  });
  const [durationDays, setDurationDays] = useState(seed.defaultDurationDays);
  const [selectedDays, setSelectedDays] = useState<string[]>(() =>
    seed.defaultSelectedDays.length > 0
      ? seed.defaultSelectedDays
      : dayLabelsFor(seed.defaultDurationDays)
  );

  const [dietType, setDietType] = useState<DietType>(seed.dietType);
  const [allergies, setAllergies] = useState<string[]>(seed.allergies);
  const [dislikes, setDislikes] = useState<string[]>(seed.dislikes);
  const [healthConditions, setHealthConditions] = useState<string[]>(seed.healthConditions);
  const [homeCuisines, setHomeCuisines] = useState<string[]>(seed.homeCuisines);
  const [includeHomeCuisines, setIncludeHomeCuisines] = useState(seed.includeHomeCuisines);
  const [pantryItems, setPantryItems] = useState<string[]>(
    seed.pantryItems.length > 0 ? seed.pantryItems : ['Seasoning Cubes & Salt Pack']
  );
  const [customPantryInput, setCustomPantryInput] = useState('');
  const { marketPrices } = usePlan();
  // What breakfast, lunch and dinner for these days and this household cost at the cheapest,
  // so a budget that is too small is caught here and not after the first plan shrinks.
  const floorInput = useMemo(
    () => ({ adults, children, childAges: normalizeChildAges(childAges, children), durationDays, selectedDays, marketId: resolvedMarketId, dietType, allergies, dislikes, healthConditions }),
    [adults, children, childAges, durationDays, selectedDays, resolvedMarketId, dietType, allergies, dislikes, healthConditions]
  );
  const floorArgs = useDebouncedValue(floorInput, 400);
  const budgetFloor = useMemo(
    () =>
      step === 2
        ? estimateBudgetFloor(
            {
              durationDays: floorArgs.durationDays,
              selectedDays: dayLabelsFor(floorArgs.durationDays, floorArgs.selectedDays),
              householdAdults: floorArgs.adults,
              householdChildren: floorArgs.children,
              householdChildAges: floorArgs.childAges,
              marketId: floorArgs.marketId,
              dietType: floorArgs.dietType,
              allergies: floorArgs.allergies,
              dislikes: floorArgs.dislikes,
              healthConditions: floorArgs.healthConditions,
              pantryItems: [],
            },
            marketPrices
          )
        : null,
    [floorArgs, marketPrices, step]
  );
  const [hexDraft, setHexDraft] = useState(customColor);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Functional update: fast taps each see the latest list, so none is lost.
  const toggleItem = (
    _list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    val: string
  ) => {
    setter((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
  };

  const toggleWeekday = (day: string) => {
    let next: string[];
    if (selectedDays.includes(day)) {
      if (selectedDays.length <= 1) return;
      next = selectedDays.filter((d) => d !== day);
    } else {
      next = [...selectedDays, day];
    }
    const ordered = DAYS_OF_WEEK.filter((d) => next.includes(d));
    setSelectedDays(ordered);
    setDurationDays(ordered.length);
  };

  const handleRhythmChange = (nextDays: number) => {
    setDurationDays(nextDays);
    setSelectedDays(dayLabelsFor(nextDays, nextDays <= 7 ? selectedDays : undefined));
  };

  const handleAddCustomPantry = () => {
    const trimmed = customPantryInput.trim();
    if (!trimmed) return;
    setPantryItems((prev) =>
      prev.some((p) => p.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
    );
    setCustomPantryInput('');
  };

  const handleFinish = async () => {
    if (!budget.submit()) {
      setStep(2);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await saveUserProfile({
        fullName: fullName.trim() || 'ChowKart Shopper',
        themePreference: theme,
        customThemeColor: theme === 'custom' ? customColor : null,
        locationState: selectedState,
        locationCity: resolvedCity,
        locationArea: resolvedArea,
        preferredMarketId: resolvedMarketId,
        preferredMarketName: resolvedMarketName,
        householdAdults: adults,
        householdChildren: children,
        householdChildAges: normalizeChildAges(childAges, children),
        defaultBudgetNgn: budget.value ?? budget.lastValid ?? 18000,
        defaultDurationDays: durationDays,
        defaultSelectedDays: durationDays <= 7 ? selectedDays : [],
        dietType,
        allergies,
        dislikes,
        healthConditions,
        homeCuisines,
        includeHomeCuisines: includeHomeCuisines && homeCuisines.length > 0,
        pantryItems,
        onboardingCompleted: true,
      });
      navigate('/planner');
    } catch (err) {
      // Keep everything they picked on screen and say so, rather than failing silently.
      setSaveError(
        err instanceof Error && err.message
          ? err.message
          : "We couldn't save your setup. Your choices are still here, so please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-8 sm:py-12 flex flex-col items-center justify-center">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ChowKartLogo variant="header" />
          <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <span
                key={n}
                className={`h-2 rounded-full transition-all duration-300 ${
                  n === step
                    ? 'w-7 bg-[var(--ck-primary)]'
                    : n < step
                    ? 'w-3 bg-[var(--ck-accent)]'
                    : 'w-2 bg-[var(--ck-border-strong)]'
                }`}
              />
            ))}
          </div>
          {/* A way out for anyone who isn't meant to be in this account (shared device, wrong sign-up). */}
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/welcome', { replace: true });
            }}
            className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[var(--ck-text-muted)] hover:text-[var(--ck-text)] underline-offset-2 hover:underline"
          >
            Sign out
          </button>
          </div>
        </div>

        <div className="ck-panel rounded-[2rem] overflow-hidden">
          <div className="ck-woven-rule" />
          <div className="p-6 sm:p-9 space-y-6">
            {/* Step 1: Location & Nationwide Market */}
            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold text-[var(--ck-primary)]">
                    Step 1 of 5 · Nationwide Nigeria Setup
                  </p>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
                    Where do you live and shop?
                  </h1>
                  <p className="text-sm text-[var(--ck-text-muted)] mt-1">
                    Pick any of Nigeria’s 36 states or FCT Abuja, plus your local open market or favorite supermarket.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Your Name</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Chidinma Okafor"
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-sm min-h-[46px]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={locating}
                      onClick={() => void detectLocation()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[40px] disabled:opacity-60"
                    >
                      <LocateFixed className="w-3.5 h-3.5 text-[var(--ck-primary)]" />
                      <span>{locating ? 'Locating…' : 'Use my location'}</span>
                    </button>
                    {cheapestNearby && (
                      <button
                        type="button"
                        onClick={() => pickCheapestNearby()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-primary)]/40 bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] text-xs font-semibold min-h-[40px]"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        <span>Pick cheapest nearby ({cheapestNearby.market.name.split('(')[0].trim()})</span>
                      </button>
                    )}
                  </div>
                  {locationStatus && (
                    <p role="status" className="text-xs text-[var(--ck-primary)] font-medium">
                      {locationStatus}
                    </p>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">State / FCT</label>
                      <select
                        value={selectedState}
                        onChange={(e) => changeState(e.target.value)}
                        className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[46px]"
                      >
                        {NIGERIAN_STATES.map((s) => (
                          <option key={s.state} value={s.state}>
                            {s.state} ({s.capitalOrHub})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1.5">City / Neighbourhood</label>
                      <input
                        type="text"
                        value={areaInput}
                        onChange={(e) => setAreaInput(e.target.value)}
                        list="state-areas-list"
                        placeholder="e.g. Wuse II, Lekki Phase 1, Bodija"
                        className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[46px]"
                      />
                      <datalist id="state-areas-list">
                        {stateAreas.map((a) => (
                          <option key={a.area} value={a.area} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      Preferred Market or Supermarket
                    </label>
                    <select
                      value={marketId}
                      onChange={(e) => setMarketId(e.target.value)}
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[46px]"
                    >
                      {stateMarkets.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.type} · {m.area} · {updatedLabel(m.id)})
                        </option>
                      ))}
                      <option value={CUSTOM_MARKET_ID}>Other — Enter my local market or supermarket</option>
                    </select>
                    {!isCustomMarket && <MarketFreshness marketId={marketId} className="mt-1.5" />}
                  </div>

                  {isCustomMarket && (
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Enter Your Market or Supermarket Name
                      </label>
                      <input
                        type="text"
                        value={customMarketName}
                        onChange={(e) => setCustomMarketName(e.target.value)}
                        placeholder="e.g. Spar Enugu, Justrite Oshodi, or Oja Oba Market"
                        className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-sm min-h-[46px]"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <PrivacyNoticeTrigger label="NDPA Privacy Notice" />
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Household & Budget */}
            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold text-[var(--ck-primary)]">
                    Step 2 of 5 · Household & Naira Anchor
                  </p>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
                    Who are we planning for?
                  </h1>
                  <p className="text-sm text-[var(--ck-text-muted)] mt-1">
                    Portions and grocery quantities scale automatically to your household size and typical budget.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ck-text-muted)]">
                      <Users className="w-4 h-4 text-[var(--ck-primary)]" />
                      <span>Adults</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setAdults((a) => Math.max(1, a - 1))}
                        className="w-9 h-9 rounded-lg border border-[var(--ck-border)] font-bold"
                      >
                        −
                      </button>
                      <span className="font-mono-num text-xl font-bold w-6 text-center">{adults}</span>
                      <button
                        type="button"
                        onClick={() => setAdults((a) => Math.min(15, a + 1))}
                        className="w-9 h-9 rounded-lg border border-[var(--ck-border)] font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ck-text-muted)]">
                      <Users className="w-4 h-4 text-[var(--ck-accent)]" />
                      <span>Children</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setChildren((c) => Math.max(0, c - 1))}
                        className="w-9 h-9 rounded-lg border border-[var(--ck-border)] font-bold"
                      >
                        −
                      </button>
                      <span className="font-mono-num text-xl font-bold w-6 text-center">{children}</span>
                      <button
                        type="button"
                        onClick={() => setChildren((c) => Math.min(15, c + 1))}
                        className="w-9 h-9 rounded-lg border border-[var(--ck-border)] font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <ChildAgesInput count={children} ages={childAges} onChange={setChildAges} idPrefix="onboarding-child-age" />

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Default Food Budget (₦)</label>
                    <FigureInput
                      id="onboarding-budget"
                      field={budget}
                      grouped
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-base font-mono-num font-bold min-h-[46px]"
                    />
                    <p className="text-[11px] text-[var(--ck-text-muted)] mt-1 font-mono-num">
                      {budget.value != null
                        ? `${formatNaira(budget.value)} across ${formatDayCount(durationDays)}`
                        : `Enter a budget for ${formatDayCount(durationDays)}`}
                    </p>
                    <BudgetFloorHint
                      floor={budgetFloor}
                      budget={budget.lastValid}
                      days={floorArgs.durationDays}
                      periods={ALL_MEAL_PERIODS}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Default Rhythm</label>
                    <select
                      value={durationDays}
                      onChange={(e) => handleRhythmChange(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[46px]"
                    >
                      {RHYTHM_OPTIONS.map((opt) => (
                        <option key={opt.days} value={opt.days}>
                          {opt.label}
                        </option>
                      ))}
                      {!RHYTHM_OPTIONS.some((opt) => opt.days === durationDays) && (
                        <option value={durationDays}>{rhythmLabelFor(durationDays)}</option>
                      )}
                    </select>
                  </div>
                </div>

                {durationDays <= 7 && (
                  <div>
                    <p className="text-xs font-semibold mb-2">
                      Which days do you usually cook? ({formatDayCount(selectedDays.length)})
                    </p>
                    <div className="grid grid-cols-7 gap-1.5">
                      {DAYS_OF_WEEK.map((d) => {
                        const active = selectedDays.includes(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleWeekday(d)}
                            className={`py-2.5 rounded-xl text-xs font-semibold border min-h-[42px] transition-colors ${
                              active
                                ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                                : 'border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text-muted)]'
                            }`}
                          >
                            {d}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-5 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[46px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!budget.submit()) return;
                      setStep(3);
                    }}
                    disabled={!budget.isValid}
                    className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px] disabled:opacity-60"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Diet, Allergies & Dislikes */}
            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold text-[var(--ck-primary)]">
                    Step 3 of 5 · Dietary Safety
                  </p>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
                    Any allergies or foods you avoid?
                  </h1>
                  <p className="text-sm text-[var(--ck-text-muted)] mt-1">
                    Both our planner and Chowie enforce these strictly so unsafe meals never appear.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">Dietary Pattern</label>
                  <select
                    value={dietType}
                    onChange={(e) => setDietType(e.target.value as DietType)}
                    className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[46px]"
                  >
                    <option value="none">No restriction (All Nigerian dishes)</option>
                    <option value="halal">Halal</option>
                    <option value="pescatarian">Pescatarian (Fish & Plant-based)</option>
                    <option value="vegetarian">Vegetarian</option>
                    <option value="vegan">Vegan</option>
                  </select>
                </div>

                <div>
                  <p className="text-xs font-semibold mb-2">Allergies (strictly excluded)</p>
                  <AllergyPicker value={allergies} onChange={setAllergies} />
                </div>

                <div>
                  <p className="text-xs font-semibold mb-2">Dislikes</p>
                  <DislikePicker value={dislikes} onChange={setDislikes} />
                </div>

                <div>
                  <p className="text-xs font-semibold mb-2">Health conditions (optional)</p>
                  <HealthConditionPicker value={healthConditions} onChange={setHealthConditions} />
                </div>

                <div>
                  <p className="text-xs font-semibold mb-2">Home cuisines (optional)</p>
                  <HomeCuisinePicker
                    value={homeCuisines}
                    include={includeHomeCuisines}
                    onChange={setHomeCuisines}
                    onIncludeChange={setIncludeHomeCuisines}
                  />
                </div>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-5 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[46px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 4: Living Pantry */}
            {step === 4 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold text-[var(--ck-primary)]">
                    Step 4 of 5 · Saved Living Pantry
                  </p>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
                    What do you already have at home?
                  </h1>
                  <p className="text-sm text-[var(--ck-text-muted)] mt-1">
                    We save these directly to your email profile and subtract them from grocery shopping totals automatically.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  {NIGERIAN_PANTRY_STAPLES.map((item) => {
                    const checked = pantryItems.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleItem(pantryItems, setPantryItems, item)}
                        className={`text-left px-4 py-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 min-h-[46px] transition-colors ${
                          checked
                            ? 'border-[var(--ck-primary)] bg-[var(--ck-success-bg)] text-[var(--ck-success-text)]'
                            : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                        }`}
                      >
                        <span>{item}</span>
                        {checked && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {/* Custom pantry entry */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customPantryInput}
                    onChange={(e) => setCustomPantryInput(e.target.value)}
                    placeholder="Add another item in your kitchen (e.g. Ogbono, Milo, Curry)…"
                    className="flex-1 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomPantry}
                    className="ck-btn-lift px-4 py-2 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-xs font-semibold inline-flex items-center gap-1.5 min-h-[44px]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </div>

                {pantryItems.filter((p) => !NIGERIAN_PANTRY_STAPLES.includes(p)).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {pantryItems
                      .filter((p) => !NIGERIAN_PANTRY_STAPLES.includes(p))
                      .map((customItem) => (
                        <button
                          key={customItem}
                          type="button"
                          onClick={() => toggleItem(pantryItems, setPantryItems, customItem)}
                          className="px-3 py-1.5 rounded-xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] border border-[var(--ck-primary)]/40 text-xs font-semibold"
                        >
                          {customItem} ×
                        </button>
                      ))}
                  </div>
                )}

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-5 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[46px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
                  >
                    <span>Style My Experience</span>
                    <Palette className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 5: Glossy Experience Color Studio */}
            {step === 5 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold text-[var(--ck-primary)]">
                    Step 5 of 5 · Glossy Experience Color Studio
                  </p>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
                    Choose your signature glossy color
                  </h1>
                  <p className="text-sm text-[var(--ck-text-muted)] mt-1">
                    Keep our warm ChowKart Original theme, select a curated luxury palette, or pick any color on the spectrum — watch the whole interface transform live.
                  </p>
                </div>

                {/* Full-Spectrum Custom Color Picker */}
                <div className="ck-obsidian-gloss rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Pick Any Custom Glossy Color</span>
                      </p>
                      <p className="text-xs text-white/75 mt-0.5">
                        Automatically crafts luminous glass surfaces, ambient glows, and sharp readable contrast.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Pick any theme color"
                        value={customColor}
                        onChange={(e) => {
                          setHexDraft(e.target.value.toUpperCase());
                          setCustomTheme(e.target.value);
                        }}
                        className="w-11 h-11 rounded-xl border border-white/25 bg-transparent cursor-pointer"
                      />
                      <input
                        type="text"
                        value={hexDraft}
                        onChange={(e) => {
                          const v = e.target.value;
                          setHexDraft(v);
                          const norm = normalizeHexColor(v);
                          if (norm) setCustomTheme(norm);
                        }}
                        aria-label="Hex color code"
                        className="w-24 rounded-xl border border-white/20 bg-white/10 px-2.5 py-2 text-xs font-mono-num text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                    {LUXURY_JEWEL_PRESETS.map((preset) => {
                      const active = theme === 'custom' && customColor === preset.hex;
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          title={preset.name}
                          onClick={() => {
                            setHexDraft(preset.hex);
                            setCustomTheme(preset.hex);
                          }}
                          className={`h-10 rounded-xl border flex items-center justify-center transition-transform hover:scale-105 ${
                            active ? 'border-white ring-2 ring-white/50' : 'border-white/20'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        >
                          {active && <Check className="w-4 h-4 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Curated 7 Signature Themes */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--ck-text-muted)]">Or pick a curated signature atmosphere</p>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {CHOWKART_THEMES.map((t) => {
                      const active = theme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTheme(t.id)}
                          className={`ck-btn-lift text-left px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 ${
                            active
                              ? 'border-[var(--ck-primary)] bg-[var(--ck-success-bg)]/55'
                              : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex -space-x-1 shrink-0">
                              {t.swatches.slice(0, 3).map((hex) => (
                                <span
                                  key={hex}
                                  className="w-4 h-4 rounded-full border border-black/15"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                            <span className="font-semibold text-xs truncate">{t.name}</span>
                          </div>
                          {active && <Check className="w-4 h-4 text-[var(--ck-primary)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="px-5 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[46px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleFinish()}
                    className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
                  >
                    <span>{saving ? 'Saving Kitchen…' : 'Enter My Kitchen & Plan'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                {saveError && (
                  <p role="alert" className="text-sm font-semibold text-[var(--ck-danger)]">
                    {saveError}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
