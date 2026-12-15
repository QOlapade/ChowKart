import React, { useEffect, useMemo, useState } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChefHat, Clock, Flame, MoreHorizontal, Plus, RefreshCw, Search, Sparkles, Trash2, UtensilsCrossed } from 'lucide-react';
import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog';
import { useCatalog } from '../context/CatalogContext';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { DayBalanceStrip } from '../components/BalancedEating';
import { fitsSlot, formatNaira, getAlternativeMealsForSlot, isMealCompatible, isSwallowMeal } from '../lib/plannerEngine';
import { basketNote } from '../lib/basketNote';
import { recipeForMeal } from '../lib/catalog';
import { isRecipeEligibleForPlanning } from '../lib/recipeQuality';
import { formatPrepTime } from '../lib/prepTime';
import { estimateServingNutrition, formatNutrition } from '../lib/mealNutrition';
import { mealImagePath } from '../lib/mealImage';
import { isLeftover, leftoverSourceId, potCovers, potStep, servingsNow } from '../lib/potMode';
import { clampDayIndex, formatDayOrdinal } from '../lib/planningDays';
import type { MealPeriod, MealTemplate, PlannedMeal } from '../types/chowkart';
import { currentFoodRules } from '../lib/dietarySafety';
import { filterSwapOptions, SWAP_CHIPS, type SwapChip } from '../lib/swapFilters';

export const MealsPage: React.FC = () => {
  const { profile } = useAuth();
  const healthConditions = profile?.healthConditions;
  const {
    activePlan,
    meals,
    groceryItems,
    marketPrices,
    replacePlannedMeal,
    updateMealServings,
    removePlannedMeal,
    addManualMeal,
    regenerateDayMeals,
    regenerateEntirePlan,
    markMealCooked,
    markMealNotCooked,
    planNotice,
  } = usePlan();
  // Profile first: the plan's own copy goes stale when allergies change later.
  const foodRules = useMemo(() => currentFoodRules(profile, activePlan), [profile, activePlan]);
  const { version: catalogVersion } = useCatalog();
  const [cookNotice, setCookNotice] = useState<string | null>(null);
  const [cookingId, setCookingId] = useState<string | null>(null);

  const toggleCooked = async (meal: PlannedMeal) => {
    setCookingId(meal.id);
    try {
      if (meal.cookedAt) {
        await markMealNotCooked(meal.id);
        setCookNotice(`${meal.name}: ingredients put back in your kitchen stock.`);
      } else {
        const { missing } = await markMealCooked(meal.id);
        setCookNotice(
          missing.length > 0
            ? `Marked as cooked. Used what was in stock; not in your stock: ${missing.join(', ')}.`
            : `Marked as cooked. Ingredients taken out of your kitchen stock.`
        );
      }
    } catch (err) {
      setCookNotice(err instanceof Error ? `Could not update: ${err.message}` : 'Could not update. Please try again.');
    } finally {
      setCookingId(null);
      setTimeout(() => setCookNotice(null), 5000);
    }
  };

  const [activeDayIdx, setActiveDayIdx] = useState(0);
  // Tailwind's lg breakpoint.
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [detailMeal, setDetailMeal] = useState<PlannedMeal | null>(null);
  const [replaceModalMeal, setReplaceModalMeal] = useState<{
    meal: PlannedMeal;
    cheaperOnly: boolean;
  } | null>(null);
  const [addSlot, setAddSlot] = useState<{ dayIndex: number; dayLabel: string; period: MealPeriod } | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  // Which dish is being swapped in right now, and the error if the save failed.
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [swapError, setSwapError] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState('');
  const [swapChips, setSwapChips] = useState<SwapChip[]>([]);
  // The last swap, so it can be undone from the toast for a few seconds.
  const [lastSwap, setLastSwap] = useState<{ mealId: string; from: MealTemplate; fromName: string; toName: string } | null>(
    null
  );
  // Which meal card has its More menu (Cheaper, Remove) open.
  const [menuMealId, setMenuMealId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    if (!lastSwap) return;
    const t = setTimeout(() => setLastSwap(null), 8000);
    return () => clearTimeout(t);
  }, [lastSwap]);

  const openSwap = (meal: PlannedMeal, cheaperOnly: boolean) => {
    setMenuMealId(null);
    setSwapQuery('');
    setSwapChips([]);
    setReplaceModalMeal({ meal, cheaperOnly });
  };

  const undoSwap = async () => {
    if (!lastSwap) return;
    setUndoing(true);
    try {
      await replacePlannedMeal(lastSwap.mealId, lastSwap.from);
      setLastSwap(null);
    } catch {
      setLastSwap(null);
      setCookNotice("We couldn't undo that swap. Use Swap on the meal to change it back.");
      setTimeout(() => setCookNotice(null), 5000);
    } finally {
      setUndoing(false);
    }
  };

  const days = useMemo(() => {
    if (!activePlan) return [];
    return activePlan.selectedDays.length > 0
      ? activePlan.selectedDays
      : Array.from({ length: activePlan.durationDays }, (_, i) => `Day ${i + 1}`);
  }, [activePlan]);

  // Reset to Day 1 when switching plans, and clamp if the plan shrinks in duration.
  useEffect(() => {
    setActiveDayIdx(0);
  }, [activePlan?.id]);

  useEffect(() => {
    setActiveDayIdx((prev) => clampDayIndex(prev, days.length));
  }, [days.length]);

  const safeActiveDayIdx = clampDayIndex(activeDayIdx, days.length);

  // Dishes already on the same day as the meal being swapped, so a swap can't
  // put the same dish twice in one day.
  const sameDayNames = useMemo(() => {
    if (!replaceModalMeal) return new Set<string>();
    const target = replaceModalMeal.meal;
    return new Set(
      meals.filter((m) => m.id !== target.id && m.dayLabel === target.dayLabel).map((m) => m.name)
    );
  }, [replaceModalMeal, meals]);

  const closeSwapModal = () => {
    if (swappingId) return;
    setSwapError(null);
    setReplaceModalMeal(null);
  };

  const alternatives = useMemo(() => {
    if (!replaceModalMeal || !activePlan) return [];
    return getAlternativeMealsForSlot(
      replaceModalMeal.meal,
      foodRules.dietType,
      foodRules.allergies,
      foodRules.dislikes,
      activePlan.pantryItems,
      activePlan.marketId,
      replaceModalMeal.cheaperOnly,
      marketPrices,
      healthConditions
    ).filter(({ template }) => !sameDayNames.has(template.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- SAMPLE_MEAL_TEMPLATES changes with catalogVersion
  }, [replaceModalMeal, activePlan, marketPrices, catalogVersion, healthConditions, foodRules, sameDayNames]);

  const shownAlternatives = useMemo(
    () => filterSwapOptions(alternatives, swapQuery, swapChips),
    [alternatives, swapQuery, swapChips]
  );

  const manualCandidates = useMemo(() => {
    const compatible = activePlan
      ? SAMPLE_MEAL_TEMPLATES.filter((t) =>
          isRecipeEligibleForPlanning(t) &&
          isMealCompatible(t, foodRules.dietType, foodRules.allergies, foodRules.dislikes, healthConditions)
        )
      : SAMPLE_MEAL_TEMPLATES.filter(isRecipeEligibleForPlanning);
    if (!addSlot) return compatible;
    const exactPeriod = compatible.filter((t) => fitsSlot(t, addSlot.period));
    if (exactPeriod.length > 0) return exactPeriod;
    return compatible.filter((t) => addSlot.period === 'Lunch' || !isSwallowMeal(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- SAMPLE_MEAL_TEMPLATES changes with the catalogue version
  }, [activePlan, catalogVersion, addSlot, foodRules]);

  if (!activePlan) {
    return (
      <div className="ck-panel rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto mt-6">
        <p className="text-xs font-semibold text-[var(--ck-primary)]">Meals</p>
        <h1 className="font-editorial text-3xl font-bold">No meals yet</h1>
        <p className="text-sm text-[var(--ck-text-muted)] max-w-md mx-auto leading-relaxed">
          Your meals show here once a plan is saved. The planner shows each day's meals as you set your budget, and
          they move here when you press Save plan.
        </p>
        <Link
          to="/planner"
          className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
        >
          <span>Open the planner</span>
        </Link>
      </div>
    );
  }

  const periods: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
  const note = basketNote(meals, groceryItems);

  const renderMealCard = (meal: PlannedMeal | undefined, dayIndex: number, dayLabel: string, period: MealPeriod) => {
    if (!meal) {
      return (
        <div
          key={`${dayIndex}_${period}`}
          className="rounded-3xl border border-dashed border-[var(--ck-border-strong)] bg-[var(--ck-surface-alt)]/45 p-5 flex flex-col items-center justify-center text-center gap-3 min-h-[240px]"
        >
          <p className="text-xs font-medium text-[var(--ck-text-muted)]">{period} · Open slot</p>
          <button
            type="button"
            onClick={() => setAddSlot({ dayIndex, dayLabel, period })}
            className="ck-btn-lift inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add dish</span>
          </button>
        </div>
      );
    }

    // A leftover shows its pot's dish.
    const potSource = isLeftover(meal) ? meals.find((m) => m.id === leftoverSourceId(meal)) : undefined;
    const imgPath = mealImagePath(potSource ?? meal);
    const keptFor = potCovers(meal)
      .map((c) => meals.find((m) => m.id === c.mealId))
      .filter((m): m is PlannedMeal => Boolean(m));

    return (
      <article
        key={meal.id}
        className="ck-panel rounded-3xl overflow-hidden flex flex-col justify-between group"
      >
        <div className="relative h-36 overflow-hidden border-b border-[var(--ck-border)] bg-[var(--ck-surface-alt)]">
          {imgPath ? (
            <>
              <img
                src={imgPath}
                alt={meal.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
            </>
          ) : (
            <div aria-hidden="true" className="w-full h-full flex items-center justify-center">
              <UtensilsCrossed className="w-8 h-8 text-[var(--ck-text-muted)] opacity-40" />
            </div>
          )}
          <div
            className={
              'absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between text-[11px] font-semibold ' +
              (imgPath ? 'text-white' : 'text-[var(--ck-text-muted)]')
            }
          >
            <span>{meal.period}</span>
            <span className="font-mono-num">
              {formatNaira(meal.estimatedCostMin)}–{formatNaira(meal.estimatedCostMax)}
            </span>
          </div>
        </div>

        <div className="p-4 space-y-3.5 flex-1 flex flex-col justify-between">
          <div className="space-y-1">
            <h3 className="font-editorial font-bold text-base leading-snug">{meal.name}</h3>
            {(() => {
              const prep = formatPrepTime(recipeForMeal(meal)?.prepMinutes);
              return prep ? (
                <p className="text-xs font-semibold inline-flex items-center gap-1 text-[var(--ck-text)]">
                  <Clock aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>About {prep} to cook</span>
                </p>
              ) : null;
            })()}
            {(() => {
              const est = estimateServingNutrition(recipeForMeal(potSource ?? meal));
              return est ? (
                <p className="text-xs inline-flex items-center gap-1 text-[var(--ck-text-muted)]">
                  <Flame aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>{formatNutrition(est)} a serving (estimate)</span>
                </p>
              ) : null;
            })()}
            {potSource && (
              <p className="text-xs font-semibold text-[var(--ck-text)]">
                From {potSource.dayLabel} {potSource.period.toLowerCase()}'s pot · nothing to buy
              </p>
            )}
            {keptFor.length > 0 && (
              <p className="text-xs font-semibold text-[var(--ck-text)]">
                Cook for {meal.servings}: {servingsNow(meal)} now, the rest for{' '}
                {keptFor.map((m) => `${m.dayLabel} ${m.period.toLowerCase()}`).join(' and ')}
              </p>
            )}
            <p className="text-xs text-[var(--ck-text-muted)]">
              {meal.servings} serving(s) · {meal.neededIngredients.length} to buy
              {meal.pantryIngredients.length > 0 ? ` · ${meal.pantryIngredients.length} in pantry` : ''}
            </p>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[var(--ck-border)]">
            <button
              type="button"
              disabled={cookingId === meal.id}
              onClick={() => void toggleCooked(meal)}
              aria-pressed={Boolean(meal.cookedAt)}
              className={`w-full px-3 py-2 rounded-xl text-sm font-semibold min-h-[44px] inline-flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                meal.cookedAt
                  ? 'bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] border border-[var(--ck-primary)]'
                  : 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]'
              }`}
            >
              {meal.cookedAt ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ChefHat className="w-3.5 h-3.5" />}
              <span>
                {potSource
                  ? meal.cookedAt
                    ? 'Eaten · tap to undo'
                    : 'Mark as eaten'
                  : meal.cookedAt
                    ? 'Cooked · tap to undo'
                    : 'Mark as cooked'}
              </span>
            </button>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--ck-text-muted)]">Servings</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void updateMealServings(meal.id, meal.servings - 1)}
                  aria-label={`One serving fewer of ${meal.name}`}
                  className="w-11 h-11 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-bg)] font-bold text-base"
                >
                  −
                </button>
                <span className="font-mono-num font-semibold w-5 text-center">{meal.servings}</span>
                <button
                  type="button"
                  onClick={() => void updateMealServings(meal.id, meal.servings + 1)}
                  aria-label={`One serving more of ${meal.name}`}
                  className="w-11 h-11 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-bg)] font-bold text-base"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={() => setDetailMeal(meal)}
                className="flex-1 px-2.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] text-sm font-semibold min-h-[44px] hover:bg-[var(--ck-surface-alt)]"
              >
                Recipe
              </button>
              <button
                type="button"
                onClick={() => openSwap(meal, false)}
                className="flex-1 px-2.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] text-sm font-semibold min-h-[44px] hover:bg-[var(--ck-surface-alt)]"
              >
                Swap
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuMealId((id) => (id === meal.id ? null : meal.id))}
                  aria-label={`More for ${meal.name}`}
                  aria-haspopup="menu"
                  aria-expanded={menuMealId === meal.id}
                  className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] hover:bg-[var(--ck-surface-alt)]"
                >
                  <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                </button>
                {menuMealId === meal.id && (
                  <div
                    role="menu"
                    aria-label={`More for ${meal.name}`}
                    className="absolute right-0 bottom-full mb-1.5 z-20 w-48 ck-panel rounded-xl shadow-lg p-1"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setMenuMealId(null);
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openSwap(meal, true)}
                      className="w-full text-left px-3 rounded-lg text-sm font-semibold min-h-[44px] inline-flex items-center gap-2 text-[var(--ck-primary)] hover:bg-[var(--ck-success-bg)]"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Find a cheaper dish</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuMealId(null);
                        void removePlannedMeal(meal.id);
                      }}
                      className="w-full text-left px-3 rounded-lg text-sm font-semibold min-h-[44px] inline-flex items-center gap-2 text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)]"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>Remove from plan</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold">Your meals</h1>
          <p className="text-sm font-medium text-[var(--ck-text-muted)] mt-1">Swaps update your grocery list for you.</p>
          <details className="mt-1 text-xs text-[var(--ck-text-muted)]">
            <summary className="cursor-pointer font-semibold text-[var(--ck-primary)]">How swaps and regenerating work</summary>
            <p className="mt-1 leading-relaxed max-w-prose">
              Every swap updates your grocery ledger automatically while keeping shared staples balanced. Changing home cuisines in Settings takes effect the next time you tap Regenerate Full Plan or make a new plan. Clearing the grocery list only rebuilds the list from these meals.
            </p>
          </details>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await regenerateEntirePlan();
            } finally {
              setBusy(false);
            }
          }}
          className="ck-btn-lift inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[42px] whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          <span>Regenerate Full Plan</span>
        </button>
      </div>

      {planNotice && (
        <p role="status" className="rounded-2xl border border-[var(--ck-border)] p-3 text-xs font-medium text-[var(--ck-text)]">
          {planNotice}
        </p>
      )}

      {note && <p className="text-xs text-[var(--ck-text-muted)]">{note}</p>}

      {cookNotice && (
        <p role="status" className="rounded-2xl border border-[var(--ck-primary)] p-3 text-xs font-medium text-[var(--ck-primary)]">
          {cookNotice}{' '}
          <Link to="/kitchen-stock" className="underline font-semibold">
            See kitchen stock
          </Link>
        </p>
      )}

      <DayBalanceStrip />

      {/* Mobile Day Selector Tabs. Only the layout on screen is rendered: rendering both
          (one hidden by CSS) drew every meal card of the month on each tap and froze phones. */}
      {!isDesktop && (
      <div className="lg:hidden space-y-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {days.map((d, idx) => (
            <button
              key={`${d}_${idx}`}
              type="button"
              onClick={() => setActiveDayIdx(idx)}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px] border ${
                safeActiveDayIdx === idx
                  ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                  : 'bg-[var(--ck-surface)] border-[var(--ck-border)] text-[var(--ck-text-muted)]'
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-xl font-bold">
            {days[safeActiveDayIdx] || `Day ${safeActiveDayIdx + 1}`}
          </h2>
          <button
            type="button"
            onClick={() => void regenerateDayMeals(safeActiveDayIdx)}
            className="inline-flex items-center text-sm font-semibold text-[var(--ck-primary)] hover:underline min-h-[44px] px-2"
          >
            Refresh day
          </button>
        </div>

        <div className="space-y-4">
          {periods.map((period) => {
            const meal = meals.find((m) => m.dayIndex === safeActiveDayIdx && m.period === period);
            return renderMealCard(
              meal,
              safeActiveDayIdx,
              days[safeActiveDayIdx] || `Day ${safeActiveDayIdx + 1}`,
              period
            );
          })}
        </div>
      </div>

      )}

      {/* Desktop Weekly Timetable Layout */}
      {isDesktop && (
      <div className="hidden lg:block space-y-8">
        {days.map((dayLabel, dayIndex) => (
          <section key={`${dayLabel}_${dayIndex}`} className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-[var(--ck-border)] pb-2.5">
              <div className="flex items-baseline gap-3">
                <span className="font-mono-num text-xs font-semibold text-[var(--ck-primary)]">
                  {formatDayOrdinal(dayIndex)}
                </span>
                <h2 className="font-editorial text-xl font-bold">{dayLabel}</h2>
              </div>
              <button
                type="button"
                onClick={() => void regenerateDayMeals(dayIndex)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ck-primary)] hover:underline"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh {dayLabel}</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-5">
              {periods.map((period) => {
                const meal = meals.find((m) => m.dayIndex === dayIndex && m.period === period);
                return renderMealCard(meal, dayIndex, dayLabel, period);
              })}
            </div>
          </section>
        ))}
      </div>
      )}

      {/* Meal Details Modal */}
      {detailMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="ck-panel w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[var(--ck-primary)]">
                  {detailMeal.dayLabel} · {detailMeal.period} · {detailMeal.servings} serving(s)
                  {(() => {
                    const prep = formatPrepTime(recipeForMeal(detailMeal)?.prepMinutes);
                    return prep ? ` · about ${prep}` : '';
                  })()}
                </p>
                <h3 className="font-editorial text-2xl font-bold mt-1">{detailMeal.name}</h3>
                {(() => {
                  const est = estimateServingNutrition(recipeForMeal(detailMeal));
                  return est ? (
                    <p className="text-xs text-[var(--ck-text-muted)] mt-1">
                      {formatNutrition(est)} a serving. This is an estimate from typical values for these foods;
                      the real figure depends on how much goes on the plate and how much oil goes in the pot.
                    </p>
                  ) : null;
                })()}
              </div>
              <button
                type="button"
                onClick={() => setDetailMeal(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--ck-border)] text-xs font-semibold"
              >
                Close
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="p-4 rounded-2xl bg-[var(--ck-bg)] border border-[var(--ck-border)] space-y-1.5">
                <p className="font-bold">Already in Pantry</p>
                {detailMeal.pantryIngredients.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-0.5 text-[var(--ck-text-muted)]">
                    {detailMeal.pantryIngredients.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[var(--ck-text-muted)]">None from this meal</p>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[var(--ck-bg)] border border-[var(--ck-border)] space-y-1.5">
                <p className="font-bold">Ingredients to Buy</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[var(--ck-text-muted)]">
                  {detailMeal.neededIngredients.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            </div>

            {detailMeal.cookingSteps.length > 0 && (
              <div className="space-y-2 pt-1">
                <h4 className="font-editorial font-bold text-base">Kitchen Method</h4>
                <ol className="list-decimal pl-5 space-y-1.5 text-sm text-[var(--ck-text-muted)] leading-relaxed">
                  {[potStep(detailMeal, meals), ...detailMeal.cookingSteps].filter((step): step is string => Boolean(step)).map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Replace / Cheaper Alternative Modal */}
      {replaceModalMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="ck-panel w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-xl font-bold">
                  {replaceModalMeal.cheaperOnly ? 'Cheaper Alternatives' : 'Swap Dish'}
                </h3>
                <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                  Replacing {replaceModalMeal.meal.name} · {replaceModalMeal.meal.dayLabel}{' '}
                  {replaceModalMeal.meal.period}
                </p>
              </div>
              <button
                type="button"
                onClick={closeSwapModal}
                disabled={Boolean(swappingId)}
                className="px-3.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[44px] disabled:opacity-50"
              >
                Close
              </button>
            </div>

            {swapError && (
              <p
                role="alert"
                className="text-xs font-semibold rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] px-3 py-2"
              >
                {swapError}
              </p>
            )}

            <div className="space-y-2.5">
              <label className="relative block">
                <span className="sr-only">Search dishes</span>
                <Search
                  className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={swapQuery}
                  onChange={(e) => setSwapQuery(e.target.value)}
                  placeholder="Search dishes"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] pl-10 pr-3 text-sm min-h-[44px]"
                />
              </label>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Narrow the dishes">
                {SWAP_CHIPS.map((chip) => {
                  const on = swapChips.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setSwapChips((cur) => (on ? cur.filter((c) => c !== chip.id) : [...cur, chip.id]))
                      }
                      className={`px-3.5 rounded-full border text-sm font-semibold min-h-[44px] ${
                        on
                          ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                          : 'bg-[var(--ck-surface)] border-[var(--ck-border)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              {shownAlternatives.length === 0 && (
                <p className="text-sm text-[var(--ck-text-muted)] p-3">
                  {alternatives.length === 0
                    ? 'No other dishes fit this meal with your food rules.'
                    : 'No dishes match. Clear the search or a chip to see more.'}
                </p>
              )}
              {shownAlternatives.map(({ template, estMin, estMax }) => (
                <button
                  key={template.id}
                  type="button"
                  disabled={Boolean(swappingId)}
                  aria-busy={swappingId === template.id}
                  onClick={async () => {
                    setSwapError(null);
                    setSwappingId(template.id);
                    const swapped = replaceModalMeal.meal;
                    const previous = recipeForMeal(swapped);
                    try {
                      await replacePlannedMeal(swapped.id, template);
                      setReplaceModalMeal(null);
                      setLastSwap(
                        previous
                          ? { mealId: swapped.id, from: previous, fromName: swapped.name, toName: template.name }
                          : null
                      );
                    } catch {
                      setSwapError(
                        "We couldn't save that swap, so your plan and grocery list are unchanged. Check your connection and try again."
                      );
                    } finally {
                      setSwappingId(null);
                    }
                  }}
                  className="w-full text-left p-4 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-bg)] hover:bg-[var(--ck-surface-alt)] flex items-center justify-between gap-3 transition-colors disabled:opacity-60"
                >
                  <div>
                    <p className="font-semibold text-sm">{template.name}</p>
                    <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                      {template.ingredients.length} ingredients · {template.budgetTier}
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-bold shrink-0">
                    {formatNaira(estMin)}–{formatNaira(estMax)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Manual Meal Add Modal */}
      {addSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="ck-panel w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-editorial text-xl font-bold">
                  Add Dish · {addSlot.dayLabel} {addSlot.period}
                </h3>
                <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                  Filtered by your diet, allergies, and dislikes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddSlot(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--ck-border)] text-xs font-semibold"
              >
                Close
              </button>
            </div>

            <p className="text-xs text-[var(--ck-text-muted)] mb-2">
              Can’t find what you cook?{' '}
              <Link to="/my-foods" className="font-semibold underline text-[var(--ck-primary)]">Add your own recipe</Link>
            </p>
            <div className="space-y-2">
              {manualCandidates.map((tpl: MealTemplate) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={async () => {
                    await addManualMeal(addSlot.dayIndex, addSlot.dayLabel, addSlot.period, tpl);
                    setAddSlot(null);
                  }}
                  className="w-full text-left p-4 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-bg)] hover:bg-[var(--ck-surface-alt)] transition-colors"
                >
                  <p className="font-semibold text-sm">{tpl.name}</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                    {tpl.ingredients.map((i) => i.itemName.split('(')[0].trim()).join(', ')}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {lastSwap && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 z-50 mx-auto max-w-md ck-panel rounded-2xl shadow-xl px-4 py-2 flex items-center justify-between gap-3"
        >
          <p className="text-sm">
            Swapped {lastSwap.fromName} for {lastSwap.toName}.
          </p>
          <button
            type="button"
            disabled={undoing}
            onClick={() => void undoSwap()}
            className="px-3.5 rounded-xl text-sm font-bold text-[var(--ck-primary)] min-h-[44px] shrink-0 disabled:opacity-60"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
};
