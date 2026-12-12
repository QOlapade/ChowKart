import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, LocateFixed, LogOut, Palette, Plus, Sparkles, Tag, Trash2 } from 'lucide-react';
import {
  CHOWKART_THEMES,
  LUXURY_JEWEL_PRESETS,
  NIGERIAN_PANTRY_STAPLES,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';
import { AllergyPicker } from '../components/AllergyPicker';
import { DislikePicker } from '../components/DislikePicker';
import { HealthConditionPicker } from '../components/HealthConditionPicker';
import { HomeCuisinePicker } from '../components/HomeCuisinePicker';
import { ChildAgesInput } from '../components/ChildAgesInput';
import { normalizeChildAges } from '../lib/childAges';
import { PrivacyNoticeTrigger } from '../components/PrivacyNoticeModal';
import { ChowieMemoryPanel } from '../components/ChowieMemoryPanel';
import { MarketFreshness, useMarketUpdatedLabel } from '../components/MarketFreshness';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { useMarketPicker } from '../hooks/useMarketPicker';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { FigureInput } from '../components/FigureInput.js';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import {
  dayLabelsFor,
  DAYS_OF_WEEK,
  formatDayCount,
  RHYTHM_OPTIONS,
  rhythmLabelFor,
} from '../lib/planningDays.js';
import { normalizeHexColor, useTheme } from '../context/ThemeContext';
import { formatNaira } from '../lib/plannerEngine';
import {
  resolveProfileSeedState,
  type ProfileFormSeed,
} from '../lib/profileSeed.js';
import type { DietType, ThemeId } from '../types/chowkart';

/**
 * Waits until the active account's profile has finished loading before mounting
 * the editable form. Prevents built-in defaults from overwriting real saved
 * preferences if a user taps Save during or after a failed background load.
 */
export const ProfileSettingsPage: React.FC = () => {
  const { user, profile, isGuest, profileLoading, profileError, reloadProfile } = useAuth();
  const expectedUid = user ? user.uid : isGuest ? 'guest' : null;
  const seedRef = useRef<ProfileFormSeed | null>(null);
  const state = resolveProfileSeedState(seedRef.current, {
    profile,
    profileLoading,
    expectedUid,
    defaultArea: 'Ikeja / Ojodu / Berger',
    defaultPantry: [],
    allowFallbackWithoutProfile: isGuest,
  });
  seedRef.current = state.seed;

  if (state.status === 'loading') {
    return (
      <p role="status" className="text-sm text-[var(--ck-text-muted)] py-10 text-center">
        Loading your profile preferences…
      </p>
    );
  }

  if (state.status === 'error' || !state.seed) {
    return (
      <div className="ck-panel rounded-3xl p-8 max-w-lg mx-auto text-center space-y-4">
        <p className="font-editorial text-xl font-bold">Could not load your saved profile</p>
        <p className="text-sm text-[var(--ck-text-muted)]">
          {profileError || 'We could not fetch your saved settings from ChowKart right now. Please retry before making edits so nothing gets overwritten.'}
        </p>
        <button
          type="button"
          onClick={() => void reloadProfile()}
          className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
        >
          Retry loading profile
        </button>
      </div>
    );
  }

  return <ProfileSettingsForm key={state.seed.uid} seed={state.seed} />;
};

const ProfileSettingsForm: React.FC<{ seed: ProfileFormSeed }> = ({ seed }) => {
  const { user, isGuest, saveUserProfile, logout, deleteAccount } = useAuth();
  const { theme, customColor, setTheme, setCustomTheme } = useTheme();
  const { plans, activePlan, setActivePlanId } = usePlan();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(seed.fullName);
  const {
    selectedState,
    changeState,
    area: locationArea,
    setArea: setLocationArea,
    marketId,
    setMarketId,
    stateMarkets: marketChoices,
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
    allowCustom: false,
  });
  const updatedLabel = useMarketUpdatedLabel();
  const adultsField = useFigureInput({
    initial: seed.householdAdults,
    ...FIGURE_LIMITS.householdAdults,
    noun: 'Adults',
  });
  const childrenField = useFigureInput({
    initial: seed.householdChildren,
    ...FIGURE_LIMITS.householdChildren,
    noun: 'Children',
  });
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
  const [pantryItems, setPantryItems] = useState<string[]>(seed.pantryItems);
  const [customPantryInput, setCustomPantryInput] = useState('');
  const [hexDraft, setHexDraft] = useState(customColor);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleThemeChange = async (nextTheme: Exclude<ThemeId, 'custom'>) => {
    setTheme(nextTheme);
    await saveUserProfile({ themePreference: nextTheme, customThemeColor: null });
    setSavedMsg(`Theme updated to ${CHOWKART_THEMES.find((t) => t.id === nextTheme)?.name}.`);
  };

  const handleCustomColorApply = async (hex: string) => {
    const norm = normalizeHexColor(hex);
    if (!norm) return;
    setHexDraft(norm);
    setCustomTheme(norm);
    await saveUserProfile({ themePreference: 'custom', customThemeColor: norm });
    setSavedMsg(`Custom glossy universe (${norm}) saved to your profile.`);
  };

  const toggleArr = (setter: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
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

  const handleAddPantry = () => {
    const trimmed = customPantryInput.trim();
    if (!trimmed) return;
    if (!pantryItems.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setPantryItems((prev) => [...prev, trimmed]);
    }
    setCustomPantryInput('');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const adultsOk = adultsField.submit();
    const childrenOk = childrenField.submit();
    const budgetOk = budget.submit();
    if (!adultsOk || !childrenOk || !budgetOk) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      await saveUserProfile({
        fullName: fullName.trim() || 'ChowKart Shopper',
        locationState: selectedState,
        locationCity: resolvedCity,
        locationArea: resolvedArea,
        preferredMarketId: resolvedMarketId,
        preferredMarketName: resolvedMarketName,
        householdAdults: adultsField.value!,
        householdChildren: childrenField.value!,
        householdChildAges: normalizeChildAges(childAges, childrenField.value!),
        defaultBudgetNgn: budget.value!,
        defaultDurationDays: durationDays,
        defaultSelectedDays: durationDays <= 7 ? selectedDays : [],
        dietType,
        allergies,
        dislikes,
        healthConditions,
        homeCuisines,
        includeHomeCuisines: includeHomeCuisines && homeCuisines.length > 0,
        pantryItems,
      });
      setSavedMsg(
        isGuest
          ? 'Updated preview settings. Sign up with email to save history permanently.'
          : 'Profile, pantry & location preferences saved to your account.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteTyped.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAccount();
      navigate('/welcome', { replace: true });
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Could not delete your account right now. Please try again.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <p className="text-xs font-semibold text-[var(--ck-primary)]">Personalisation &amp; Household</p>
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
          Profile, Living Pantry &amp; Glossy Color Studio
        </h1>
        <p className="text-sm text-[var(--ck-text-muted)] mt-1">
          Pick any custom color or curated theme, manage your permanent kitchen pantry, and revisit saved budget plans.
        </p>
      </div>

      {savedMsg && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--ck-primary)] px-4 py-3 text-xs font-medium"
          style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
        >
          {savedMsg}
        </div>
      )}

      {/* Glossy Color Studio & 7-Theme Appearance Selector */}
      <section className="ck-panel rounded-3xl overflow-hidden">
        <div className="ck-woven-rule" />
        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-xl font-bold flex items-center gap-2">
                <Palette className="w-5 h-5 text-[var(--ck-primary)]" />
                <span>Glossy Experience Color Studio</span>
              </h2>
              <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                Pick ANY color below — or choose a curated atmosphere — to transform your glossy surfaces, glows, and buttons.
              </p>
            </div>
          </div>

          {/* Unlimited Custom Color Picker */}
          <div className="ck-obsidian-gloss rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Custom Color Spectrum</span>
                </p>
                <p className="text-xs text-white/75 mt-0.5">
                  {theme === 'custom'
                    ? `Active custom hue: ${customColor}`
                    : 'Choose any color to generate a bespoke glossy atmosphere.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Choose custom theme color"
                  value={customColor}
                  onChange={(e) => void handleCustomColorApply(e.target.value)}
                  className="w-11 h-11 rounded-xl border border-white/25 bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(e) => {
                    const v = e.target.value;
                    setHexDraft(v);
                    if (normalizeHexColor(v)) void handleCustomColorApply(v);
                  }}
                  aria-label="Custom hex color code"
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
                    onClick={() => void handleCustomColorApply(preset.hex)}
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

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {CHOWKART_THEMES.map((t) => {
              const active = theme === t.id;
              const bgHex = t.swatches[0] || '#FAF3E8';
              const primaryHex = t.swatches[1] || '#0C6B38';
              const accentHex = t.swatches[2] || '#E87532';

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void handleThemeChange(t.id)}
                  className={`ck-btn-lift text-left rounded-2xl border overflow-hidden transition-all ${
                    active
                      ? 'border-[var(--ck-primary)] ring-2 ring-[var(--ck-primary)]/20 bg-[var(--ck-surface)]'
                      : 'border-[var(--ck-border)] bg-[var(--ck-bg)] hover:bg-[var(--ck-surface-alt)]'
                  }`}
                >
                  <div
                    className="h-14 px-3.5 flex items-center justify-between border-b border-black/10"
                    style={{ backgroundColor: bgHex }}
                  >
                    <div className="flex items-center gap-1.5">
                      {t.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-4 h-4 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-8 h-3 rounded-sm" style={{ backgroundColor: primaryHex }} />
                      <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: accentHex }} />
                    </div>
                  </div>

                  <div className="p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-editorial font-bold text-sm">{t.name}</span>
                      {active && <Check className="w-4 h-4 text-[var(--ck-primary)] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[var(--ck-text-muted)] leading-snug">{t.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Household, Location & Living Pantry Settings */}
      <form onSubmit={handleSaveProfile} className="ck-panel rounded-3xl p-6 space-y-5">
        <h2 className="font-editorial text-xl font-bold">Household, Location &amp; Kitchen Pantry</h2>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Registered Email</label>
            <input
              type="text"
              disabled
              value={user?.email || (isGuest ? 'Preview session — sign up to save history' : '')}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface-alt)] px-3.5 py-2.5 text-sm min-h-[44px] opacity-80"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={locating}
              onClick={() => void detectLocation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[38px] disabled:opacity-60"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[var(--ck-primary)]" />
              <span>{locating ? 'Locating…' : 'Use my location'}</span>
            </button>
            {cheapestNearby && (
              <button
                type="button"
                onClick={() => pickCheapestNearby()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ck-primary)]/40 bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] text-xs font-semibold min-h-[38px]"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Cheapest nearby ({cheapestNearby.market.name.split('(')[0].trim()})</span>
              </button>
            )}
          </div>
          {locationStatus && (
            <p role="status" className="text-xs text-[var(--ck-primary)] font-medium">
              {locationStatus}
            </p>
          )}
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">State / FCT</label>
              <select
                value={selectedState}
                onChange={(e) => changeState(e.target.value)}
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              >
                {NIGERIAN_STATES.map((s) => (
                  <option key={s.state} value={s.state}>
                    {s.state}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">City / Neighbourhood</label>
              <input
                type="text"
                value={locationArea}
                onChange={(e) => setLocationArea(e.target.value)}
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Preferred Market</label>
              <select
                value={marketId}
                onChange={(e) => setMarketId(e.target.value)}
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              >
                {marketChoices.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.area} · {updatedLabel(m.id)})
                  </option>
                ))}
              </select>
              <MarketFreshness marketId={marketId} className="mt-1.5" />
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Adults</label>
            <FigureInput
              id="settings-adults"
              field={adultsField}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Children</label>
            <FigureInput
              id="settings-children"
              field={childrenField}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Diet Type</label>
            <select
              value={dietType}
              onChange={(e) => setDietType(e.target.value as DietType)}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
            >
              <option value="none">No restriction</option>
              <option value="halal">Halal</option>
              <option value="pescatarian">Pescatarian</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
            </select>
          </div>
        </div>

        <ChildAgesInput
          count={childrenField.lastValid ?? 0}
          ages={childAges}
          onChange={setChildAges}
          idPrefix="settings-child-age"
        />

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Default Food Budget (₦)</label>
            <FigureInput
              id="settings-budget"
              field={budget}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
            <p className="text-[11px] text-[var(--ck-text-muted)] mt-1 font-mono-num">
              {budget.value != null
                ? `${formatNaira(budget.value)} across ${formatDayCount(durationDays)}`
                : `Enter a budget for ${formatDayCount(durationDays)}`}
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Default Rhythm</label>
            <select
              value={durationDays}
              onChange={(e) => handleRhythmChange(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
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
              Default cooking days ({formatDayCount(selectedDays.length)})
            </p>
            <div className="grid grid-cols-7 gap-1.5 max-w-lg">
              {DAYS_OF_WEEK.map((d) => {
                const active = selectedDays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleWeekday(d)}
                    className={`py-2 rounded-xl text-xs font-semibold border min-h-[40px] transition-colors ${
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

        <div className="space-y-2.5 pt-2 border-t border-[var(--ck-border)]">
          <p className="text-xs font-semibold">Saved Kitchen Pantry</p>
          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...NIGERIAN_PANTRY_STAPLES, ...pantryItems])).map((item) => {
              const active = pantryItems.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleArr(setPantryItems, item)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium min-h-[38px] ${
                    active
                      ? 'bg-[var(--ck-success-bg)] border-[var(--ck-primary)] text-[var(--ck-success-text)] font-semibold'
                      : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                  }`}
                >
                  {item.split('(')[0].trim()}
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
              onClick={handleAddPantry}
              className="px-3 py-1.5 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-xs font-semibold inline-flex items-center gap-1 min-h-[38px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold mb-2">Allergies</p>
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

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving || !adultsField.isValid || !childrenField.isValid || !budget.isValid}
            className="ck-btn-lift px-6 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
          >
            {saving ? 'Saving…' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Saved Plans History */}
      <section className="ck-panel rounded-3xl overflow-hidden">
        <div className="p-6 pb-4 border-b border-[var(--ck-border)]">
          <h2 className="font-editorial text-xl font-bold">Saved Plans History ({plans.length})</h2>
        </div>
        {plans.length === 0 ? (
          <p className="p-6 text-sm text-[var(--ck-text-muted)]">No saved plans yet.</p>
        ) : (
          <div className="divide-y divide-[var(--ck-border)]">
            {plans.map((p) => (
              <div
                key={p.id}
                className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--ck-bg)]/45 transition-colors"
              >
                <div>
                  <p className="font-semibold text-sm sm:text-base">{p.title}</p>
                  <p className="text-xs text-[var(--ck-text-muted)] font-mono-num mt-0.5">
                    Budget {formatNaira(p.totalBudget)} · Est. {formatNaira(p.estimatedMinTotal)}–
                    {formatNaira(p.estimatedMaxTotal)} · {p.marketName}
                  </p>
                </div>
                {activePlan?.id === p.id ? (
                  <span className="text-xs font-bold text-[var(--ck-primary)]">Active Plan</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePlanId(p.id);
                      navigate('/grocery-list');
                    }}
                    className="ck-btn-lift px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[38px]"
                  >
                    Open Plan
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ChowieMemoryPanel />

      {/* Privacy & Account Controls */}
      <section className="ck-panel rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-bold">Privacy, Data &amp; Account</h2>
          <PrivacyNoticeTrigger label="Read NDPA 2023 Privacy Notice" />
        </div>
        <p className="text-xs text-[var(--ck-text-muted)] leading-relaxed">
          Your household plans, kitchen pantry, custom theme, and Chowie threads are isolated to your account under Nigeria&apos;s NDPA 2023 and never shared with other shoppers.
        </p>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-[var(--ck-border)]">
          {!isGuest && user ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/welcome');
                }}
                className="ck-btn-lift inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[42px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <Link
              to="/register"
              className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[42px] inline-flex items-center"
            >
              Sign up with Email to save permanently
            </Link>
          )}
        </div>
      </section>

      {!isGuest && user && (
        <section
          aria-labelledby="danger-zone-heading"
          className="rounded-3xl border-2 border-[var(--ck-danger)] bg-[var(--ck-surface)] p-6 space-y-3"
        >
          <h2 id="danger-zone-heading" className="font-editorial text-xl font-bold text-[var(--ck-danger)]">
            Danger zone
          </h2>
          <p className="text-xs text-[var(--ck-text-muted)] leading-relaxed">
            Deleting your account erases everything ChowKart keeps for you. If you only want to leave for now, use
            Sign out above instead.
          </p>
          {showDeleteConfirm ? (
            <div
              className="rounded-2xl border border-[var(--ck-danger)] p-4 space-y-3"
              style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
            >
              <p className="text-xs font-bold">Permanently delete your ChowKart account?</p>
              <p className="text-xs leading-relaxed">
                This immediately erases your profile, saved plans, grocery lists, kitchen stock, Chowie history, and cached offline data. This cannot be undone.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder="Type DELETE to confirm"
                  aria-label="Type DELETE to confirm account deletion"
                  className="rounded-xl border border-[var(--ck-danger)] bg-[var(--ck-surface)] text-[var(--ck-text)] px-3 py-2 text-xs min-h-[40px]"
                />
                <button
                  type="button"
                  disabled={deleting || deleteTyped.trim().toUpperCase() !== 'DELETE'}
                  onClick={() => void handleConfirmDeleteAccount()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ck-danger)] text-white text-xs font-semibold min-h-[40px] disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deleting ? 'Deleting…' : 'Delete Permanently'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setDeleteTyped('');
                    setDeleteError(null);
                  }}
                  className="px-3 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text)] text-xs font-semibold min-h-[40px]"
                >
                  Cancel
                </button>
              </div>
              {deleteError && (
                <p role="alert" className="text-xs font-semibold">
                  {deleteError}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] text-xs font-semibold min-h-[42px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete my account…</span>
            </button>
          )}
        </section>
      )}
    </div>
  );
};
