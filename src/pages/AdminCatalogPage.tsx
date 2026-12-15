import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, EyeOff, Pencil, Plus, Search, ShieldAlert, Trash2, X, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCatalog, type FoodDraft, type RecipeDraft } from '../context/CatalogContext';
import { assessRecipeQuality } from '../lib/recipeQuality';
import { FoodForm, RecipeForm, inputCls, type SaveAction } from '../components/CatalogForms';
import { StatusBadge } from './MyFoodsPage';
import {
  coreFoods,
  coreRecipes,
  type CatalogFoodRow,
  type CatalogRecipeRow,
  type CatalogStatus,
} from '../lib/catalog';
import { isVisibleInAdminCatalogTab } from '../lib/catalogFormHelpers';
import { NEUTRAL_MEAL_IMAGE } from '../lib/mealImage';
import { FOOD_GROUPS } from '../lib/nutrition';
import { formatQtyUnit } from '../lib/plannerEngine';
import { DEFAULT_MARKET_ID, SAMPLE_MARKET_PRICES } from '../data/nigerianCatalog';
import { supabase } from '../lib/supabase';
import type { FoodCatalogItem, MealTemplate } from '../types/chowkart';

type Tab = 'review' | 'users' | 'recipes' | 'foods' | 'access';
type AccessUser = { id: string; full_name: string; email: string; is_admin: boolean };
type Author = { fullName: string; email: string };

const ADMIN_ACTIONS: SaveAction[] = [
  { label: 'Publish', status: 'approved', primary: true },
  { label: 'Save as draft (only me)', status: 'private' },
];

function adminEditActions(row: CatalogFoodRow | CatalogRecipeRow | 'new'): SaveAction[] {
  if (row === 'new' || !row.id) return ADMIN_ACTIONS;
  if (row.ownerId) {
    return [
      { label: 'Save changes', status: row.status, primary: true },
      ...ADMIN_ACTIONS.filter((a) => a.status !== row.status).map((a) => ({ ...a, primary: false })),
    ];
  }
  return ADMIN_ACTIONS;
}

/** A core (built-in) recipe as a draft row, so an admin can edit it; saving publishes a replacement. */
function coreAsRow(t: MealTemplate): CatalogRecipeRow {
  return {
    id: '', ownerId: null, status: 'approved', name: t.name, periods: t.periods, baseServings: t.baseServings,
    ingredients: t.ingredients, cookingSteps: t.cookingSteps, dietTags: t.dietTags, allergenTags: t.allergenTags,
    dislikeTags: t.dislikeTags, budgetTier: t.budgetTier, prepMinutes: t.prepMinutes ?? null, batchFriendly: Boolean(t.batchFriendly),
    region: null, cuisine: t.cuisine ?? null, staple: Boolean(t.staple), imageUrl: t.imagePath ?? null, notes: null, reviewNote: null, reviewedAt: null, createdAt: '', updatedAt: '',
  };
}

/** A core (built-in) food as a draft row, so an admin can edit it; saving publishes a replacement. */
function coreFoodAsRow(f: FoodCatalogItem): CatalogFoodRow {
  const samplePrice = SAMPLE_MARKET_PRICES.find(
    (p) => p.marketId === DEFAULT_MARKET_ID && p.foodItemName.toLowerCase() === f.name.toLowerCase()
  );
  return {
    id: '',
    ownerId: null,
    status: 'approved',
    name: f.name,
    localAliases: f.localAliases,
    category: f.category,
    defaultUnit: f.defaultUnit,
    supportedUnits: f.supportedUnits,
    unitMultipliers: f.unitMultipliers,
    allergenTags: f.allergenTags,
    dietaryExclusion: f.dietaryExclusion,
    foodGroups: FOOD_GROUPS[f.name] || [],
    shelfLifeDays: f.shelfLifeDays,
    priceMin: samplePrice?.priceMin ?? null,
    priceMax: samplePrice?.priceMax ?? null,
    notes: null,
    reviewNote: null,
    reviewedAt: null,
    createdAt: '',
    updatedAt: '',
  };
}

const MealThumb: React.FC<{ src?: string | null }> = ({ src }) => (
  <img src={src || NEUTRAL_MEAL_IMAGE} alt="" loading="lazy" className={`w-full h-24 rounded-xl object-cover ${src ? '' : 'opacity-50'}`} />
);

export const AdminCatalogPage: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const uid = user?.uid ?? null;
  const { foods, recipes, saveFood, saveRecipe, deleteFood, deleteRecipe, review, refresh } = useCatalog();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => searchParams.get('tab') === 'access' ? 'access' : 'review');
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [query, setQuery] = useState('');
  const [editFood, setEditFood] = useState<CatalogFoodRow | 'new' | null>(null);
  const [editRecipe, setEditRecipe] = useState<CatalogRecipeRow | 'new' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [accessUsers, setAccessUsers] = useState<AccessUser[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const ownerIds = useMemo(
    () => [...new Set([...foods, ...recipes].map((r) => r.ownerId).filter((x): x is string => Boolean(x)))],
    [foods, recipes]
  );

  useEffect(() => {
    if (!isAdmin || ownerIds.length === 0) return;
    void supabase
      .from('catalog_authors')
      .select('id, full_name, email')
      .in('id', ownerIds)
      .then(({ data }) => {
        const next: Record<string, Author> = {};
        for (const a of data || []) next[a.id as string] = { fullName: (a.full_name as string) || '', email: (a.email as string) || '' };
        setAuthors(next);
      });
  }, [isAdmin, ownerIds]);

  useEffect(() => {
    if (!isAdmin || tab !== 'access') return;
    let active = true;
    setAccessLoading(true);
    setAccessError(null);
    void Promise.all([
      supabase.from('profiles').select('id, full_name, email').order('full_name'),
      supabase.from('admins').select('user_id'),
    ]).then(([profilesResult, adminsResult]) => {
      if (!active) return;
      if (profilesResult.error) throw profilesResult.error;
      if (adminsResult.error) throw adminsResult.error;
      const adminIds = new Set((adminsResult.data || []).map((a) => String(a.user_id)));
      setAccessUsers((profilesResult.data || []).map((p) => ({
        id: String(p.id), full_name: String(p.full_name || ''), email: String(p.email || ''),
        is_admin: adminIds.has(String(p.id)),
      })));
    }).catch((e) => {
      if (active) setAccessError(e instanceof Error ? e.message : 'Could not load users.');
    }).finally(() => { if (active) setAccessLoading(false); });
    return () => { active = false; };
  }, [isAdmin, tab]);

  const changeAccess = async (target: AccessUser) => {
    const promote = !target.is_admin;
    const action = promote ? 'grant administrator access to' : 'remove administrator access from';
    if (!window.confirm(`Are you sure you want to ${action} ${target.full_name || target.email}?`)) return;
    setAccessError(null);
    try {
      const { error } = await supabase.rpc('admin_set_user_access', {
        p_user_id: target.id,
        p_make_admin: promote,
      });
      if (error) throw error;
      setAccessUsers((users) => users.map((u) => u.id === target.id ? { ...u, is_admin: promote } : u));
      flash(promote ? 'Administrator access granted.' : 'Administrator access removed.');
    } catch (e) {
      setAccessError(e instanceof Error ? e.message : 'Could not update administrator access.');
    }
  };

  if (!isAdmin) {
    return (
      <div className="ck-panel rounded-3xl p-10 text-center space-y-3 max-w-lg mx-auto mt-6">
        <ShieldAlert className="w-10 h-10 text-[var(--ck-danger)] mx-auto" />
        <h1 className="font-editorial text-2xl font-bold">Administrator access required</h1>
        <p className="text-sm text-[var(--ck-text-muted)]">Only ChowKart admins can manage the food catalogue.</p>
      </div>
    );
  }

  const flash = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(null), 5000);
  };
  const who = (id: string | null) => {
    if (!id) return 'ChowKart';
    const a = authors[id];
    return a ? `${a.fullName || 'No name'} · ${a.email}` : 'A user';
  };
  const q = query.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);

  const submitted = [
    ...foods.filter((f) => f.status === 'submitted').map((row) => ({ kind: 'food' as const, row })),
    ...recipes.filter((r) => r.status === 'submitted').map((row) => ({ kind: 'recipe' as const, row })),
  ].sort((a, b) => a.row.updatedAt.localeCompare(b.row.updatedAt));
  const userAdded = [
    ...foods.filter((f) => f.ownerId).map((row) => ({ kind: 'food' as const, row })),
    ...recipes.filter((r) => r.ownerId).map((row) => ({ kind: 'recipe' as const, row })),
  ].filter((x) => match(x.row.name)).sort((a, b) => b.row.createdAt.localeCompare(a.row.createdAt));

  const decide = async (kind: 'food' | 'recipe', row: CatalogFoodRow | CatalogRecipeRow, status: CatalogStatus) => {
    let note: string | undefined;
    if (kind === 'recipe' && status === 'approved') {
      const recipe = row as CatalogRecipeRow;
      const assessment = assessRecipeQuality(recipe);
      if (assessment.status !== 'eligible-for-planning') {
        const findings = assessment.findings.map((finding) => finding.message).join(' ');
        flash(`Cannot publish “${recipe.name}”: resolve all recipe quality findings first. ${findings}`);
        return;
      }
    }
    if (status === 'rejected') {
      const typed = window.prompt('Tell the user why (they will see this note):', row.reviewNote || '');
      if (typed === null) return;
      note = typed;
    }
    try {
      if (kind === 'recipe' && status === 'approved') {
        // Its own unpublished foods go live with it, or the recipe can't be priced for others.
        const r = row as CatalogRecipeRow;
        const deps = foods.filter((f) => f.ownerId === r.ownerId && f.status !== 'approved' && r.ingredients.some((i) => i.itemName === f.name));
        for (const f of deps) await review('food', f.id, 'approved');
        if (deps.length) flash(`Also published: ${deps.map((f) => f.name).join(', ')}.`);
      }
      await review(kind, row.id, status, note);
      if (!(kind === 'recipe' && status === 'approved')) {
        flash(status === 'approved' ? `Published “${row.name}”.` : status === 'rejected' ? `Sent back “${row.name}” with your note.` : `Unpublished “${row.name}”.`);
      }
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not update it.');
    }
  };

  const removeItem = async (kind: 'food' | 'recipe', row: CatalogFoodRow | CatalogRecipeRow) => {
    const ok = window.confirm(`Delete ${kind} “${row.name}” from the database catalogue?`);
    if (!ok) return;
    try {
      if (kind === 'food') await deleteFood(row.id);
      else await deleteRecipe(row.id);
      flash(`Deleted “${row.name}”.`);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not delete it.');
    }
  };

  const ReviewButtons: React.FC<{ kind: 'food' | 'recipe'; row: CatalogFoodRow | CatalogRecipeRow }> = ({ kind, row }) => {
    const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]';
    const canReject = row.status !== 'rejected' && row.status !== 'approved' && Boolean(row.ownerId) && row.ownerId !== uid;
    const recipeAssessment = kind === 'recipe' ? assessRecipeQuality(row as CatalogRecipeRow) : null;
    const canPublish = kind !== 'recipe' || recipeAssessment?.status === 'eligible-for-planning';
    return (
      <div className="flex flex-wrap gap-2">
        {row.status !== 'approved' && (
          <button type="button" disabled={!canPublish} title={!canPublish ? 'Resolve all recipe quality findings before publishing.' : undefined} className={`${btn} bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)] disabled:opacity-40 disabled:cursor-not-allowed`} onClick={() => void decide(kind, row, 'approved')}>
            <Check className="w-3.5 h-3.5" /> Publish
          </button>
        )}
        {canReject && (
          <button type="button" className={btn} onClick={() => void decide(kind, row, 'rejected')}><X className="w-3.5 h-3.5" /> Don’t publish</button>
        )}
        {row.status === 'approved' && (
          <button type="button" className={btn} onClick={() => void decide(kind, row, row.ownerId ? 'submitted' : 'private')}><EyeOff className="w-3.5 h-3.5" /> Unpublish</button>
        )}
        <button
          type="button"
          className={btn}
          onClick={() => {
            if (kind === 'food') { setTab('foods'); setEditFood(row as CatalogFoodRow); }
            else { setTab('recipes'); setEditRecipe(row as CatalogRecipeRow); }
          }}
        >
          <Pencil className="w-3.5 h-3.5" /> Edit
        </button>
        <button
          type="button"
          className={`${btn} border-[var(--ck-danger)] text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)]`}
          onClick={() => void removeItem(kind, row)}
        >
          <Trash2 className="w-3.5 h-3.5" /> Delete
        </button>
      </div>
    );
  };

  const ItemCard: React.FC<{ kind: 'food' | 'recipe'; row: CatalogFoodRow | CatalogRecipeRow }> = ({ kind, row }) => (
    <li className="ck-panel rounded-2xl p-4 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--ck-text-muted)]">{kind === 'food' ? 'Food' : 'Recipe'}</p>
          <h3 className="font-semibold">{row.name}</h3>
          <p className="text-xs text-[var(--ck-text-muted)]">Added by {who(row.ownerId)}{kind === 'recipe' && (row as CatalogRecipeRow).cuisine ? ` · ${(row as CatalogRecipeRow).cuisine}` : ''}</p>
        </div>
        <StatusBadge status={row.status} />
      </div>
      {kind === 'recipe' && <MealThumb src={(row as CatalogRecipeRow).imageUrl} />}
      {kind === 'recipe' && (() => {
        const assessment = assessRecipeQuality(row as CatalogRecipeRow);
        return assessment.findings.length > 0 ? (
          <div role="status" className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-panel)] p-3 text-xs space-y-1">
            <p className="font-semibold">Recipe quality: {assessment.status.replaceAll('-', ' ')} · {assessment.score}/100</p>
            {assessment.findings.map((finding, index) => (
              <p key={finding.code + index} className={finding.severity === 'blocker' ? 'text-[var(--ck-danger)]' : 'text-[var(--ck-text-muted)]'}>
                {finding.severity === 'blocker' ? 'Blocker: ' : 'Review: '}{finding.message}
              </p>
            ))}
          </div>
        ) : <p className="text-xs text-[var(--ck-text-muted)]">Recipe quality: eligible for planning · 100/100</p>;
      })()}
      {kind === 'food' ? (
        <p className="text-xs text-[var(--ck-text-muted)]">
          {(row as CatalogFoodRow).category} · sold by the {(row as CatalogFoodRow).defaultUnit}
          {(row as CatalogFoodRow).priceMin != null && ` · ₦${(row as CatalogFoodRow).priceMin!.toLocaleString()}–₦${((row as CatalogFoodRow).priceMax ?? 0).toLocaleString()}`}
          {' · '}groups: {(row as CatalogFoodRow).foodGroups.join(', ') || 'none'}
        </p>
      ) : (
        <details className="text-xs text-[var(--ck-text-muted)]">
          <summary className="cursor-pointer">
            {(row as CatalogRecipeRow).periods.join(' · ')} · feeds {(row as CatalogRecipeRow).baseServings} · {(row as CatalogRecipeRow).ingredients.length} ingredients — show
          </summary>
          <ul className="mt-2 space-y-0.5">
            {(row as CatalogRecipeRow).ingredients.map((i) => <li key={i.itemName}>{i.itemName}: {formatQtyUnit(i.baseQty, i.unit)}</li>)}
          </ul>
          <ol className="mt-2 list-decimal pl-4 space-y-0.5">
            {(row as CatalogRecipeRow).cookingSteps.map((s, n) => <li key={n}>{s}</li>)}
          </ol>
        </details>
      )}
      {row.reviewNote && <p className="text-xs"><strong>Your note:</strong> {row.reviewNote}</p>}
      <ReviewButtons kind={kind} row={row} />
    </li>
  );

  const tabBtn = (id: Tab, label: string, count?: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => { setTab(id); setEditFood(null); setEditRecipe(null); }}
      className={`px-4 py-2 rounded-xl text-sm font-semibold min-h-[44px] ${tab === id ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]' : 'bg-[var(--ck-surface)] border border-[var(--ck-border)]'}`}
    >
      {label}{count !== undefined && <span className="ml-1.5 opacity-80">({count})</span>}
    </button>
  );

  const publishedRecipesCount = recipes.filter((r) => r.status === 'approved').length;
  const listedRecipes = recipes.filter((r) => isVisibleInAdminCatalogTab(r, uid) && match(r.name));
  const overridden = new Set(recipes.filter((r) => r.status === 'approved').map((r) => r.name.toLowerCase()));
  const coreList = coreRecipes().filter((t) => match(t.name) && !overridden.has(t.name.toLowerCase()));
  const listedFoods = foods.filter((f) => isVisibleInAdminCatalogTab(f, uid) && match(f.name));
  const overriddenFoods = new Set(foods.filter((f) => f.status === 'approved').map((f) => f.name.toLowerCase()));
  const coreFoodList = coreFoods().filter((f) => match(f.name) && !overriddenFoods.has(f.name.toLowerCase()));

  return (
    <div className="space-y-6 max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--ck-text-muted)]">Admin</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">Food & recipe catalogue</h1>
          <p className="text-sm text-[var(--ck-text-muted)] mt-1">
            {foods.filter((f) => f.status === 'approved').length + coreFoodList.length} foods · {publishedRecipesCount + coreList.length} recipes · {submitted.length} waiting for review
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setTab('access'); setEditFood(null); setEditRecipe(null); }} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[40px]">
            <ShieldCheck className="w-4 h-4" /> Manage users & Admin access
          </button>
          <button type="button" onClick={() => void refresh()} className="px-3 py-2 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[40px]">Refresh</button>
        </div>
      </header>

      {message && <p role="status" className="rounded-xl bg-[var(--ck-surface)] border border-[var(--ck-border)] px-4 py-3 text-sm">{message}</p>}

      <div role="tablist" className="flex flex-wrap gap-2">
        {tabBtn('review', 'Waiting for review', submitted.length)}
        {tabBtn('users', 'All user additions', foods.filter((f) => f.ownerId).length + recipes.filter((r) => r.ownerId).length)}
        {tabBtn('recipes', 'Recipes')}
        {tabBtn('foods', 'Foods')}
        {tabBtn('access', 'User access', accessUsers.filter((u) => u.is_admin).length)}
      </div>

      {tab !== 'review' && !editFood && !editRecipe && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ck-text-muted)]" />
          <input className={`${inputCls} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name" aria-label="Search the catalogue" />
        </div>
      )}

      {tab === 'review' && (
        submitted.length === 0
          ? <p className="text-sm text-[var(--ck-text-muted)]">Nothing waiting. New requests from users will appear here.</p>
          : <ul className="space-y-3">{submitted.map((x) => <ItemCard key={`${x.kind}_${x.row.id}`} kind={x.kind} row={x.row} />)}</ul>
      )}

      {tab === 'users' && (
        userAdded.length === 0
          ? <p className="text-sm text-[var(--ck-text-muted)]">No user has added a food or recipe yet.</p>
          : <ul className="space-y-3">{userAdded.map((x) => <ItemCard key={`${x.kind}_${x.row.id}`} kind={x.kind} row={x.row} />)}</ul>
      )}

      {tab === 'access' && (
        <section className="space-y-3">
          <div className="ck-panel rounded-2xl p-4 space-y-1">
            <h2 className="font-semibold">Administrator access</h2>
            <p className="text-sm text-[var(--ck-text-muted)]">Grant or revoke Admin access for registered users. Changes are checked by the database; users cannot grant access to themselves.</p>
          </div>
          {accessLoading && <p className="text-sm text-[var(--ck-text-muted)]">Loading users…</p>}
          {accessError && <p role="alert" className="text-sm text-[var(--ck-danger)]">{accessError}</p>}
          {!accessLoading && accessUsers.length === 0 && !accessError && <p className="text-sm text-[var(--ck-text-muted)]">No registered profiles found.</p>}
          <ul className="space-y-2">
            {accessUsers.filter((u) => !q || `${u.full_name} ${u.email}`.toLowerCase().includes(q)).map((u) => (
              <li key={u.id} className="ck-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{u.full_name || 'Unnamed user'}</p>
                  <p className="text-sm text-[var(--ck-text-muted)] break-all">{u.email}</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-1">{u.is_admin ? 'Administrator' : 'Standard user'}</p>
                </div>
                <button type="button" disabled={u.id === uid} onClick={() => void changeAccess(u)}
                  className={`px-3 py-2 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[40px] disabled:opacity-50`}>
                  {u.id === uid ? 'Your account' : u.is_admin ? 'Remove Admin' : 'Make Admin'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'recipes' && (
        editRecipe ? (
          <div className="ck-panel rounded-3xl p-5 space-y-3">
            <h2 className="font-editorial text-xl font-bold">{editRecipe === 'new' ? 'Add a recipe' : `Edit ${editRecipe.name}`}</h2>
            {editRecipe !== 'new' && !editRecipe.id && (
              <p className="text-xs text-[var(--ck-text-muted)]">This is a built-in recipe. Publishing saves your version, which replaces it for everyone.</p>
            )}
            <RecipeForm
              admin
              key={editRecipe === 'new' ? 'new-recipe' : editRecipe.id || `core:${editRecipe.name}`}
              initial={editRecipe === 'new' ? null : editRecipe}
              actions={adminEditActions(editRecipe)}
              onCancel={() => setEditRecipe(null)}
              onSave={async (draft: RecipeDraft) => {
                if (draft.status === 'approved') {
                  const assessment = assessRecipeQuality(draft);
                  if (assessment.status !== 'eligible-for-planning') {
                    flash(`Cannot publish “${draft.name}”: resolve all recipe quality findings first. ${assessment.findings.map((finding) => finding.message).join(' ')}`);
                    return;
                  }
                }
                await saveRecipe(draft, editRecipe === 'new' || !editRecipe.id ? undefined : editRecipe.id);
                setEditRecipe(null);
                flash(`Saved “${draft.name}”.`);
              }}
            />
          </div>
        ) : (
          <section className="space-y-3">
            <button type="button" onClick={() => setEditRecipe('new')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]">
              <Plus className="w-4 h-4" /> Add a recipe
            </button>
            <ul className="grid sm:grid-cols-2 gap-3">
              {listedRecipes.map((r) => <ItemCard key={r.id} kind="recipe" row={r} />)}
              {coreList.map((t) => (
                <li key={t.id} className="ck-panel rounded-2xl p-4 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--ck-text-muted)]">Built-in recipe</p>
                  <h3 className="font-semibold">{t.name}</h3>
                  <MealThumb src={t.imagePath} />
                  <p className="text-xs text-[var(--ck-text-muted)]">{t.periods.join(' · ')} · {t.ingredients.length} ingredients</p>
                  {(() => {
                    const assessment = assessRecipeQuality(t);
                    return (
                      <div role="status" className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-panel)] p-3 text-xs space-y-1">
                        <p className="font-semibold">Recipe quality: {assessment.status.replaceAll('-', ' ')} · {assessment.score}/100</p>
                        {assessment.findings.map((finding, index) => (
                          <p key={finding.code + index} className={finding.severity === 'blocker' ? 'text-[var(--ck-danger)]' : 'text-[var(--ck-text-muted)]'}>
                            {finding.severity === 'blocker' ? 'Blocker: ' : 'Review: '}{finding.message}
                          </p>
                        ))}
                      </div>
                    );
                  })()}
                  <button type="button" onClick={() => setEditRecipe(coreAsRow(t))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]">
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      )}

      {tab === 'foods' && (
        editFood ? (
          <div className="ck-panel rounded-3xl p-5 space-y-3">
            <h2 className="font-editorial text-xl font-bold">{editFood === 'new' ? 'Add a food' : `Edit ${editFood.name}`}</h2>
            {editFood !== 'new' && !editFood.id && (
              <p className="text-xs text-[var(--ck-text-muted)]">This is a built-in core food. Publishing saves your version, which replaces it for everyone.</p>
            )}
            <FoodForm
              key={editFood === 'new' ? 'new-food' : editFood.id || `core:${editFood.name}`}
              initial={editFood === 'new' ? null : editFood}
              actions={adminEditActions(editFood)}
              onCancel={() => setEditFood(null)}
              onSave={async (draft: FoodDraft) => {
                await saveFood(draft, editFood === 'new' || !editFood.id ? undefined : editFood.id);
                setEditFood(null);
                flash(`Saved “${draft.name}”.`);
              }}
            />
          </div>
        ) : (
          <section className="space-y-3">
            <button type="button" onClick={() => setEditFood('new')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]">
              <Plus className="w-4 h-4" /> Add a food
            </button>
            <p className="text-xs text-[var(--ck-text-muted)]">Built-in core foods can be edited here to publish an override; update per-market prices on Store &amp; Price Admin.</p>
            <ul className="grid sm:grid-cols-2 gap-3">
              {listedFoods.map((f) => <ItemCard key={f.id} kind="food" row={f} />)}
              {coreFoodList.map((f) => (
                <li key={f.id} className="ck-panel rounded-2xl p-4 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--ck-text-muted)]">Built-in core food</p>
                  <h3 className="font-semibold">{f.name}</h3>
                  <p className="text-xs text-[var(--ck-text-muted)]">
                    {f.category} · sold by the {f.defaultUnit} · shelf life {f.shelfLifeDays}d
                  </p>
                  <button type="button" onClick={() => setEditFood(coreFoodAsRow(f))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]">
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      )}
    </div>
  );
};
