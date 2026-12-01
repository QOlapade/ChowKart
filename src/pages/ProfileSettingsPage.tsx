import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, LogOut, Palette, Plus, Sparkles } from 'lucide-react';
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
import { normalizeHexColor, useTheme } from '../context/ThemeContext';
import { formatNaira } from '../lib/plannerEngine';
import type { DietType, ThemeId } from '../types/chowkart';

export const ProfileSettingsPage: React.FC = () => {
  const { user, profile, isGuest, saveUserProfile, logout } = useAuth();
  const { theme, customColor, setTheme, setCustomTheme } = useTheme();
  const { markets, plans, activePlan, setActivePlanId } = usePlan();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [selectedState, setSelectedState] = useState(profile?.locationState || 'Lagos');
  const [locationArea, setLocationArea] = useState(profile?.locationArea || 'Ikeja / Ojodu / Berger');
  const [marketId, setMarketId] = useState(profile?.preferredMarketId || markets[0]?.id || 'mkt_mile12_lagos');
  const [adults, setAdults] = useState(profile?.householdAdults || 1);
  const [children, setChildren] = useState(profile?.householdChildren || 0);
  const [dietType, setDietType] = useState<DietType>(profile?.dietType || 'none');
  const [allergies, setAllergies] = useState<string[]>(profile?.allergies || []);
  const [dislikes, setDislikes] = useState<string[]>(profile?.dislikes || []);
  const [pantryItems, setPantryItems] = useState<string[]>(profile?.pantryItems || []);
  const [customPantryInput, setCustomPantryInput] = useState('');
  const [hexDraft, setHexDraft] = useState(customColor);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const stateMarkets = markets.filter((m) => m.state === selectedState);
  const marketChoices = stateMarkets.length > 0 ? stateMarkets : markets;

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
    setSaving(true);
    setSavedMsg(null);
    const stateMeta = NIGERIAN_STATES.find((s) => s.state === selectedState);
    const mkt = markets.find((m) => m.id === marketId) || marketChoices[0] || markets[0];
    try {
      await saveUserProfile({
        fullName: fullName.trim() || 'ChowKart Shopper',
        locationState: selectedState,
        locationCity: stateMeta?.capitalOrHub || selectedState,
        locationArea: locationArea.trim() || stateMeta?.capitalOrHub || selectedState,
        preferredMarketId: mkt.id,
        preferredMarketName: mkt.name,
        householdAdults: adults,
        householdChildren: children,
        dietType,
        allergies,
        dislikes,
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

  const handleRequestDeletion = async () => {
    await saveUserProfile({ deletionRequested: true });
    setSavedMsg(
      'Account deletion request recorded. Contact support or sign out while your data removal request is processed.'
    );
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

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">State / FCT</label>
            <select
              value={selectedState}
              onChange={(e) => {
                const st = e.target.value;
                setSelectedState(st);
                const loc = NIGERIAN_LOCATIONS.find((l) => l.state === st);
                const meta = NIGERIAN_STATES.find((s) => s.state === st);
                setLocationArea(loc?.area || meta?.capitalOrHub || st);
                const firstMkt = markets.find((m) => m.state === st);
                if (firstMkt) setMarketId(firstMkt.id);
              }}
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
                  {m.name} ({m.state})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Adults</label>
            <input
              type="number"
              min={1}
              max={15}
              value={adults}
              onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Children</label>
            <input
              type="number"
              min={0}
              max={15}
              value={children}
              onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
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
          <div className="flex flex-wrap gap-2">
            {COMMON_ALLERGIES.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleArr(setAllergies, a.id)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-medium min-h-[38px] transition-colors ${
                  allergies.includes(a.id)
                    ? 'bg-[var(--ck-danger)] text-white border-[var(--ck-danger)]'
                    : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold mb-2">Dislikes</p>
          <div className="flex flex-wrap gap-2">
            {COMMON_DISLIKES.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleArr(setDislikes, d.id)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-medium min-h-[38px] transition-colors ${
                  dislikes.includes(d.id)
                    ? 'bg-[var(--ck-accent)] text-white border-[var(--ck-accent)]'
                    : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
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

      {/* Privacy & Account Controls */}
      <section className="ck-panel rounded-3xl p-6 space-y-4">
        <h2 className="font-editorial text-xl font-bold">Privacy, Data &amp; Account</h2>
        <p className="text-xs text-[var(--ck-text-muted)] leading-relaxed">
          Your household plans, kitchen pantry, custom theme, and Chowie threads are isolated to your email account ID and never shared with other shoppers.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--ck-border)]">
          {!isGuest && user ? (
            <>
              <button
                type="button"
                onClick={() => void handleRequestDeletion()}
                className="text-xs font-semibold text-[var(--ck-danger)] hover:underline"
              >
                {profile?.deletionRequested ? 'Deletion request recorded' : 'Request account deletion'}
              </button>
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
    </div>
  );
};
