import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ListChecks,
  MessageCircle,
  PackageCheck,
  Plus,
  ShoppingBasket,
  Store,
} from 'lucide-react';
import { NIGERIAN_BUDGET_TIPS, NIGERIAN_PANTRY_STAPLES } from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { StockAlerts } from '../components/StockAlerts';
import { formatNaira, recalculateGroceryTotals } from '../lib/plannerEngine';
import { formatDayCount } from '../lib/planningDays.js';

function getMealThumbnail(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('jollof')) return '/src/assets/images/meal_jollof_plantain_1795900704846.jpg';
  if (lower.includes('egusi') || lower.includes('okro')) {
    return '/src/assets/images/meal_egusi_swallow_1795900705324.jpg';
  }
  if (lower.includes('beans') || lower.includes('ewa') || lower.includes('plantain')) {
    return '/src/assets/images/meal_beans_plantain_1795900705708.jpg';
  }
  return '/src/assets/images/atelier_nigerian_table_1795903312032.jpg';
}

export const HomePage: React.FC = () => {
  const { profile, isGuest, saveUserProfile } = useAuth();
  const { activePlan, plans, groceryItems, meals, loadingPlan } = usePlan();
  const [newPantryItem, setNewPantryItem] = useState('');
  const [pantryNotice, setPantryNotice] = useState<string | null>(null);

  const firstName = profile?.fullName?.split(' ')[0] || 'there';
  const pantryItems = profile?.pantryItems || [];

  const totals = useMemo(() => {
    if (!activePlan) return null;
    return recalculateGroceryTotals(groceryItems, activePlan.totalBudget);
  }, [activePlan, groceryItems]);

  const tip = useMemo(() => {
    const day = new Date().getDate();
    return NIGERIAN_BUDGET_TIPS[day % NIGERIAN_BUDGET_TIPS.length];
  }, []);

  const upcomingMeals = meals.slice(0, 3);

  const allocationPct = useMemo(() => {
    if (!activePlan || !totals || activePlan.totalBudget <= 0) return 0;
    return Math.min(100, Math.round((totals.estimatedMaxTotal / activePlan.totalBudget) * 100));
  }, [activePlan, totals]);

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference - (allocationPct / 100) * ringCircumference;

  const togglePantryItem = async (item: string) => {
    const next = pantryItems.includes(item)
      ? pantryItems.filter((p) => p !== item)
      : [...pantryItems, item];
    await saveUserProfile({ pantryItems: next });
    setPantryNotice(
      isGuest
        ? 'Updated in session preview. Sign up with email to save pantry permanently.'
        : 'Saved to your account pantry.'
    );
    setTimeout(() => setPantryNotice(null), 3500);
  };

  const handleAddPantry = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPantryItem.trim();
    if (!trimmed) return;
    if (!pantryItems.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      await saveUserProfile({ pantryItems: [...pantryItems, trimmed] });
      setPantryNotice(
        isGuest
          ? 'Added to session preview. Sign up with email to save permanently.'
          : `${trimmed} saved to your kitchen pantry.`
      );
      setTimeout(() => setPantryNotice(null), 3500);
    }
    setNewPantryItem('');
  };

  return (
    <div className="space-y-8">
      {/* Editorial Greeting Bar */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-2">
        <div>
          <p className="text-xs font-semibold text-[var(--ck-primary)]">
            {profile?.locationState || 'Nigeria'} · {profile?.locationArea || 'Select location'} ·{' '}
            {profile?.preferredMarketName || 'Choose your market'}
          </p>
          <h1 className="font-editorial text-3xl lg:text-4xl font-semibold mt-1">
            Welcome back, <em className="italic font-medium text-[var(--ck-primary)]">{firstName}</em>
          </h1>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/planner"
            className="ck-btn-lift inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>{activePlan ? 'Start new plan' : 'Create your first plan'}</span>
          </Link>
          {activePlan && (
            <Link
              to="/market-mode"
              className="ck-btn-lift inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--ck-accent)] text-[var(--ck-accent-fg)] text-sm font-semibold min-h-[44px]"
            >
              <ShoppingBasket className="w-4 h-4" />
              <span>Market Mode</span>
            </Link>
          )}
        </div>
      </header>

      <StockAlerts />

      {/* Main Budget Sanctuary Hero */}
      {loadingPlan ? (
        <div className="rounded-[24px] ck-panel p-8 animate-pulse space-y-4">
          <div className="h-5 w-44 bg-[var(--ck-surface-alt)] rounded" />
          <div className="h-10 w-72 bg-[var(--ck-surface-alt)] rounded" />
        </div>
      ) : activePlan && totals ? (
        <div className="grid lg:grid-cols-12 gap-6 items-stretch">
          {/* Primary Naira Horizon Panel */}
          <section className="lg:col-span-7 rounded-[24px] ck-panel overflow-hidden flex flex-col justify-between">
            <div className="ck-woven-rule" />
            <div className="p-6 lg:p-8 flex flex-col justify-between flex-1 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[var(--ck-text-muted)]">
                    Active Plan · {formatDayCount(activePlan.durationDays)} · {activePlan.householdAdults} adult(s)
                    {activePlan.householdChildren > 0 ? `, ${activePlan.householdChildren} child(ren)` : ''}
                  </p>
                  <h2 className="font-editorial text-2xl lg:text-[28px] font-semibold mt-1 leading-tight">
                    {activePlan.title}
                  </h2>
                </div>
                <Link
                  to="/grocery-list"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ck-primary)] hover:underline whitespace-nowrap shrink-0 mt-1"
                >
                  <span>Open ledger</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid sm:grid-cols-12 gap-6 items-center py-2">
                <div className="sm:col-span-4 flex items-center justify-center">
                  <div className="relative w-32 h-32 flex items-center justify-center">
                    <svg className="w-32 h-32 -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
                      <circle
                        cx="56"
                        cy="56"
                        r={ringRadius}
                        fill="none"
                        stroke="var(--ck-surface-alt)"
                        strokeWidth="10"
                      />
                      <circle
                        cx="56"
                        cy="56"
                        r={ringRadius}
                        fill="none"
                        stroke={totals.remainingAtMaxEstimate < 0 ? 'var(--ck-danger)' : 'var(--ck-primary)'}
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringDashOffset}
                        className="transition-all duration-500"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="font-mono-num text-xl font-bold">{allocationPct}%</span>
                      <span className="text-[10px] text-[var(--ck-text-muted)]">of budget</span>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-8 grid grid-cols-2 gap-x-6 gap-y-4">
                  <div>
                    <p className="text-xs text-[var(--ck-text-muted)]">Total Budget</p>
                    <p className="font-mono-num text-2xl font-bold mt-0.5">{formatNaira(activePlan.totalBudget)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--ck-text-muted)]">Left at Max Est.</p>
                    <p
                      className="font-mono-num text-2xl font-bold mt-0.5"
                      style={{
                        color: totals.remainingAtMaxEstimate < 0 ? 'var(--ck-danger)' : 'var(--ck-primary)',
                      }}
                    >
                      {formatNaira(totals.remainingAtMaxEstimate)}
                    </p>
                  </div>
                  <div className="col-span-2 pt-3 border-t border-[var(--ck-border)] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-[var(--ck-text-muted)]">Estimated Market Range</p>
                      <p className="font-mono-num text-base font-bold mt-0.5">
                        {formatNaira(totals.estimatedMinTotal)} – {formatNaira(totals.estimatedMaxTotal)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[var(--ck-text-muted)]">Market Progress</p>
                      <p className="font-mono-num text-sm font-semibold mt-0.5">
                        {totals.purchasedCount} / {groceryItems.length} bought
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--ck-border)] flex flex-wrap gap-3">
                <Link
                  to="/grocery-list"
                  className="ck-btn-lift inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[42px]"
                >
                  <ListChecks className="w-4 h-4 text-[var(--ck-primary)]" />
                  <span>Manage Grocery List</span>
                </Link>
                <Link
                  to="/meals"
                  className="ck-btn-lift inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[42px]"
                >
                  <CalendarDays className="w-4 h-4 text-[var(--ck-accent)]" />
                  <span>Open Meal Timetable</span>
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--ck-text-muted)] hover:text-[var(--ck-text)]"
                >
                  <span>{plans.length} saved plan(s)</span>
                </Link>
              </div>
            </div>
          </section>

          {/* Chowie Obsidian-Gloss Atelier Card */}
          <section className="lg:col-span-5 rounded-[24px] ck-obsidian-gloss p-6 lg:p-7 flex flex-col justify-between space-y-5">
            <div className="flex items-start gap-4">
              <img
                src="/src/assets/images/chowie_avatar_1795900706909.jpg"
                alt="Chowie culinary companion emblem"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover border border-white/20 shrink-0"
              />
              <div>
                <p className="text-xs font-medium text-amber-300">Personal Culinary Concierge</p>
                <h2 className="font-editorial text-2xl font-semibold text-white">Ask Chowie</h2>
                <p className="text-xs text-white/75 mt-1 leading-relaxed">
                  Knows your {formatNaira(activePlan.totalBudget)} limit and {activePlan.marketName} prices.
                </p>
              </div>
            </div>

            <div className="divide-y divide-white/15 border-y border-white/15 text-xs">
              <Link
                to="/chowie?q=How%20can%20I%20make%20this%20plan%20cheaper%3F"
                className="flex items-center justify-between py-3.5 text-white/90 hover:text-amber-300 font-medium transition-colors"
              >
                <span>“How can I make this plan cheaper?”</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
              </Link>
              <Link
                to="/chowie?q=Give%20me%20bargaining%20tips%20for%20my%20grocery%20list."
                className="flex items-center justify-between py-3.5 text-white/90 hover:text-amber-300 font-medium transition-colors"
              >
                <span>“Bargaining guide for {activePlan.marketName}”</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
              </Link>
            </div>

            <Link
              to="/chowie"
              className="ck-btn-lift w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Open Chowie Studio</span>
            </Link>
          </section>
        </div>
      ) : (
        <section className="rounded-[24px] ck-panel overflow-hidden grid lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-7 lg:p-10 flex flex-col justify-center space-y-5">
            <p className="text-xs font-semibold text-[var(--ck-primary)]">Your First Budget Plan</p>
            <h2 className="font-editorial text-2xl lg:text-3xl font-semibold leading-snug">
              Ready to map your household meals and Naira market list?
            </h2>
            <p className="text-sm text-[var(--ck-text-muted)] max-w-xl leading-relaxed">
              Enter what you have to spend, tick what is already in your pantry below, and pick your preferred market or supermarket anywhere in Nigeria.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/planner"
                className="ck-btn-lift inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
              >
                <span>Create meal &amp; grocery plan</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/onboarding"
                className="ck-btn-lift inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-sm font-semibold min-h-[46px]"
              >
                <span>Guided setup &amp; Color Studio</span>
              </Link>
            </div>
          </div>
          <div className="lg:col-span-5 min-h-[240px]">
            <img
              src="/src/assets/images/atelier_nigerian_table_1795903312032.jpg"
              alt="Fresh Nigerian ingredients arranged on travertine and linen"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </section>
      )}

      {/* Living Kitchen Pantry Card */}
      <section className="rounded-[24px] ck-panel p-6 lg:p-7 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] flex items-center justify-center shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-editorial text-xl font-semibold">Living Kitchen Pantry</h2>
              <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                {isGuest
                  ? 'Preview only — sign up with your email to keep your pantry saved across visits.'
                  : 'Tick or add items already in your cupboard so future plans never double-charge you.'}
              </p>
            </div>
          </div>
          {isGuest && (
            <Link
              to="/register"
              className="ck-btn-lift px-4 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold whitespace-nowrap"
            >
              Sign up to save pantry
            </Link>
          )}
        </div>

        {pantryNotice && (
          <p className="text-xs font-semibold text-[var(--ck-primary)]">{pantryNotice}</p>
        )}

        <div className="flex flex-wrap gap-2">
          {Array.from(new Set([...NIGERIAN_PANTRY_STAPLES, ...pantryItems])).map((item) => {
            const active = pantryItems.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => void togglePantryItem(item)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium min-h-[38px] transition-colors ${
                  active
                    ? 'bg-[var(--ck-success-bg)] border-[var(--ck-primary)] text-[var(--ck-success-text)] font-semibold'
                    : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5" />}
                <span>{item.split('(')[0].trim()}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddPantry} className="flex gap-2 pt-1 max-w-lg">
          <input
            type="text"
            value={newPantryItem}
            onChange={(e) => setNewPantryItem(e.target.value)}
            placeholder="Add item already in your kitchen (e.g. Ogbono, Curry, Peak Milk)…"
            className="flex-1 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2 text-xs min-h-[40px]"
          />
          <button
            type="submit"
            className="ck-btn-lift px-4 py-2 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[40px]"
          >
            Add Staple
          </button>
        </form>
      </section>

      {/* Upcoming Meals Editorial Trio */}
      {upcomingMeals.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--ck-text-muted)]">From Your Timetable</p>
              <h2 className="font-editorial text-2xl font-semibold">Upcoming Dishes</h2>
            </div>
            <Link to="/meals" className="text-xs font-semibold text-[var(--ck-primary)] hover:underline">
              Full weekly timetable
            </Link>
          </div>
          <div className="grid sm:grid-cols-3 gap-5">
            {upcomingMeals.map((meal) => (
              <Link
                key={meal.id}
                to="/meals"
                className="ck-btn-lift group rounded-[20px] overflow-hidden ck-panel flex flex-col"
              >
                <div className="h-36 overflow-hidden">
                  <img
                    src={getMealThumbnail(meal.name)}
                    alt={meal.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-xs text-[var(--ck-text-muted)]">
                    {meal.dayLabel} · {meal.period} · {meal.servings} serving(s)
                  </p>
                  <h3 className="font-editorial font-semibold text-base leading-snug">{meal.name}</h3>
                  <p className="text-xs font-mono-num text-[var(--ck-primary)] font-semibold pt-0.5">
                    Est. {formatNaira(meal.estimatedCostMin)}–{formatNaira(meal.estimatedCostMax)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="ck-woven-rule rounded-full" aria-hidden="true" />

      {/* Practical Tip & Local Market Discovery */}
      <div className="grid md:grid-cols-12 gap-5 items-stretch">
        <div className="md:col-span-6 rounded-[20px] ck-panel p-6 space-y-2 flex flex-col justify-center">
          <p className="text-xs font-semibold text-[var(--ck-primary)]">Smart Market Habit</p>
          <p className="font-editorial text-lg text-[var(--ck-text)] leading-relaxed">{tip}</p>
        </div>

        <div className="md:col-span-6 rounded-[20px] ck-panel overflow-hidden grid sm:grid-cols-5 items-stretch">
          <div className="sm:col-span-2 h-36 sm:h-auto overflow-hidden">
            <img
              src="/src/assets/images/market_abundance_lagos_1795903313068.jpg"
              alt="Fresh produce stall at a Nigerian market"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="sm:col-span-3 p-5 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--ck-accent)]">Price Guide &amp; Bargaining</p>
              <p className="text-xs text-[var(--ck-text-muted)] leading-relaxed">
                Compare open markets and supermarkets across all 36 states + FCT Abuja before stepping out.
              </p>
            </div>
            <Link
              to="/markets"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ck-primary)] hover:underline"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Browse nationwide markets</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
