import React, { useMemo, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { DEFAULT_MARKET_ID, FOOD_CATALOG } from '../data/nigerianCatalog';
import {
  ALLERGEN_TAGS,
  FOOD_GROUP_LABEL,
  GROCERY_CATEGORIES,
  MARKET_UNITS,
  cleanIngredients,
  deriveRecipeTags,
  type CatalogFoodRow,
  type CatalogRecipeRow,
  type CatalogStatus,
} from '../lib/catalog';
import {
  MAX_CATALOG_NOTES_LENGTH,
  buildFoodDietaryExclusion,
  buildFoodUnits,
  parseDecimalQty,
  parseDislikeTags,
  sanitizeCatalogNotes,
  sanitizeDecimalInput,
} from '../lib/catalogFormHelpers';
import { HOME_CUISINES } from '../lib/cuisines';
import { MEAL_PHOTO_BUCKET, NEUTRAL_MEAL_IMAGE, mealPhotoError, mealPhotoPath } from '../lib/mealImage';
import { supabase } from '../lib/supabase';
import { mealPlate, PLATE_LABEL, type FoodGroup, type PlateGroup } from '../lib/nutrition';
import { recipeQualityIssues } from '../lib/recipeQuality';
import { formatNaira, lookupItemPrice } from '../lib/plannerEngine';
import type { FoodDraft, RecipeDraft } from '../context/CatalogContext';
import type { DietType, GroceryCategory, MealIngredientSpec, MealPeriod } from '../types/chowkart';

export const inputCls =
  'w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]';
const labelCls = 'block text-xs font-semibold mb-1.5';
const chipCls = (on: boolean) =>
  `px-3 py-2 rounded-xl border text-xs font-semibold min-h-[40px] ${
    on
      ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
      : 'bg-[var(--ck-surface)] border-[var(--ck-border)] text-[var(--ck-text-muted)]'
  }`;

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** What kind of food it is decides which diets can't have it. */
const KINDS: Array<{ id: string; label: string; excludes: DietType[] }> = [
  { id: 'plant', label: 'Plant food (grains, vegetables, fruit, oil…)', excludes: [] },
  { id: 'animal', label: 'Eggs or milk products', excludes: ['vegan'] },
  { id: 'fish', label: 'Fish or seafood', excludes: ['vegetarian', 'vegan'] },
  { id: 'meat', label: 'Meat or poultry', excludes: ['vegetarian', 'vegan', 'pescatarian'] },
];
const kindOf = (excl: DietType[]) =>
  excl.includes('pescatarian') ? 'meat' : excl.includes('vegetarian') ? 'fish' : excl.includes('vegan') ? 'animal' : 'plant';

const SHELF_LIFE: Record<GroceryCategory, number> = {
  'Grains & Staples': 90, Vegetables: 4, Proteins: 3, Fruits: 5, 'Oils & Seasonings': 180, 'Other Essentials': 90,
};

export interface SaveAction {
  label: string;
  status: CatalogStatus;
  primary?: boolean;
}

// ── Food form ──────────────────────────────────────────────────────────────

export const FoodForm: React.FC<{
  initial?: CatalogFoodRow | null;
  defaultName?: string;
  actions: SaveAction[];
  onSave: (draft: FoodDraft) => Promise<void>;
  onCancel: () => void;
}> = ({ initial, defaultName = '', actions, onSave, onCancel }) => {
  const [name, setName] = useState(initial?.name ?? defaultName);
  const [aliases, setAliases] = useState((initial?.localAliases ?? []).join(', '));
  const [category, setCategory] = useState<GroceryCategory>(initial?.category ?? 'Grains & Staples');
  const [unit, setUnit] = useState(initial?.defaultUnit ?? 'pieces');
  const [priceMin, setPriceMin] = useState(initial?.priceMin != null ? String(initial.priceMin) : '');
  const [priceMax, setPriceMax] = useState(initial?.priceMax != null ? String(initial.priceMax) : '');
  const [groups, setGroups] = useState<FoodGroup[]>(initial?.foodGroups ?? []);
  const [allergens, setAllergens] = useState<string[]>(initial?.allergenTags ?? []);
  const [kind, setKind] = useState(kindOf(initial?.dietaryExclusion ?? []));
  const [shelfLife, setShelfLife] = useState(String(initial?.shelfLifeDays ?? SHELF_LIFE['Grains & Staples']));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taken = useMemo(() => {
    const n = name.trim().toLowerCase();
    if (!n || n === initial?.name.toLowerCase()) return false;
    return FOOD_CATALOG.some((f) => f.name.toLowerCase() === n);
  }, [name, initial]);

  const preservedExtraUnits = useMemo(() => {
    const active = unit.trim() || 'pieces';
    return (initial?.supportedUnits ?? []).filter((u) => u && u !== active);
  }, [initial, unit]);

  const submit = async (status: CatalogStatus) => {
    setError(null);
    const min = priceMin === '' ? null : Math.round(Number(priceMin));
    const max = priceMax === '' ? min : Math.round(Number(priceMax));
    if (name.trim().length < 2) return setError('Give the food a name.');
    if (taken) return setError(`"${name.trim()}" is already in the food list. Use that one, or pick a different name.`);
    if ((min != null && (Number.isNaN(min) || min < 0)) || (max != null && (Number.isNaN(max) || max < 0))) {
      return setError('Prices must be numbers in naira.');
    }
    if (min != null && max != null && max < min) return setError('The highest price can’t be below the lowest price.');
    if (groups.length === 0) return setError('Tick at least one food group (or “Oils & fats”) so balanced-eating checks work.');
    const { defaultUnit, supportedUnits, unitMultipliers } = buildFoodUnits(unit, initial);
    const kindExcludes = KINDS.find((k) => k.id === kind)?.excludes ?? [];
    setBusy(true);
    try {
      await onSave({
        status,
        name: name.trim(),
        localAliases: aliases.split(',').map((a) => a.trim()).filter(Boolean).slice(0, 20),
        category,
        defaultUnit,
        supportedUnits,
        unitMultipliers,
        allergenTags: allergens,
        dietaryExclusion: buildFoodDietaryExclusion(kindExcludes, initial?.dietaryExclusion),
        foodGroups: groups,
        shelfLifeDays: Math.max(0, Math.min(3650, Math.round(Number(shelfLife) || 0))),
        priceMin: min,
        priceMax: max,
        notes: sanitizeCatalogNotes(notes),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the food.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="food-name">Food name</label>
          <input id="food-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ugba (Oil Bean Slices)" maxLength={80} />
          {taken && <p className="text-xs text-[var(--ck-danger)] mt-1">Already in the food list.</p>}
        </div>
        <div>
          <label className={labelCls} htmlFor="food-aliases">Other names (comma separated)</label>
          <input id="food-aliases" className={inputCls} value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="e.g. ukpaka, oil bean" />
        </div>
        <div>
          <label className={labelCls} htmlFor="food-category">Category</label>
          <select
            id="food-category"
            className={inputCls}
            value={category}
            onChange={(e) => {
              const c = e.target.value as GroceryCategory;
              setCategory(c);
              if (!initial) setShelfLife(String(SHELF_LIFE[c]));
            }}
          >
            {GROCERY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="food-unit">Sold by the</label>
          <input id="food-unit" className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)} list="ck-market-units" maxLength={24} />
          <datalist id="ck-market-units">{MARKET_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          {preservedExtraUnits.length > 0 && (
            <p className="text-[11px] text-[var(--ck-text-muted)] mt-1">
              Other units preserved: {preservedExtraUnits.join(', ')}
            </p>
          )}
        </div>
        <div>
          <label className={labelCls} htmlFor="food-pmin">Usual price per {unit || 'unit'}: lowest (₦)</label>
          <input id="food-pmin" className={inputCls} inputMode="numeric" value={priceMin} onChange={(e) => setPriceMin(e.target.value.replace(/[^\d]/g, ''))} placeholder="e.g. 300" />
        </div>
        <div>
          <label className={labelCls} htmlFor="food-pmax">Highest (₦)</label>
          <input id="food-pmax" className={inputCls} inputMode="numeric" value={priceMax} onChange={(e) => setPriceMax(e.target.value.replace(/[^\d]/g, ''))} placeholder="e.g. 450" />
        </div>
      </div>

      <div>
        <span className={labelCls}>What does it give the body? (tick all that apply)</span>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FOOD_GROUP_LABEL) as FoodGroup[]).map((g) => (
            <button key={g} type="button" aria-pressed={groups.includes(g)} className={chipCls(groups.includes(g))} onClick={() => setGroups(toggle(groups, g))}>
              {FOOD_GROUP_LABEL[g]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="food-kind">What kind of food is it?</label>
          <select id="food-kind" className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="food-shelf">Keeps for about (days)</label>
          <input id="food-shelf" className={inputCls} inputMode="numeric" value={shelfLife} onChange={(e) => setShelfLife(e.target.value.replace(/[^\d]/g, ''))} />
        </div>
      </div>

      <div>
        <span className={labelCls}>Contains (for allergies)</span>
        <div className="flex flex-wrap gap-2">
          {ALLERGEN_TAGS.map((a) => (
            <button key={a} type="button" aria-pressed={allergens.includes(a)} className={chipCls(allergens.includes(a))} onClick={() => setAllergens(toggle(allergens, a))}>
              {a}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelCls} htmlFor="food-notes">Notes (optional)</label>
        <input id="food-notes" className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Where you buy it, how it's sold…" />
      </div>

      {error && <p role="alert" className="text-sm text-[var(--ck-danger)]">{error}</p>}
      <FormButtons actions={actions} busy={busy} onSubmit={submit} onCancel={onCancel} />
    </div>
  );
};

// ── Recipe form ────────────────────────────────────────────────────────────

interface IngredientRow extends MealIngredientSpec {
  key: string;
  qtyText: string;
}

const PERIODS: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
let rowSeq = 0;
const newRow = (r?: MealIngredientSpec): IngredientRow => ({
  key: `ing_${(rowSeq += 1)}`,
  itemName: r?.itemName ?? '',
  baseQty: r?.baseQty ?? 0,
  qtyText: r && r.baseQty > 0 ? String(r.baseQty) : '',
  unit: r?.unit ?? '',
});

/** Budget tier from the cost of one serving. */
export function tierForCost(perPerson: number): 'budget' | 'moderate' | 'rich' {
  return perPerson < 1000 ? 'budget' : perPerson < 1700 ? 'moderate' : 'rich';
}

export const RecipeForm: React.FC<{
  initial?: CatalogRecipeRow | null;
  marketId?: string;
  /** Admins also set the photo and home cuisine. */
  admin?: boolean;
  actions: SaveAction[];
  onSave: (draft: RecipeDraft) => Promise<void>;
  onCancel: () => void;
  /** Ask the page to open the "add a food" form for a name that isn't in the list yet. */
  onAddFood?: (name: string) => void;
}> = ({ initial, marketId = DEFAULT_MARKET_ID, admin = false, actions, onSave, onCancel, onAddFood }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [periods, setPeriods] = useState<MealPeriod[]>(initial?.periods ?? ['Lunch', 'Dinner']);
  const [serves, setServes] = useState(String(initial?.baseServings ?? 4));
  const [rows, setRows] = useState<IngredientRow[]>(() =>
    initial?.ingredients?.length ? initial.ingredients.map(newRow) : [newRow(), newRow(), newRow()]
  );
  const [steps, setSteps] = useState((initial?.cookingSteps ?? []).join('\n'));
  const [prep, setPrep] = useState(String(initial?.prepMinutes ?? 45));
  const [batch, setBatch] = useState(initial?.batchFriendly ?? false);
  const [region, setRegion] = useState(initial?.region ?? '');
  const [dislikeTagsText, setDislikeTagsText] = useState((initial?.dislikeTags ?? []).join(', '));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [cuisine, setCuisine] = useState(initial?.cuisine ?? '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadPhoto = async (file: File) => {
    setError(null);
    const problem = mealPhotoError(file);
    if (problem) return setError(problem);
    setUploading(true);
    try {
      const path = mealPhotoPath(file);
      const { error: upErr } = await supabase.storage.from(MEAL_PHOTO_BUCKET).upload(path, file, { contentType: file.type });
      if (upErr) throw upErr;
      setImageUrl(supabase.storage.from(MEAL_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload the photo.');
    } finally {
      setUploading(false);
    }
  };

  const foodNames = FOOD_CATALOG.map((f) => f.name);
  const findFood = (n: string) => {
    const t = n.trim().toLowerCase();
    return FOOD_CATALOG.find((f) => f.name.toLowerCase() === t || f.localAliases.some((a) => a.toLowerCase() === t));
  };

  const servings = Math.max(1, Math.min(50, Math.round(Number(serves) || 1)));
  const filled = rows.filter((r) => r.itemName.trim());
  const unknown = filled.filter((r) => !findFood(r.itemName)).map((r) => r.itemName.trim());

  const summary = useMemo(() => {
    const known = filled
      .map((r) => ({ r, food: findFood(r.itemName) }))
      .filter((x) => x.food && x.r.baseQty > 0);
    const cost = known.reduce((sum, { r, food }) => {
      const p = lookupItemPrice(food!.name, marketId, r.unit || food!.defaultUnit);
      return sum + r.baseQty * ((p.unitPriceMin + p.unitPriceMax) / 2);
    }, 0);
    const names = known.map((x) => x.food!.name);
    return {
      perPerson: cost / servings,
      plate: mealPlate(names),
      tags: deriveRecipeTags(names),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, servings, marketId]);

  const setRow = (key: string, patch: Partial<IngredientRow>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const submit = async (status: CatalogStatus) => {
    setError(null);
    if (name.trim().length < 2) return setError('Give the recipe a name.');
    if (periods.length === 0) return setError('Pick at least one meal time.');
    if (unknown.length) return setError(`Add these foods first: ${unknown.join(', ')}.`);
    const ingredients = cleanIngredients(
      filled.map((r) => {
        const food = findFood(r.itemName)!;
        const unit = food.supportedUnits.includes(r.unit) ? r.unit : food.defaultUnit;
        return { itemName: food.name, baseQty: parseDecimalQty(r.qtyText), unit };
      })
    );
    if (ingredients.length === 0) return setError('Add at least one ingredient with an amount.');
    if (ingredients.length < filled.length) return setError('Every ingredient needs an amount above zero.');
    const pairingIssues = recipeQualityIssues({ name: name.trim(), ingredients, periods });
    if (pairingIssues.length) return setError(pairingIssues.map((issue) => issue.message).join(' '));
    setBusy(true);
    try {
      const tags = deriveRecipeTags(ingredients.map((i) => i.itemName));
      await onSave({
        status,
        name: name.trim(),
        periods,
        baseServings: servings,
        ingredients,
        cookingSteps: steps.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30),
        dietTags: tags.dietTags,
        allergenTags: tags.allergenTags,
        dislikeTags: parseDislikeTags(dislikeTagsText),
        budgetTier: tierForCost(summary.perPerson),
        prepMinutes: Math.max(1, Math.min(1440, Math.round(Number(prep) || 30))),
        batchFriendly: batch,
        region: region.trim() || null,
        notes: sanitizeCatalogNotes(notes),
        staple: Boolean(initial?.staple),
        ...(admin ? { cuisine: cuisine || null, imageUrl: imageUrl || null } : {}),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the recipe.');
    } finally {
      setBusy(false);
    }
  };

  const missing = (['energy', 'protein', 'vegFruit'] as PlateGroup[]).filter((g) => !summary.plate.has(g));

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-[2fr_1fr] gap-3">
        <div>
          <label className={labelCls} htmlFor="recipe-name">Recipe name</label>
          <input id="recipe-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mama's Ofe Nsala & Pounded Yam" maxLength={100} />
        </div>
        <div>
          <label className={labelCls} htmlFor="recipe-serves">This pot feeds (people)</label>
          <input id="recipe-serves" className={inputCls} inputMode="numeric" value={serves} onChange={(e) => setServes(e.target.value.replace(/[^\d]/g, ''))} />
        </div>
      </div>

      <div>
        <span className={labelCls}>Eaten for</span>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button key={p} type="button" aria-pressed={periods.includes(p)} className={chipCls(periods.includes(p))} onClick={() => setPeriods(toggle(periods, p))}>
              {p}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={labelCls}>Ingredients for the whole pot</span>
        <datalist id="ck-food-names">{foodNames.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="space-y-2">
          {rows.map((r, idx) => {
            const food = r.itemName.trim() ? findFood(r.itemName) : undefined;
            const units = food?.supportedUnits ?? [];
            return (
              <div key={r.key} className="grid grid-cols-[1fr_80px_110px_40px] gap-2 items-start">
                <div>
                  <input
                    aria-label={`Ingredient ${idx + 1}`}
                    className={inputCls}
                    list="ck-food-names"
                    value={r.itemName}
                    placeholder="Start typing a food…"
                    onChange={(e) => {
                      const f = findFood(e.target.value);
                      setRow(r.key, { itemName: e.target.value, unit: f ? f.defaultUnit : r.unit });
                    }}
                  />
                  {r.itemName.trim() && !food && (
                    <p className="text-xs mt-1 text-[var(--ck-text-muted)]">
                      Not in the list yet.{' '}
                      {onAddFood && (
                        <button type="button" className="underline font-semibold text-[var(--ck-primary)]" onClick={() => onAddFood(r.itemName.trim())}>
                          Add “{r.itemName.trim()}” as a food
                        </button>
                      )}
                    </p>
                  )}
                </div>
                <input
                  aria-label={`Amount of ingredient ${idx + 1}`}
                  className={inputCls}
                  inputMode="decimal"
                  value={r.qtyText}
                  placeholder="1"
                  onChange={(e) => {
                    const qtyText = sanitizeDecimalInput(e.target.value);
                    setRow(r.key, { qtyText, baseQty: parseDecimalQty(qtyText) });
                  }}
                />
                <select
                  aria-label={`Unit of ingredient ${idx + 1}`}
                  className={inputCls}
                  value={r.unit || food?.defaultUnit || ''}
                  disabled={!food}
                  onChange={(e) => setRow(r.key, { unit: e.target.value })}
                >
                  {units.length === 0 && <option value="">unit</option>}
                  {units.map((u) => <option key={u}>{u}</option>)}
                </select>
                <button
                  type="button"
                  aria-label={`Remove ingredient ${idx + 1}`}
                  className="w-10 h-11 rounded-xl border border-[var(--ck-border)] flex items-center justify-center text-[var(--ck-text-muted)]"
                  onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== r.key) : [newRow()]))}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => setRows((prev) => [...prev, newRow()])} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ck-primary)] min-h-[40px]">
          <Plus className="w-4 h-4" /> Add ingredient
        </button>
      </div>

      <div className="rounded-2xl bg-[var(--ck-surface-2,var(--ck-bg))] border border-[var(--ck-border)] p-3 text-sm space-y-1">
        <p>
          About <strong>{formatNaira(Math.round(summary.perPerson))}</strong> per person ·{' '}
          <span className="capitalize">{tierForCost(summary.perPerson)}</span> meal
        </p>
        <p className="text-[var(--ck-text-muted)]">
          {missing.length === 0
            ? 'Balanced: it has an energy food, protein and vegetables or fruit.'
            : `Missing for a balanced plate: ${missing.map((m) => PLATE_LABEL[m].toLowerCase()).join(', ')}.`}
        </p>
        <p className="text-[var(--ck-text-muted)]">
          Suits: {summary.tags.dietTags.filter((t) => t !== 'none').join(', ')}
          {summary.tags.allergenTags.length > 0 && ` · Contains: ${summary.tags.allergenTags.join(', ')}`}
        </p>
      </div>

      <div>
        <label className={labelCls} htmlFor="recipe-steps">How to cook it (one step per line)</label>
        <textarea id="recipe-steps" className={`${inputCls} min-h-[120px]`} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={'Wash and boil the meat with seasoning.\nAdd the pepper and palm oil…'} />
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <div>
          <label className={labelCls} htmlFor="recipe-prep">Cooking time (minutes)</label>
          <input id="recipe-prep" className={inputCls} inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value.replace(/[^\d]/g, ''))} />
        </div>
        <div>
          <label className={labelCls} htmlFor="recipe-region">Where it's from (optional)</label>
          <input id="recipe-region" className={inputCls} value={region} onChange={(e) => setRegion(e.target.value)} placeholder="e.g. South-East" maxLength={40} />
        </div>
        <label className="flex items-center gap-2 text-sm font-medium sm:mt-6 min-h-[44px]">
          <input type="checkbox" checked={batch} onChange={(e) => setBatch(e.target.checked)} className="w-5 h-5" />
          Keeps well for batch cooking
        </label>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="recipe-dislikes">Dislike tags (optional, comma separated)</label>
          <input
            id="recipe-dislikes"
            className={inputCls}
            value={dislikeTagsText}
            onChange={(e) => setDislikeTagsText(e.target.value)}
            placeholder="e.g. fish, palm oil, okro"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="recipe-notes">Notes (optional)</label>
          <input
            id="recipe-notes"
            className={inputCls}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={MAX_CATALOG_NOTES_LENGTH}
            placeholder="Serving tips, swaps, or family notes…"
          />
        </div>
      </div>

      {admin && (
        <div className="grid sm:grid-cols-[auto_1fr] gap-4 items-start">
          <img src={imageUrl || NEUTRAL_MEAL_IMAGE} alt="" className="w-40 h-28 rounded-xl object-cover border border-[var(--ck-border)]" />
          <div className="space-y-3">
            <div>
              <span className={labelCls}>Photo</span>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[44px] cursor-pointer">
                <ImagePlus className="w-4 h-4" /> {uploading ? 'Uploading…' : imageUrl ? 'Replace photo' : 'Upload photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void uploadPhoto(file);
                  }}
                />
              </label>
              {imageUrl && (
                <button type="button" className="ml-3 text-sm font-semibold text-[var(--ck-text-muted)] min-h-[44px]" onClick={() => setImageUrl('')}>Remove</button>
              )}
              <p className="text-xs text-[var(--ck-text-muted)] mt-1">JPG, PNG or WebP, up to 5 MB. Shows on the meal cards once you save.</p>
            </div>
            <div className="max-w-xs">
              <label className={labelCls} htmlFor="recipe-cuisine">Home cuisine</label>
              <select id="recipe-cuisine" className={inputCls} value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
                <option value="">Everyday dish (any cuisine)</option>
                {HOME_CUISINES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-[var(--ck-danger)]">{error}</p>}
      <FormButtons actions={actions} busy={busy || uploading} onSubmit={submit} onCancel={onCancel} />
    </div>
  );
};

const FormButtons: React.FC<{
  actions: SaveAction[];
  busy: boolean;
  onSubmit: (status: CatalogStatus) => void;
  onCancel: () => void;
}> = ({ actions, busy, onSubmit, onCancel }) => (
  <div className="flex flex-wrap gap-2 pt-1">
    {actions.map((a) => (
      <button
        key={a.status}
        type="button"
        disabled={busy}
        onClick={() => onSubmit(a.status)}
        className={`px-4 py-2.5 rounded-xl text-sm font-semibold min-h-[44px] disabled:opacity-60 ${
          a.primary
            ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]'
            : 'border border-[var(--ck-border)] bg-[var(--ck-surface)]'
        }`}
      >
        {busy ? 'Saving…' : a.label}
      </button>
    ))}
    <button type="button" onClick={onCancel} className="px-4 py-2.5 rounded-xl text-sm font-semibold min-h-[44px] text-[var(--ck-text-muted)]">
      Cancel
    </button>
  </div>
);
