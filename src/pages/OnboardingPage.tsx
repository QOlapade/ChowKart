import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Palette, Plus, Sparkles, Users } from 'lucide-react';
import { ChowKartLogo } from '../components/ChowKartLogo';
import {
  CHOWKART_THEMES,
  COMMON_ALLERGIES,
  COMMON_DISLIKES,
  LUXURY_JEWEL_PRESETS,
  NIGERIAN_LOCATIONS,
  NIGERIAN_PANTRY_STAPLES,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { useTheme, normalizeHexColor } from '../context/ThemeContext';
import { formatNaira } from '../lib/plannerEngine';
import type { DietType } from '../types/chowkart';

export const OnboardingPage: React.FC = () => {
  const { profile, saveUserProfile } = useAuth();
  const { markets } = usePlan();
  const { theme, customColor, setTheme, setCustomTheme } = useTheme();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [selectedState, setSelectedState] = useState(profile?.locationState || 'Lagos');
  const [areaInput, setAreaInput] = useState(profile?.locationArea || '');
  const [marketId, setMarketId] = useState(profile?.preferredMarketId || markets[0]?.id || 'mkt_mile12_lagos');
  const [customMarketName, setCustomMarketName] = useState('');

  const [adults, setAdults] = useState(profile?.householdAdults || 1);
  const [children, setChildren] = useState(profile?.householdChildren || 0);
  const [budgetNgn, setBudgetNgn] = useState(profile?.defaultBudgetNgn || 18000);
  const [durationDays, setDurationDays] = useState(profile?.defaultDurationDays || 7);

  const [dietType, setDietType] = useState<DietType>(profile?.dietType || 'none');
  const [allergies, setAllergies] = useState<string[]>(profile?.allergies || []);
  const [dislikes, setDislikes] = useState<string[]>(profile?.dislikes || []);
  const [pantryItems, setPantryItems] = useState<string[]>(
    profile?.pantryItems || ['Seasoning Cubes & Salt Pack']
  );
  const [customPantryInput, setCustomPantryInput] = useState('');
  const [hexDraft, setHexDraft] = useState(customColor);
  const [saving, setSaving] = useState(false);

  const stateAreas = useMemo(
    () => NIGERIAN_LOCATIONS.filter((l) => l.state === selectedState),
    [selectedState]
  );

  const stateMarkets = useMemo(() => {
    const inState = markets.filter((m) => m.state === selectedState);
    return inState.length > 0 ? inState : markets;
  }, [markets, selectedState]);

  const toggleItem = (list: string[], setter: (v: string[]) => void, val: string) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleAddCustomPantry = () => {
    const trimmed = customPantryInput.trim();
    if (!trimmed) return;
    if (!pantryItems.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setPantryItems((prev) => [...prev, trimmed]);
    }
    setCustomPantryInput('');
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const stateMeta = NIGERIAN_STATES.find((s) => s.state === selectedState);
      const chosenMarket = markets.find((m) => m.id === marketId);
      const finalMarketId = marketId === 'custom_market' ? 'mkt_mile12_lagos' : chosenMarket?.id || markets[0]?.id || 'mkt_mile12_lagos';
      const finalMarketName =
        marketId === 'custom_market' && customMarketName.trim()
          ? customMarketName.trim()
          : chosenMarket?.name || markets[0]?.name || 'Local Market';
      const finalArea =
        areaInput.trim() || stateAreas[0]?.area || stateMeta?.capitalOrHub || selectedState;

      await saveUserProfile({
        fullName: fullName.trim() || 'ChowKart Shopper',
        themePreference: theme,
        customThemeColor: theme === 'custom' ? customColor : null,
        locationState: selectedState,
        locationCity: stateMeta?.capitalOrHub || selectedState,
        locationArea: finalArea,
        preferredMarketId: finalMarketId,
        preferredMarketName: finalMarketName,
        householdAdults: adults,
        householdChildren: children,
        defaultBudgetNgn: budgetNgn,
        defaultDurationDays: durationDays,
        dietType,
        allergies,
        dislikes,
        pantryItems,
        onboardingCompleted: true,
      });
      navigate('/planner');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-8 sm:py-12 flex flex-col items-center justify-center">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ChowKartLogo variant="header" />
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

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">State / FCT</label>
                      <select
                        value={selectedState}
                        onChange={(e) => {
                          const nextState = e.target.value;
                          setSelectedState(nextState);
                          const firstArea = NIGERIAN_LOCATIONS.find((l) => l.state === nextState);
                          setAreaInput(firstArea?.area || '');
                          const firstMkt = markets.find((m) => m.state === nextState);
                          setMarketId(firstMkt ? firstMkt.id : 'custom_market');
                        }}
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
                          {m.name} ({m.type} · {m.state})
                        </option>
                      ))}
                      <option value="custom_market">Other — Enter my local market or supermarket</option>
                    </select>
                  </div>

                  {marketId === 'custom_market' && (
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

                <div className="flex justify-end pt-2">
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

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Default Food Budget (₦)</label>
                    <input
                      type="number"
                      min={1000}
                      step={500}
                      value={budgetNgn}
                      onChange={(e) => setBudgetNgn(Math.max(1000, Number(e.target.value)))}
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-base font-mono-num font-bold min-h-[46px]"
                    />
                    <p className="text-[11px] text-[var(--ck-text-muted)] mt-1 font-mono-num">
                      {formatNaira(budgetNgn)} across {durationDays} days
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Default Rhythm</label>
                    <select
                      value={durationDays}
                      onChange={(e) => setDurationDays(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[46px]"
                    >
                      <option value={3}>3-Day Mini Run</option>
                      <option value={5}>5-Day Work/School Week</option>
                      <option value={7}>7-Day Full Week</option>
                      <option value={14}>14-Day Bi-Weekly Stockup</option>
                    </select>
                  </div>
                </div>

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
                    onClick={() => setStep(3)}
                    className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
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
                  <div className="flex flex-wrap gap-2">
                    {COMMON_ALLERGIES.map((a) => {
                      const active = allergies.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleItem(allergies, setAllergies, a.id)}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold min-h-[40px] transition-colors ${
                            active
                              ? 'bg-[var(--ck-danger)] text-white border-[var(--ck-danger)]'
                              : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
                          }`}
                        >
                          {a.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold mb-2">Dislikes</p>
                  <div className="flex flex-wrap gap-2">
                    {COMMON_DISLIKES.map((d) => {
                      const active = dislikes.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleItem(dislikes, setDislikes, d.id)}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold min-h-[40px] transition-colors ${
                            active
                              ? 'bg-[var(--ck-accent)] text-white border-[var(--ck-accent)]'
                              : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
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
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
