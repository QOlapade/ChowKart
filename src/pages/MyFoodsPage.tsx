import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChefHat, Pencil, Plus, Search, Send, ShoppingBasket, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { usePlan } from '../context/PlanContext';
import { FoodForm, RecipeForm, inputCls, type SaveAction } from '../components/CatalogForms';
import { CATALOG_STATUS_LABEL, type CatalogFoodRow, type CatalogRecipeRow, type CatalogStatus } from '../lib/catalog';
import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog';
import { formatQtyUnit } from '../lib/plannerEngine';

const USER_ACTIONS: SaveAction[] = [
  { label: 'Save for me', status: 'private', primary: true },
  { label: 'Save & ask to publish', status: 'submitted' },
];

export const StatusBadge: React.FC<{ status: CatalogStatus }> = ({ status }) => {
  const tone =
    status === 'approved'
      ? 'bg-[var(--ck-success,#1f7a4d)]/15 text-[var(--ck-success,#1f7a4d)]'
      : status === 'rejected'
        ? 'bg-[var(--ck-danger)]/10 text-[var(--ck-danger)]'
        : status === 'submitted'
          ? 'bg-[var(--ck-warning,#b7791f)]/15 text-[var(--ck-warning,#b7791f)]'
          : 'bg-[var(--ck-border)] text-[var(--ck-text-muted)]';
  return <span className={`text-[11px] font-bold uppercase tracking-wide px-2 py-1 rounded-lg ${tone}`}>{CATALOG_STATUS_LABEL[status]}</span>;
};

export const MyFoodsPage: React.FC = () => {
  const { user, isGuest } = useAuth();
  const { foods, recipes, saveFood, saveRecipe, deleteFood, deleteRecipe, version } = useCatalog();
  const { activePlan } = usePlan();
  const uid = user && !isGuest ? user.uid : null;

  const [tab, setTab] = useState<'recipes' | 'foods' | 'browse'>('recipes');
  const [editingRecipe, setEditingRecipe] = useState<CatalogRecipeRow | null | 'new'>(null);
  const [editingFood, setEditingFood] = useState<CatalogFoodRow | null | 'new'>(null);
  const [foodFromRecipe, setFoodFromRecipe] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const myRecipes = recipes.filter((r) => uid && r.ownerId === uid);
  const myFoods = foods.filter((f) => uid && f.ownerId === uid);

  const browse = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SAMPLE_MEAL_TEMPLATES.filter((t) => !q || t.name.toLowerCase().includes(q) || t.ingredients.some((i) => i.itemName.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- SAMPLE_MEAL_TEMPLATES changes with the catalogue version
  }, [query, version]);

  const flash = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(null), 4000);
  };

  if (!uid) {
    return (
      <div className="ck-panel rounded-3xl p-8 text-center space-y-3 max-w-lg mx-auto mt-6">
        <ChefHat className="w-10 h-10 mx-auto text-[var(--ck-primary)]" />
        <h1 className="font-editorial text-2xl font-bold">Add your own foods & recipes</h1>
        <p className="text-sm text-[var(--ck-text-muted)]">
          Create a free account to add the dishes you cook at home. They’ll show up in your meal plans and grocery lists.
        </p>
        <Link to="/register" className="inline-flex px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] items-center">
          Create account
        </Link>
      </div>
    );
  }

  const removeRecipe = async (r: CatalogRecipeRow) => {
    if (!window.confirm(`Delete “${r.name}”? Meals already in your plans stay as they are.`)) return;
    try {
      await deleteRecipe(r.id);
      flash('Recipe deleted.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not delete it.');
    }
  };
  const removeFood = async (f: CatalogFoodRow) => {
    const usedIn = myRecipes.filter((r) => r.ingredients.some((i) => i.itemName === f.name));
    const warn = usedIn.length ? ` It's used in ${usedIn.map((r) => r.name).join(', ')}.` : '';
    if (!window.confirm(`Delete “${f.name}”?${warn}`)) return;
    try {
      await deleteFood(f.id);
      flash('Food deleted.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not delete it.');
    }
  };
  /** A recipe can only be published with its foods, so they go to the admins with it. */
  const submitFoodsOf = async (ingredients: Array<{ itemName: string }>) => {
    const own = myFoods.filter((f) => f.status !== 'approved' && f.status !== 'submitted' && ingredients.some((i) => i.itemName === f.name));
    for (const f of own) {
      const { id: fid, ownerId: _fo, reviewNote: _fr, reviewedAt: _fa, createdAt: _fc, updatedAt: _fu, ...fd } = f;
      await saveFood({ ...fd, status: 'submitted' }, fid);
    }
  };

  const askToPublish = async (kind: 'food' | 'recipe', row: CatalogFoodRow | CatalogRecipeRow) => {
    try {
      if (kind === 'food') {
        const { id, ownerId: _o, reviewNote: _r, reviewedAt: _a, createdAt: _c, updatedAt: _u, ...draft } = row as CatalogFoodRow;
        await saveFood({ ...draft, status: 'submitted' }, id);
      } else {
        const { id, ownerId: _o, reviewNote: _r, reviewedAt: _a, createdAt: _c, updatedAt: _u, ...draft } = row as CatalogRecipeRow;
        await submitFoodsOf(draft.ingredients);
        await saveRecipe({ ...draft, status: 'submitted' }, id);
      }
      flash('Sent to the ChowKart team. Until it’s published, only you see it, and you can still use it.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not send it.');
    }
  };

  const tabBtn = (id: typeof tab, label: string, count?: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`px-4 py-2 rounded-xl text-sm font-semibold min-h-[44px] ${tab === id ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]' : 'bg-[var(--ck-surface)] border border-[var(--ck-border)]'}`}
    >
      {label}
      {count !== undefined && <span className="ml-1.5 opacity-80">({count})</span>}
    </button>
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--ck-text-muted)]">Your kitchen</p>
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">My foods & recipes</h1>
        <p className="text-sm text-[var(--ck-text-muted)] mt-2 max-w-2xl">
          Cook something we don’t have yet? Add it here. Your recipes go into your next meal plans and grocery lists
          straight away. Only you see them, unless you ask the ChowKart team to publish them for everyone.
        </p>
      </header>

      {message && <p role="status" className="rounded-xl bg-[var(--ck-surface)] border border-[var(--ck-border)] px-4 py-3 text-sm">{message}</p>}

      <div role="tablist" className="flex flex-wrap gap-2">
        {tabBtn('recipes', 'My recipes', myRecipes.length)}
        {tabBtn('foods', 'My foods', myFoods.length)}
        {tabBtn('browse', 'All recipes', SAMPLE_MEAL_TEMPLATES.length)}
      </div>

      {tab === 'recipes' && (
        <section className="space-y-4">
          {editingRecipe ? (
            <div className="ck-panel rounded-3xl p-5 space-y-3">
              <h2 className="font-editorial text-xl font-bold">{editingRecipe === 'new' ? 'Add a recipe' : `Edit ${editingRecipe.name}`}</h2>
              <RecipeForm
                key={editingRecipe === 'new' ? 'new-recipe' : editingRecipe.id}
                initial={editingRecipe === 'new' ? null : editingRecipe}
                marketId={activePlan?.marketId}
                actions={USER_ACTIONS}
                onAddFood={(name) => setFoodFromRecipe(name)}
                onCancel={() => setEditingRecipe(null)}
                onSave={async (draft) => {
                  if (draft.status === 'submitted') await submitFoodsOf(draft.ingredients);
                  await saveRecipe(draft, editingRecipe === 'new' ? undefined : editingRecipe.id);
                  setEditingRecipe(null);
                  flash(draft.status === 'submitted'
                    ? 'Saved and sent to the ChowKart team. You can use it in your plans now.'
                    : 'Saved. It will be used when you make your next meal plan, or swap it in on the Meals page.');
                }}
              />
            </div>
          ) : (
            <button type="button" onClick={() => setEditingRecipe('new')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]">
              <Plus className="w-4 h-4" /> Add a recipe
            </button>
          )}

          {myRecipes.length === 0 && !editingRecipe && (
            <p className="text-sm text-[var(--ck-text-muted)]">You haven’t added any recipes yet.</p>
          )}
          <ul className="space-y-3">
            {myRecipes.map((r) => (
              <li key={r.id} className="ck-panel rounded-2xl p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{r.name}</h3>
                    <p className="text-xs text-[var(--ck-text-muted)]">
                      {r.periods.join(' · ')} · feeds {r.baseServings} · {r.ingredients.length} ingredients · <span className="capitalize">{r.budgetTier}</span>
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                {r.reviewNote && <p className="text-sm rounded-xl bg-[var(--ck-bg)] px-3 py-2"><strong>Note from the team:</strong> {r.reviewNote}</p>}
                <RowActions
                  status={r.status}
                  onEdit={() => setEditingRecipe(r)}
                  onPublish={() => void askToPublish('recipe', r)}
                  onDelete={() => void removeRecipe(r)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'foods' && (
        <section className="space-y-4">
          {editingFood ? (
            <div className="ck-panel rounded-3xl p-5 space-y-3">
              <h2 className="font-editorial text-xl font-bold">{editingFood === 'new' ? 'Add a food' : `Edit ${editingFood.name}`}</h2>
              <FoodForm
                key={editingFood === 'new' ? 'new-food' : editingFood.id}
                initial={editingFood === 'new' ? null : editingFood}
                actions={USER_ACTIONS}
                onCancel={() => setEditingFood(null)}
                onSave={async (draft) => {
                  await saveFood(draft, editingFood === 'new' ? undefined : editingFood.id);
                  setEditingFood(null);
                  flash('Food saved. You can now use it in recipes, your grocery list and kitchen stock.');
                }}
              />
            </div>
          ) : (
            <button type="button" onClick={() => setEditingFood('new')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]">
              <Plus className="w-4 h-4" /> Add a food
            </button>
          )}
          {myFoods.length === 0 && !editingFood && (
            <p className="text-sm text-[var(--ck-text-muted)]">You haven’t added any foods yet. Most Nigerian foods are already listed; check “All recipes” or start typing in a recipe.</p>
          )}
          <ul className="space-y-3">
            {myFoods.map((f) => (
              <li key={f.id} className="ck-panel rounded-2xl p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{f.name}</h3>
                    <p className="text-xs text-[var(--ck-text-muted)]">
                      {f.category} · sold by the {f.defaultUnit}
                      {f.priceMin != null && ` · ₦${f.priceMin.toLocaleString()}–₦${(f.priceMax ?? f.priceMin).toLocaleString()}`}
                    </p>
                  </div>
                  <StatusBadge status={f.status} />
                </div>
                {f.reviewNote && <p className="text-sm rounded-xl bg-[var(--ck-bg)] px-3 py-2"><strong>Note from the team:</strong> {f.reviewNote}</p>}
                <RowActions
                  status={f.status}
                  onEdit={() => setEditingFood(f)}
                  onPublish={() => void askToPublish('food', f)}
                  onDelete={() => void removeFood(f)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'browse' && (
        <section className="space-y-3">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ck-text-muted)]" />
            <input className={`${inputCls} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search recipes or ingredients (e.g. ogbono)" aria-label="Search recipes" />
          </div>
          <ul className="grid sm:grid-cols-2 gap-3">
            {browse.map((t) => (
              <li key={t.id} className="ck-panel rounded-2xl p-4">
                <details>
                  <summary className="cursor-pointer list-none">
                    <span className="font-semibold flex items-center gap-2"><BookOpen className="w-4 h-4 shrink-0 text-[var(--ck-primary)]" />{t.name}</span>
                    <span className="text-xs text-[var(--ck-text-muted)] block mt-1">
                      {t.periods.join(' · ')} · <span className="capitalize">{t.budgetTier}</span>
                      {t.prepMinutes ? ` · ${t.prepMinutes} min` : ''}
                    </span>
                  </summary>
                  <p className="text-xs font-semibold mt-3 mb-1">For {t.baseServings === 1 ? 'one person' : `${t.baseServings} people`}:</p>
                  <ul className="text-xs text-[var(--ck-text-muted)] space-y-0.5">
                    {t.ingredients.map((i) => <li key={i.itemName}>{i.itemName}: {formatQtyUnit(i.baseQty, i.unit)}</li>)}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
          {browse.length === 0 && (
            <p className="text-sm text-[var(--ck-text-muted)]">
              Nothing matches. <button type="button" className="underline font-semibold text-[var(--ck-primary)]" onClick={() => { setTab('recipes'); setEditingRecipe('new'); }}>Add it as your own recipe</button>.
            </p>
          )}
        </section>
      )}

      {foodFromRecipe !== null && (
        <div role="dialog" aria-modal="true" aria-label="Add a food" className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[var(--ck-bg)] w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold flex items-center gap-2"><ShoppingBasket className="w-5 h-5" /> Add a food</h2>
              <button type="button" aria-label="Close" onClick={() => setFoodFromRecipe(null)} className="w-10 h-10 flex items-center justify-center"><X className="w-5 h-5" /></button>
            </div>
            <FoodForm
              defaultName={foodFromRecipe}
              actions={[{ label: 'Save food', status: 'private', primary: true }]}
              onCancel={() => setFoodFromRecipe(null)}
              onSave={async (draft) => {
                await saveFood(draft);
                setFoodFromRecipe(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

const RowActions: React.FC<{ status: CatalogStatus; onEdit: () => void; onPublish: () => void; onDelete: () => void }> = ({
  status, onEdit, onPublish, onDelete,
}) => {
  if (status === 'approved') {
    return <p className="text-xs text-[var(--ck-text-muted)]">Published for everyone. Thank you! Ask the team if it needs a change.</p>;
  }
  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]';
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn} onClick={onEdit}><Pencil className="w-3.5 h-3.5" /> Edit</button>
      {status !== 'submitted' && (
        <button type="button" className={btn} onClick={onPublish}><Send className="w-3.5 h-3.5" /> Ask to publish</button>
      )}
      <button type="button" className={`${btn} text-[var(--ck-danger)]`} onClick={onDelete}><Trash2 className="w-3.5 h-3.5" /> Delete</button>
    </div>
  );
};
