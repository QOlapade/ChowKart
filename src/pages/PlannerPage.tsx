import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, Plus, Sparkles } from 'lucide-react';
import {
  COMMON_ALLERGIES,
  COMMON_DISLIKES,
  NIGERIAN_LOCATIONS,
  NIGERIAN_PANTRY_STAPLES,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { formatNaira, generatePlan } from '../lib/plannerEngine';
import type { BudgetRescueOption, CookingStyle, DietType } from '../types/chowkart';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const PlannerPage: React.FC = () => {
  const { user, profile, isGuest } = useAuth();
  const { markets, marketPrices, createAndActivatePlan } = usePlan();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [adults, setAdults] = useState(profile?.householdAdults || 1);
  const [children, setChildren] = useState(profile?.householdChildren || 0);
  const [budget, setBudget] = useState(profile?.defaultBudgetNgn || 18000);
  const [selectedDays, setSelectedDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [selectedState, setSelectedState] = useState(profile?.locationState || 'Lagos');
  const [locationArea, setLocationArea] = useState(profile?.locationArea || 'Ikeja / Ojodu / Berger');
  const [marketId, setMarketId] = useState(profile?.preferredMarketId || markets[0]?.id || 'mkt_mile12_lagos');
  const [customMarketName, setCustomMarketName] = useState('');

  const [dietType, setDietType] = useState<DietType>(profile?.dietType || 'none');
  const [allergies, setAllergies] = useState<string[]>(profile?.allergies || []);
  const [dislikes, setDislikes] = useState<string[]>(profile?.dislikes || []);
  const [pantryItems, setPantryItems] = useState<string[]>(profile?.pantryItems || []);
  const [customPantryInput, setCustomPantryInput] = useState('');
  const [focusMode, setFocusMode] = useState<'balanced' | 'stretch_budget' | 'high_protein'>('balanced');
  const [cookingStyle, setCookingStyle] = useState<CookingStyle>('all');
  const [includeLogisticsBuffer, setIncludeLogisticsBuffer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const stateLocations = useMemo(
    () => NIGERIAN_LOCATIONS.filter((l) => l.state === selectedState),
    [selectedState]
  );

  const stateMarkets = useMemo(() => {
    const inState = markets.filter((m) => m.state === selectedState);
    return inState.length > 0 ? inState : markets;
  }, [markets, selectedState]);

  const activeMarket = markets.find((m) => m.id === marketId) || stateMarkets[0];
  const resolvedMarketId = marketId === 'custom_market' ? (stateMarkets[0]?.id || markets[0]?.id || 'mkt_mile12_lagos') : activeMarket?.id || 'mkt_mile12_lagos';
  const resolvedMarketName =
    marketId === 'custom_market' && customMarketName.trim()
      ? customMarketName.trim()
      : activeMarket?.name || 'Local Market';

  const preview = useMemo(() => {
    return generatePlan(
      {
        userId: user?.uid || 'guest',
        title: title.trim() || undefined,
        totalBudget: Math.max(500, Number(budget) || 500),
        durationDays: Math.max(1, selectedDays.length),
        selectedDays: selectedDays.length > 0 ? selectedDays : ['Mon'],
        householdAdults: adults,
        householdChildren: children,
        locationArea: `${locationArea}, ${selectedState}`,
        marketId: resolvedMarketId,
        marketName: resolvedMarketName,
        dietType,
        allergies,
        dislikes,
        pantryItems,
        focusMode,
        cookingStyle,
        includeLogisticsBuffer,
      },
      marketPrices
    );
  }, [
    user?.uid,
    title,
    budget,
    selectedDays,
    adults,
    children,
    locationArea,
    selectedState,
    resolvedMarketId,
    resolvedMarketName,
    dietType,
    allergies,
    dislikes,
    pantryItems,
    focusMode,
    cookingStyle,
    includeLogisticsBuffer,
    marketPrices,
  ]);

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

  const handleAddCustomPantry = () => {
    const trimmed = customPantryInput.trim();
    if (!trimmed) return;
    if (!pantryItems.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setPantryItems((prev) => [...prev, trimmed]);
    }
    setCustomPantryInput('');
  };

  const applyRescueOption = (opt: BudgetRescueOption) => {
    if (opt.actionType === 'reduce_days') {
      const nextDays = Number(opt.payload.newDurationDays) || 3;
      setSelectedDays((prev) => prev.slice(0, Math.max(1, nextDays)));
    } else if (opt.actionType === 'switch_market') {
      const nextId = String(opt.payload.marketId || stateMarkets[0]?.id || 'mkt_mile12_lagos');
      setMarketId(nextId);
    } else if (opt.actionType === 'swap_proteins') {
      setFocusMode('stretch_budget');
      setDislikes((prev) => (prev.includes('chicken') ? prev : [...prev, 'chicken']));
    }
  };

  const handleGenerateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview.noCompatibleMeals) return;
    setSaveError(null);
    setSaving(true);
    try {
      await createAndActivatePlan({
        title: title.trim() || undefined,
        totalBudget: Math.max(500, Number(budget) || 500),
        durationDays: Math.max(1, selectedDays.length),
        selectedDays,
        householdAdults: adults,
        householdChildren: children,
        locationArea: `${locationArea}, ${selectedState}`,
        marketId: resolvedMarketId,
        marketName: resolvedMarketName,
        dietType,
        allergies,
        dislikes,
        pantryItems,
        focusMode,
        cookingStyle,
        includeLogisticsBuffer,
      });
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

      <form onSubmit={handleGenerateAndSave} className="grid lg:grid-cols-12 gap-7 items-start">
        <div className="lg:col-span-7 rounded-[24px] ck-panel p-6 lg:p-8 divide-y divide-[var(--ck-border)] space-y-7">
          {/* Section 1: Budget & Household */}
          <section className="space-y-4">
            <h2 className="font-editorial text-xl font-semibold">01. Budget, Household &amp; Days</h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="plan-budget" className="block text-xs font-semibold mb-1.5">
                  Available Budget (₦)
                </label>
                <input
                  id="plan-budget"
                  type="number"
                  min={1000}
                  step={500}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-base font-mono-num font-bold min-h-[46px]"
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
                <input
                  id="plan-adults"
                  type="number"
                  min={1}
                  max={15}
                  value={adults}
                  onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-sm font-mono-num min-h-[46px]"
                />
              </div>
              <div>
                <label htmlFor="plan-children" className="block text-xs font-semibold mb-1.5">
                  Children
                </label>
                <input
                  id="plan-children"
                  type="number"
                  min={0}
                  max={15}
                  value={children}
                  onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-4 py-3 text-sm font-mono-num min-h-[46px]"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold mb-2">Cooking Days ({selectedDays.length} days)</p>
              <div className="grid grid-cols-7 gap-1.5">
                {DAYS_OF_WEEK.map((d) => {
                  const active = selectedDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleVal(setSelectedDays, d, 1)}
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
          </section>

          {/* Section 2: Nationwide State, Market & Cooking Rhythm */}
          <section className="pt-7 space-y-4">
            <h2 className="font-editorial text-xl font-semibold">02. State, Market &amp; Kitchen Rhythm</h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="plan-state" className="block text-xs font-semibold mb-1.5">
                  State / FCT
                </label>
                <select
                  id="plan-state"
                  value={selectedState}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    setSelectedState(nextState);
                    const stateLoc = NIGERIAN_LOCATIONS.find((l) => l.state === nextState);
                    const stateMeta = NIGERIAN_STATES.find((s) => s.state === nextState);
                    setLocationArea(stateLoc?.area || stateMeta?.capitalOrHub || nextState);
                    const firstMkt = markets.find((m) => m.state === nextState);
                    setMarketId(firstMkt ? firstMkt.id : 'custom_market');
                  }}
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
                    {m.name} ({m.type} · {m.state})
                  </option>
                ))}
                <option value="custom_market">Other — Use my local market / supermarket</option>
              </select>
            </div>

            {marketId === 'custom_market' && (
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

            <div className="grid sm:grid-cols-2 gap-4">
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
              </div>

              <div>
                <p className="text-xs font-semibold mb-2">Cooking Rhythm</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Any Pace' },
                      { id: 'quick', label: 'Quick ≤25m' },
                      { id: 'batch', label: 'Pot-Stretch' },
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

            <div className="space-y-2.5">
              <p className="text-xs font-semibold">Already in your kitchen (excluded from buy list)</p>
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
                  className="flex-1 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2 text-xs min-h-[38px]"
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

            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--ck-border)]">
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
              <div>
                <p className="text-xs font-semibold mb-1.5">Allergies (strictly excluded)</p>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_ALLERGIES.map((a) => {
                    const active = allergies.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleVal(setAllergies, a.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium min-h-[34px] ${
                          active
                            ? 'bg-[var(--ck-danger)] text-white border-[var(--ck-danger)]'
                            : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                        }`}
                      >
                        {a.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold mb-1.5">Dislikes</p>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_DISLIKES.map((d) => {
                  const active = dislikes.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => toggleVal(setDislikes, d.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium min-h-[34px] ${
                        active
                          ? 'bg-[var(--ck-accent)] text-white border-[var(--ck-accent)]'
                          : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Live Market Receipt Preview & Budget Rescue Column */}
        <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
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
                      color: preview.isOverBudget ? 'var(--ck-danger)' : 'var(--ck-primary)',
                    }}
                  >
                    {formatNaira(budget - preview.plan.estimatedMaxTotal)}
                  </p>
                </div>
              </div>

              <div className="text-xs text-[var(--ck-text-muted)] flex justify-between font-mono-num">
                <span>{preview.groceryItems.length} basket line items</span>
                <span>{preview.meals.length} planned meals</span>
              </div>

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

              {!preview.noCompatibleMeals && preview.isOverBudget && (
                <div
                  className="rounded-xl border border-[var(--ck-danger)] p-4 space-y-3"
                  style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="text-xs space-y-1">
                      <p className="font-bold">
                        Exceeds budget by up to {formatNaira(preview.overBudgetByMax)}
                      </p>
                      <p>
                        Apply one of these instant adjustments so your Naira stretches comfortably:
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {preview.rescueOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => applyRescueOption(opt)}
                        className="w-full text-left p-3 rounded-xl bg-[var(--ck-surface)] text-[var(--ck-text)] border border-[var(--ck-border)] hover:bg-[var(--ck-surface-alt)] transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{opt.title}</span>
                          <span className="font-mono-num text-xs font-semibold text-[var(--ck-primary)] shrink-0">
                            Save ~{formatNaira(opt.estimatedSavingsMin)}–{formatNaira(opt.estimatedSavingsMax)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--ck-text-muted)]">{opt.description}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!preview.noCompatibleMeals && !preview.isOverBudget && (
                <div
                  className="rounded-xl border border-[var(--ck-primary)] p-3.5 text-xs flex items-center gap-2.5"
                  style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>
                    Safe within your {formatNaira(budget)} budget even at the upper estimate.
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={saving || preview.noCompatibleMeals}
                className="ck-btn-lift w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[48px] disabled:opacity-60"
              >
                <span>{saving ? 'Saving Plan…' : 'Save & Open Grocery List'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {saveError && (
                <p role="alert" className="text-xs font-semibold text-[var(--ck-danger)]">
                  {saveError}
                </p>
              )}
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
};
