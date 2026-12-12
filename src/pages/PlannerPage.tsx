import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDebouncedValue } from '../hooks/useMediaQuery';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, LocateFixed, Plus, Sparkles, Tag } from 'lucide-react';
import {
  COMMON_ALLERGIES,
  COMMON_DISLIKES,
  CUSTOM_MARKET_ID,
  NIGERIAN_PANTRY_STAPLES,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';
import { AllergyPicker } from '../components/AllergyPicker';
import { DislikePicker } from '../components/DislikePicker';
import { ChoiceSummary } from '../components/ChoiceSummary';
import { summarizeChoices } from '../lib/choiceSummary';
import { CookFromStock } from '../components/CookFromStock.js';
import { MarketFreshness, useMarketUpdatedLabel } from '../components/MarketFreshness';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { useMarketPicker } from '../hooks/useMarketPicker';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { useStock } from '../context/StockContext';
import { FigureInput } from '../components/FigureInput.js';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import { planBalance, PLATE_LABEL } from '../lib/nutrition';
import {
  dayLabelsFor,
  DAYS_OF_WEEK,
  formatDayCount,
  RHYTHM_OPTIONS,
} from '../lib/planningDays.js';
import { estimateBudgetFloor, formatNaira, generatePlan } from '../lib/plannerEngine';
import { ALL_MEAL_PERIODS, wantedMealPeriods } from '../lib/mealPeriods';
import { BudgetFloorHint } from '../components/BudgetFloorHint';
import { PlanMealsPreview } from '../components/PlanMealsPreview';
import { preferredCuisines } from '../lib/cuisines.js';
import { nextPlannerSeed, type PlannerSeed } from '../lib/plannerSeed.js';
import { savedHealthConditions } from '../lib/healthConditions';
import { suggestMealsFromStock } from '../lib/stockSuggestions.js';
import type { BudgetRescueOption, CookingStyle, DietType, MealPeriod, PlanFocusMode } from '../types/chowkart';

/** Where saved allergies and dislikes are edited. */
const SETTINGS_PATH = '/profile';

/**
 * Holds the form back until the profile has loaded, then mounts it once with a
 * seed taken from that profile (see lib/plannerSeed.ts). No frame is drawn
 * with the built-in defaults, and a later profile update cannot overwrite
 * what the user has typed.
 */
export const PlannerPage: React.FC = () => {
  const { user, isGuest, profile, profileLoading } = useAuth();
  const expectedUid = user ? user.uid : isGuest ? 'guest' : null;
  const seedRef = useRef<PlannerSeed | null>(null);
  seedRef.current = nextPlannerSeed(seedRef.current, { profile, profileLoading, expectedUid });
  if (!seedRef.current) {
    return (
      <p role="status" className="text-sm text-[var(--ck-text-muted)] py-10 text-center">
        Loading your household details…
      </p>
    );
  }
  return (
    <PlannerForm
      key={seedRef.current.uid ?? 'fallback'}
      seed={seedRef.current}
      preferCuisines={preferredCuisines(profile)}
      healthConditions={savedHealthConditions(profile)}
    />
  );
};

const PlannerForm: React.FC<{ seed: PlannerSeed; preferCuisines: string[]; healthConditions: string[] }> = ({ seed, preferCuisines, healthConditions }) => {
  const { user, isGuest } = useAuth();
  const childAges = seed.childAges;
  const { markets, marketPrices, createAndActivatePlan, activePlan } = usePlan();
  const { plannerStock, stock, loading: stockLoading } = useStock();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  // The plan id seeds the meal choices, so the receipt and the saved plan must share one.
  const [planId] = useState(() => `plan_${Date.now()}`);
  const adultsField = useFigureInput({
    initial: seed.adults,
    ...FIGURE_LIMITS.householdAdults,
    noun: 'Adults',
  });
  const childrenField = useFigureInput({
    initial: seed.children,
    ...FIGURE_LIMITS.householdChildren,
    noun: 'Children',
  });
  const budget = useFigureInput({
    initial: seed.budgetNgn,
    ...FIGURE_LIMITS.budgetNgn,
    noun: 'Budget',
  });
  const initialDays = seed.days;
  const daysField = useFigureInput({
    initial: initialDays,
    ...FIGURE_LIMITS.planningDays,
    noun: 'Days',
  });
  const [selectedDays, setSelectedDays] = useState<string[]>(() =>
    seed.selectedDays.length > 0 ? seed.selectedDays : dayLabelsFor(initialDays)
  );
  const durationDays = daysField.lastValid ?? initialDays;
  const {
    selectedState,
    changeState,
    area: locationArea,
    setArea: setLocationArea,
    marketId,
    setMarketId,
    customMarketName,
    setCustomMarketName,
    isCustomMarket,
    stateAreas: stateLocations,
    stateMarkets,
    cheapestNearby,
    locating,
    locationStatus,
    detectLocation,
    pickCheapestNearby,
    resolvedMarketId,
    resolvedMarketName,
  } = useMarketPicker({
    initialState: seed.state,
    initialArea: seed.area,
    initialMarketId: seed.marketId,
  });
  const updatedLabel = useMarketUpdatedLabel();

  const [dietType, setDietType] = useState<DietType>(seed.dietType);
  const [allergies, setAllergies] = useState<string[]>(seed.allergies);
  const [dislikes, setDislikes] = useState<string[]>(seed.dislikes);
  const [pantryItems, setPantryItems] = useState<string[]>(seed.pantryItems);
  const [customPantryInput, setCustomPantryInput] = useState('');
  // Start from the choices the current plan was built with, so a new plan keeps them.
  const [focusMode, setFocusMode] = useState<PlanFocusMode>(() => activePlan?.focusMode ?? 'balanced');
  const [cookingStyle, setCookingStyle] = useState<CookingStyle>(() => activePlan?.cookingStyle ?? seed.cookingStyle);
  const [mealPeriods, setMealPeriods] = useState<MealPeriod[]>(() => wantedMealPeriods(activePlan?.mealPeriods));
  const toggleMealPeriod = (period: MealPeriod) => {
    setMealPeriods((prev) => {
      if (prev.includes(period)) return prev.length <= 1 ? prev : prev.filter((p) => p !== period);
      return ALL_MEAL_PERIODS.filter((p) => p === period || prev.includes(p));
    });
  };
  const [includeLogisticsBuffer, setIncludeLogisticsBuffer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDays((prev) => {
      const next = dayLabelsFor(durationDays, prev);
      if (next.length === prev.length && next.every((d, i) => d === prev[i])) return prev;
      return next;
    });
  }, [durationDays]);

  const previewArgs = useMemo(
    () => ({
      userId: user?.uid || 'guest',
      totalBudget: budget.lastValid ?? 18000,
      durationDays,
      selectedDays: selectedDays.length > 0 ? selectedDays : dayLabelsFor(durationDays),
      householdAdults: adultsField.lastValid ?? 1,
      householdChildren: childrenField.lastValid ?? 0,
      marketId: resolvedMarketId,
      dietType,
      allergies,
      dislikes,
      pantryItems,
      focusMode,
      cookingStyle,
      mealPeriods,
      includeLogisticsBuffer,
    }),
    [
      user?.uid,
      budget.lastValid,
      durationDays,
      selectedDays,
      adultsField.lastValid,
      childrenField.lastValid,
      resolvedMarketId,
      dietType,
      allergies,
      dislikes,
      pantryItems,
      focusMode,
      cookingStyle,
      mealPeriods,
      includeLogisticsBuffer,
    ]
  );
  // Building a plan takes a moment on phones, so the preview waits until typing pauses instead
  // of rebuilding on every keystroke.
  const deferredPreviewArgs = useDebouncedValue(previewArgs, 450);

  const preview = useMemo(() => {
    return generatePlan(
      {
        ...plannerStock(),
        preferCuisines,
        healthConditions,
        householdChildAges: childAges,
        ...deferredPreviewArgs,
        locationArea: '',
        marketName: '',
      },
      marketPrices,
      planId,
      markets
    );
  }, [
    deferredPreviewArgs,
    marketPrices,
    markets,
    planId,
    plannerStock,
    preferCuisines,
    healthConditions,
    childAges,
    stock, // re-estimate when kitchen stock changes
  ]);

  // The least these days and meals cost, shown under the budget while it is typed.
  const budgetFloor = useMemo(
    () =>
      estimateBudgetFloor(
        { ...plannerStock(), householdChildAges: childAges, ...deferredPreviewArgs, preferCuisines, healthConditions },
        marketPrices
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deferredPreviewArgs, marketPrices, plannerStock, preferCuisines, healthConditions, stock, childAges]
  );

  const cookFromStock = useMemo(
    () =>
      suggestMealsFromStock({
        stock,
        householdAdults: deferredPreviewArgs.householdAdults,
        householdChildren: deferredPreviewArgs.householdChildren,
        householdChildAges: childAges,
        totalBudget: deferredPreviewArgs.totalBudget,
        marketId: deferredPreviewArgs.marketId,
        dietType: deferredPreviewArgs.dietType,
        allergies: deferredPreviewArgs.allergies,
        dislikes: deferredPreviewArgs.dislikes,
        healthConditions,
        pantryItems: deferredPreviewArgs.pantryItems,
        allPrices: marketPrices,
      }),
    [stock, deferredPreviewArgs, marketPrices, healthConditions, childAges]
  );


  const toggleVal = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    val: string,
    minLen = 0
  ) => {
    setter((prev) => {
      if (prev.includes(val)) {
        if (prev.length <= minLen) return prev;
        return prev.filter((i) => i !== val);
      }
      return [...prev, val];
    });
  };

  const toggleWeekday = (day: string) => {
    let next: string[];
    if (selectedDays.includes(day)) {
      if (selectedDays.length <= 1) return;
      next = selectedDays.filter((i) => i !== day);
    } else {
      next = [...selectedDays, day];
    }
    const weekdays = DAYS_OF_WEEK.filter((d) => next.includes(d));
    daysField.reset(weekdays.length);
    setSelectedDays(weekdays);
  };

  const handleAddCustomPantry = () => {
    const trimmed = customPantryInput.trim();
    if (!trimmed) return;
    if (!pantryItems.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setPantryItems((prev) => [...prev, trimmed]);
    }
    setCustomPantryInput('');
  };

  const applyRescueOption = (opt: BudgetRescueOption) => {
    if (opt.actionType === 'reduce_meals') {
      const next = Array.isArray(opt.payload.mealPeriods) ? wantedMealPeriods(opt.payload.mealPeriods as string[]) : null;
      if (next) setMealPeriods(next);
      return;
    }
    if (opt.actionType === 'raise_budget') {
      const next = Number(opt.payload.totalBudget);
      if (Number.isFinite(next) && next > 0) budget.reset(next);
      return;
    }
    if (opt.actionType === 'reduce_days') {
      const nextDays = Number(opt.payload.newDurationDays);
      if (Number.isFinite(nextDays) && nextDays >= 1) {
        daysField.reset(nextDays);
        setSelectedDays((prev) => dayLabelsFor(nextDays, prev));
      }
      return;
    }
    if (opt.actionType === 'switch_market') {
      const nextMarketId = String(opt.payload.marketId || '');
      if (nextMarketId) setMarketId(nextMarketId);
      return;
    }
    if (opt.actionType === 'swap_proteins') {
      const excludeDislike = typeof opt.payload.excludeDislike === 'string' ? opt.payload.excludeDislike : '';
      if (excludeDislike) {
        setDislikes((prev) => (prev.includes(excludeDislike) ? prev : [...prev, excludeDislike]));
      }
    }
  };

  const isEmptyPreview = preview.groceryItems.length === 0 && preview.meals.length === 0;

  const handleGenerateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview.noCompatibleMeals || isEmptyPreview) return;
    const budgetOk = budget.submit();
    const adultsOk = adultsField.submit();
    const childrenOk = childrenField.submit();
    const daysOk = daysField.submit();
    if (!budgetOk || !adultsOk || !childrenOk || !daysOk) return;
    setSaveError(null);
    setSaving(true);
    try {
      await createAndActivatePlan({
        title: title.trim() || undefined,
        totalBudget: budget.value!,
        durationDays: daysField.value!,
        selectedDays: dayLabelsFor(daysField.value!, selectedDays),
        householdAdults: adultsField.value!,
        householdChildren: childrenField.value!,
        locationArea: `${locationArea}, ${selectedState}`,
        marketId: resolvedMarketId,
        marketName: resolvedMarketName,
        dietType,
        allergies,
        dislikes,
        pantryItems,
        focusMode,
        cookingStyle,
        mealPeriods,
        includeLogisticsBuffer,
        preferCuisines,
      }, planId);
      navigate('/grocery-list');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save your plan. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--ck-primary)]">Nationwide Plan Architect</p>
          <h1 className="font-editorial text-3xl lg:text-4xl font-semibold mt-0.5">
            Meal &amp; Grocery Planner
          </h1>
          <p className="text-sm text-[var(--ck-text-muted)] mt-1">
            Plan across any Nigerian state, open market or supermarket — including pepper-grinding, transport, and gas reserves.
          </p>
        </div>
        {isGuest && (
          <Link
            to="/register"
            className="text-xs font-semibold text-[var(--ck-primary)] hover:underline"
          >
            Sign up with email to save plans to history →
          </Link>
        )}
      </div>

      <form onSubmit={handleGenerateAndSave} className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        <div className="lg:col-span-7 min-w-0 rounded-[24px] ck-panel p-6 lg:p-8 divide-y divide-[var(--ck-border)] space-y-7">
          {/* Section 1: Budget & Household */}
          <section className="space-y-4">
            <h2 className="font-editorial text-xl font-semibold">01. Budget, Household &amp; Days</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="plan-budget" className="block text-xs font-semibold mb-1.5">
                  Available Budget (₦)
                </label>
                <FigureInput
                  id="plan-budget"
                  field={budget}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-base font-mono-num font-bold min-h-[46px]"
                />
                <BudgetFloorHint
                  floor={budgetFloor}
                  budget={budget.lastValid}
                  days={deferredPreviewArgs.durationDays}
                  periods={deferredPreviewArgs.mealPeriods}
                />
              </div>

              <div>
                <label htmlFor="plan-title" className="block text-xs font-semibold mb-1.5">
                  Plan Label (optional)
                </label>
                <input
                  id="plan-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. November Abuja Household Run"
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-sm min-h-[46px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="plan-adults" className="block text-xs font-semibold mb-1.5">
                  Adults
                </label>
                <FigureInput
                  id="plan-adults"
                  field={adultsField}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-sm font-mono-num min-h-[46px]"
                />
              </div>
              <div>
                <label htmlFor="plan-children" className="block text-xs font-semibold mb-1.5">
                  Children
                </label>
                <FigureInput
                  id="plan-children"
                  field={childrenField}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-sm font-mono-num min-h-[46px]"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold mb-2">Planning days</p>
              <div className="flex flex-wrap gap-1.5">
                {RHYTHM_OPTIONS.map((opt) => {
                  const active = daysField.isValid && daysField.value === opt.days;
                  return (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => {
                        daysField.reset(opt.days);
                        setSelectedDays(dayLabelsFor(opt.days));
                      }}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold min-h-[42px] transition-colors ${
                        active
                          ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                          : 'border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text-muted)]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 max-w-[12rem]">
                <label htmlFor="plan-days" className="block text-xs font-semibold mb-1.5">
                  Custom days
                </label>
                <FigureInput
                  id="plan-days"
                  field={daysField}
                  aria-label="Custom days"
                  placeholder="1–31"
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-sm font-mono-num min-h-[46px]"
                />
              </div>
              {durationDays <= 7 ? (
                <div className="mt-3">
                  <p className="text-xs font-semibold mb-2">Cooking days ({formatDayCount(selectedDays.length)})</p>
                  <div className="grid grid-cols-7 gap-1.5">
                    {DAYS_OF_WEEK.map((d) => {
                      const active = selectedDays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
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
              ) : (
                <p className="text-[11px] text-[var(--ck-text-muted)] mt-2">
                  This plan covers {formatDayCount(durationDays)} (Day 1 to Day {durationDays}).
                </p>
              )}
            </div>
          </section>

          {/* Section 2: Nationwide State, Market & Cooking Rhythm */}
          <section className="pt-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial text-xl font-semibold">02. State, Market &amp; Kitchen Rhythm</h2>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={locating}
                  onClick={() => void detectLocation()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[36px] disabled:opacity-60"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-[var(--ck-primary)]" />
                  <span>{locating ? 'Locating…' : 'Use my location'}</span>
                </button>
                {cheapestNearby && (
                  <button
                    type="button"
                    onClick={() => pickCheapestNearby()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-primary)]/40 bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] text-xs font-semibold min-h-[36px]"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Cheapest nearby</span>
                  </button>
                )}
              </div>
            </div>
            {locationStatus && (
              <p role="status" className="text-xs text-[var(--ck-primary)] font-medium">
                {locationStatus}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="plan-state" className="block text-xs font-semibold mb-1.5">
                  State / FCT
                </label>
                <select
                  id="plan-state"
                  value={selectedState}
                  onChange={(e) => changeState(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-3.5 py-3 text-sm min-h-[46px]"
                >
                  {NIGERIAN_STATES.map((s) => (
                    <option key={s.state} value={s.state}>
                      {s.state} ({s.capitalOrHub})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="plan-area" className="block text-xs font-semibold mb-1.5">
                  City / Neighbourhood
                </label>
                <input
                  id="plan-area"
                  type="text"
                  value={locationArea}
                  onChange={(e) => setLocationArea(e.target.value)}
                  list="planner-areas"
                  placeholder="Enter your city or neighbourhood"
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-3.5 py-3 text-sm min-h-[46px]"
                />
                <datalist id="planner-areas">
                  {stateLocations.map((loc) => (
                    <option key={loc.area} value={loc.area} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label htmlFor="plan-market" className="block text-xs font-semibold mb-1.5">
                Preferred Market or Supermarket
              </label>
              <select
                id="plan-market"
                value={marketId}
                onChange={(e) => setMarketId(e.target.value)}
                className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-3.5 py-3 text-sm min-h-[46px]"
              >
                {stateMarkets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.type} · {m.area} · {updatedLabel(m.id)})
                  </option>
                ))}
                <option value={CUSTOM_MARKET_ID}>Other — Use my local market / supermarket</option>
              </select>
              {!isCustomMarket && <MarketFreshness marketId={marketId} className="mt-1.5" />}
            </div>

            {isCustomMarket && (
              <div>
                <label className="block text-xs font-semibold mb-1.5">Your Market / Supermarket Name</label>
                <input
                  type="text"
                  value={customMarketName}
                  onChange={(e) => setCustomMarketName(e.target.value)}
                  placeholder="e.g. Spar Enugu, Justrite Oshodi, or Oja Oba Market"
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-2.5 text-sm min-h-[44px]"
                />
              </div>
            )}

            <div>
              <p className="text-xs font-semibold mb-2">Meals each day</p>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Meals each day">
                {ALL_MEAL_PERIODS.map((period) => {
                  const on = mealPeriods.includes(period);
                  return (
                    <button
                      key={period}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleMealPeriod(period)}
                      className={`px-2.5 py-2.5 rounded-xl border text-xs font-semibold min-h-[42px] transition-colors ${
                        on
                          ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                          : 'border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text-muted)]'
                      }`}
                    >
                      {period}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--ck-text-muted)] mt-1">
                Only the meals you cook at home. Fewer meals make a small budget cover more days.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold mb-2">Budget Strategy</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'balanced', label: 'Balanced' },
                      { id: 'stretch_budget', label: 'Stretch ₦' },
                      { id: 'high_protein', label: 'Protein+' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setFocusMode(mode.id)}
                      className={`px-2.5 py-2.5 rounded-xl border text-xs font-semibold min-h-[42px] transition-colors ${
                        focusMode === mode.id
                          ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                          : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                {focusMode === 'stretch_budget' && (
                  <p className="text-[11px] text-[var(--ck-text-muted)] mt-1">
                    Plans to spend about 70 to 80% of your budget and keeps the rest back. It cannot make a budget that is too small cover more.
                  </p>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold mb-2">Cooking Rhythm</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Any Pace' },
                      { id: 'quick', label: 'Quick ≤25m' },
                      { id: 'batch', label: 'Pot mode' },
                    ] as const
                  ).map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => setCookingStyle(style.id)}
                      className={`px-2.5 py-2.5 rounded-xl border text-xs font-semibold min-h-[42px] transition-colors ${
                        cookingStyle === style.id
                          ? 'bg-[var(--ck-accent)] text-[var(--ck-accent-fg)] border-[var(--ck-accent)]'
                          : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                      }`}
                    >
                      {style.label}
                    </button>
                  ))}
                </div>
                {cookingStyle === 'batch' && (
                  <p className="text-[11px] text-[var(--ck-text-muted)] mt-1">
                    Cook once, eat twice: each lunch and dinner pot is cooked for two days, so every other day is a leftover day. Soups, stews, rice and porridges are picked because they keep well.
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] cursor-pointer">
              <input
                type="checkbox"
                checked={includeLogisticsBuffer}
                onChange={(e) => setIncludeLogisticsBuffer(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--ck-primary)]"
              />
              <span className="text-xs leading-relaxed">
                <strong className="block text-[var(--ck-text)]">
                  Include Nigerian Market Logistics, Pepper Grinding &amp; Gas Reserve (~8%)
                </strong>
                <span className="text-[var(--ck-text-muted)]">
                  Sets aside funds for keke/bus fare, pepper blending at market stalls, and cooking gas so your budget stays honest.
                </span>
              </span>
            </label>
          </section>

          {/* Section 3: Pantry, Allergies & Diet */}
          <section className="pt-7 space-y-5">
            <h2 className="font-editorial text-xl font-semibold">03. Kitchen Pantry &amp; Dietary Rules</h2>

            <ChoiceSummary
              title="Already in your kitchen (left off the list)"
              summary={summarizeChoices(pantryItems, [], { empty: 'Nothing ticked for this plan' })}
              editLabel="Change for this plan"
              note={<>Staples you always have are kept in <Link to="/kitchen-stock" className="underline">Kitchen Stock</Link>.</>}
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set([...NIGERIAN_PANTRY_STAPLES, ...pantryItems])).map((item) => {
                    const active = pantryItems.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleVal(setPantryItems, item)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium min-h-[38px] ${
                          active
                            ? 'bg-[var(--ck-success-bg)] border-[var(--ck-primary)] text-[var(--ck-success-text)] font-semibold'
                            : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5" />}
                        <span>{item.split('(')[0].trim()}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-2 max-w-md pt-1">
                  <input
                    type="text"
                    value={customPantryInput}
                    onChange={(e) => setCustomPantryInput(e.target.value)}
                    placeholder="Add custom pantry staple…"
                    className="flex-1 min-w-0 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2 text-xs min-h-[38px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomPantry}
                    className="px-3 py-1.5 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-xs font-semibold inline-flex items-center gap-1 min-h-[38px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </ChoiceSummary>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--ck-border)]">
              <div>
                <label htmlFor="plan-diet" className="block text-xs font-semibold mb-1.5">
                  Diet Type
                </label>
                <select
                  id="plan-diet"
                  value={dietType}
                  onChange={(e) => setDietType(e.target.value as DietType)}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                >
                  <option value="none">No restriction</option>
                  <option value="halal">Halal</option>
                  <option value="pescatarian">Pescatarian</option>
                  <option value="vegetarian">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                </select>
              </div>
            </div>

            <ChoiceSummary
              title="Allergies (always left out)"
              summary={summarizeChoices(allergies, COMMON_ALLERGIES)}
              editLabel="Change for this plan"
              note={<>Your saved allergies are in <Link to={SETTINGS_PATH} className="underline">Profile</Link>.</>}
            >
              <AllergyPicker value={allergies} onChange={setAllergies} size="sm" />
            </ChoiceSummary>

            <ChoiceSummary
              title="Dislikes"
              summary={summarizeChoices(dislikes, COMMON_DISLIKES)}
              editLabel="Change for this plan"
            >
              <DislikePicker value={dislikes} onChange={setDislikes} size="sm" />
            </ChoiceSummary>
          </section>
        </div>

        {/* Live Market Receipt Preview & Budget Rescue Column */}
        <aside className="lg:col-span-5 min-w-0 space-y-4 lg:sticky lg:top-20">
          <div className="rounded-[24px] ck-panel overflow-hidden">
            <div className="ck-woven-rule" aria-hidden="true" />
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[var(--ck-text-muted)]">
                    Live Estimate · {selectedState}
                  </p>
                  <h2 className="font-editorial text-2xl font-semibold mt-0.5">Market Receipt</h2>
                </div>
                <span className="text-xs font-medium text-[var(--ck-text-muted)] text-right max-w-[160px] truncate">
                  {resolvedMarketName}
                </span>
              </div>

              {(() => {
                const fieldError = [budget, adultsField, childrenField, daysField].map((f) => f.error).find(Boolean);
                return fieldError ? (
                  <p role="status" className="text-xs font-medium text-[var(--ck-danger)]">
                    {fieldError}. This estimate is still for your last valid entries.
                  </p>
                ) : null;
              })()}

              <div className="grid grid-cols-2 gap-4 py-4 border-y border-[var(--ck-border)]">
                <div>
                  <p className="text-xs text-[var(--ck-text-muted)]">Estimated Range</p>
                  <p className="font-mono-num text-lg font-bold mt-0.5">
                    {formatNaira(preview.plan.estimatedMinTotal)}–{formatNaira(preview.plan.estimatedMaxTotal)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[var(--ck-text-muted)]">Left at Max Est.</p>
                  <p
                    className="font-mono-num text-lg font-bold mt-0.5"
                    style={{
                      color:
                        preview.plan.estimatedMaxTotal > (budget.lastValid ?? 18000)
                          ? 'var(--ck-danger)'
                          : 'var(--ck-primary)',
                    }}
                  >
                    {formatNaira((budget.lastValid ?? 18000) - preview.plan.estimatedMaxTotal)}
                  </p>
                </div>
              </div>

              <div className="text-xs text-[var(--ck-text-muted)] flex justify-between font-mono-num">
                <span>{preview.groceryItems.length} basket line items</span>
                <span>{preview.meals.length} planned meals</span>
              </div>

              {preview.meals.length > 0 && (() => {
                const days = planBalance(preview.meals);
                const ok = days.filter((d) => d.balanced).length;
                return (
                  <p
                    className={`text-xs font-semibold rounded-xl px-3 py-2 ${
                      ok === days.length
                        ? 'bg-[var(--ck-success-bg)] text-[var(--ck-success-text)]'
                        : 'bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)]'
                    }`}
                  >
                    {ok === days.length
                      ? `Balanced every day: energy, protein and vegetables/fruit on ${formatDayCount(days.length)}`
                      : `${ok} of ${formatDayCount(days.length)} balanced. Your diet choices leave some days without ${[
                          ...new Set(days.flatMap((d) => d.missing)),
                        ]
                          .map((g) => PLATE_LABEL[g].toLowerCase())
                          .join(' or ')}`}
                  </p>
                );
              })()}

              {!preview.noCompatibleMeals && <PlanMealsPreview meals={preview.meals} />}

              {preview.noCompatibleMeals && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--ck-danger)] p-4 text-xs flex items-start gap-2"
                  style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
                >
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-bold">No meals match your allergies, diet and dislikes yet</p>
                    <p>
                      To keep you safe, ChowKart will not suggest meals that may contain your allergens. Try removing a
                      dislike or changing the diet type.
                    </p>
                  </div>
                </div>
              )}

              {!preview.noCompatibleMeals && (preview.cuisineNote || preview.varietyNote || preview.healthNote) && (
                <div
                  role="status"
                  className="rounded-xl border border-[var(--ck-border)] p-4"
                  style={{ backgroundColor: 'var(--ck-warn-bg)', color: 'var(--ck-warn-text)' }}
                >
                  <p className="text-xs leading-relaxed">{[preview.cuisineNote, preview.varietyNote, preview.healthNote].filter(Boolean).join(' ')}</p>
                </div>
              )}

              {!preview.noCompatibleMeals && preview.budgetMessage && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--ck-border)] p-4 space-y-3"
                  style={{ backgroundColor: 'var(--ck-warn-bg)', color: 'var(--ck-warn-text)' }}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                    <p className="text-xs leading-relaxed">{preview.budgetMessage}</p>
                  </div>
                  {preview.rescueOptions.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-black/10">
                      <p className="text-[11px] font-bold uppercase tracking-wide">Quick budget rescue options</p>
                      {preview.rescueOptions.map((opt) => (
                        <div
                          key={opt.id}
                          className="rounded-xl bg-[var(--ck-surface)] text-[var(--ck-text)] border border-[var(--ck-border)] p-3 flex items-start justify-between gap-2.5"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-semibold leading-snug">{opt.title}</p>
                            <p className="text-[11px] text-[var(--ck-text-muted)] leading-snug">{opt.description}</p>
                            {opt.estimatedSavingsMax > 0 && (
                              <p className="text-[11px] font-mono-num font-semibold text-[var(--ck-primary)]">
                                {opt.estimatedSavingsMin === opt.estimatedSavingsMax
                                  ? `About ${formatNaira(opt.estimatedSavingsMax)} less`
                                  : `Est. save ${formatNaira(opt.estimatedSavingsMin)}–${formatNaira(opt.estimatedSavingsMax)}`}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => applyRescueOption(opt)}
                            className="shrink-0 px-3 py-1.5 rounded-lg bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[34px]"
                          >
                            Apply
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!preview.noCompatibleMeals && preview.requestedPlanFits && (
                <div
                  className="rounded-xl border border-[var(--ck-primary)] p-3.5 text-xs flex items-center gap-2.5"
                  style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>
                    Safe within your {formatNaira(budget.lastValid ?? 18000)} budget even at the upper estimate.
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={saving || preview.noCompatibleMeals || isEmptyPreview || !budget.isValid || !adultsField.isValid || !childrenField.isValid || !daysField.isValid}
                className="ck-btn-lift w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[48px] disabled:opacity-60"
              >
                <span>{saving ? 'Saving plan…' : 'Save plan'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="text-[11px] text-center text-[var(--ck-text-muted)]">
                Saves these meals to your timetable and opens your grocery list.
              </p>
              {saveError && (
                <p role="alert" className="text-xs font-semibold text-[var(--ck-danger)]">
                  {saveError}
                </p>
              )}
            </div>
          </div>

          <CookFromStock
            result={cookFromStock}
            budgetLabel={`your ${formatNaira(budget.lastValid ?? 18000)} budget`}
            stockLoading={stockLoading}
          />
        </aside>
      </form>
    </div>
  );
};
