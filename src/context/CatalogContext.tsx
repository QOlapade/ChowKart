import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { fromRow, supabase, toRow } from '../lib/supabase';
import { createAccountGuard } from '../lib/accountScope';
import {
  applyCatalog,
  catalogVersion,
  type CatalogFoodRow,
  type CatalogRecipeRow,
  type CatalogStatus,
} from '../lib/catalog';

const CACHE_KEY = 'chowkart_catalog_v1';
const READ_ONLY = ['id', 'ownerId', 'reviewedAt', 'createdAt', 'updatedAt'];

export type FoodDraft = Omit<CatalogFoodRow, 'id' | 'ownerId' | 'reviewNote' | 'reviewedAt' | 'createdAt' | 'updatedAt'>;
export type RecipeDraft = Omit<CatalogRecipeRow, 'id' | 'ownerId' | 'reviewNote' | 'reviewedAt' | 'createdAt' | 'updatedAt'>;

interface CatalogContextValue {
  /** Changes whenever the catalogue changes; put it in hook dependencies. */
  version: number;
  loading: boolean;
  /** Every database food/recipe this person can see (published + their own; everything for admins). */
  foods: CatalogFoodRow[];
  recipes: CatalogRecipeRow[];
  refresh: () => Promise<void>;
  /** Resolves once the latest load has finished and its recipes are in the shared lists. */
  whenLoaded: () => Promise<void>;
  saveFood: (draft: FoodDraft, id?: string) => Promise<CatalogFoodRow>;
  saveRecipe: (draft: RecipeDraft, id?: string) => Promise<CatalogRecipeRow>;
  deleteFood: (id: string) => Promise<void>;
  deleteRecipe: (id: string) => Promise<void>;
  /** Admins: publish / reject / unpublish, with an optional note for the owner. */
  review: (kind: 'food' | 'recipe', id: string, status: CatalogStatus, note?: string) => Promise<void>;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

function friendly(error: { message: string; code?: string } | null, what: string): void {
  if (!error) return;
  console.error(`Catalogue ${what} failed`, error.code || '', error.message);
  if (error.code === '23505') throw new Error('That name is already used. Pick a different name.');
  if (error.code === '42501') throw new Error(error.message || 'You are not allowed to do that.');
  if (error.code === '23514') throw new Error('Some details are missing or out of range. Check the form and try again.');
  throw new Error(error.message || `Could not ${what}.`);
}

/** What a person may use in their own plans: published items and their own (not rejected) ones. */
function usableFor<T extends { status: CatalogStatus; ownerId: string | null }>(rows: T[], uid: string | null): T[] {
  return rows.filter((r) => r.status === 'approved' || (uid && r.ownerId === uid && r.status !== 'rejected'));
}

function readCache(): { foods: CatalogFoodRow[]; recipes: CatalogRecipeRow[] } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const CatalogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, isAdmin } = useAuth();
  const uid = user && !isGuest ? user.uid : null;
  const catalogGuardRef = useRef(createAccountGuard(uid));
  // Start from the copy saved on this device, so plans work offline and on first paint.
  const [cached] = useState(() => {
    const c = readCache();
    if (c) applyCatalog(c.foods, c.recipes);
    return c;
  });
  const [foods, setFoods] = useState<CatalogFoodRow[]>(cached?.foods ?? []);
  const [recipes, setRecipes] = useState<CatalogRecipeRow[]>(cached?.recipes ?? []);
  const [version, setVersion] = useState(catalogVersion());
  const [loading, setLoading] = useState(true);

  // Immediately strip any previous account's private/unapproved items on account change.
  useEffect(() => {
    if (catalogGuardRef.current.currentScope() !== uid) {
      catalogGuardRef.current.setScope(uid);
      setFoods((prev) => prev.filter((r) => r.status === 'approved'));
      setRecipes((prev) => prev.filter((r) => r.status === 'approved'));
    }
  }, [uid]);

  // Keep the shared food/recipe lists in step with what this person may use.
  useEffect(() => {
    applyCatalog(usableFor(foods, uid), usableFor(recipes, uid));
    setVersion(catalogVersion());
  }, [foods, recipes, uid]);

  const refresh = useCallback(async () => {
    if (catalogGuardRef.current.currentScope() !== uid) {
      catalogGuardRef.current.setScope(uid);
    }
    const ticket = catalogGuardRef.current.beginLoad(uid);
    setLoading(true);
    try {
      const [f, r] = await Promise.all([
        supabase.from('catalog_foods').select('*').order('name'),
        supabase.from('catalog_recipes').select('*').order('name'),
      ]);
      if (!catalogGuardRef.current.isLatestLoad(ticket)) return;
      if (f.error || r.error) throw f.error || r.error;
      const nextFoods = (f.data || []).map((row) => fromRow<CatalogFoodRow>(row));
      const nextRecipes = (r.data || []).map((row) => fromRow<CatalogRecipeRow>(row));
      applyCatalog(usableFor(nextFoods, uid), usableFor(nextRecipes, uid));
      setFoods(nextFoods);
      setRecipes(nextRecipes);
      try {
        // Only cache what everyone may see plus this person's own, never other users' items an admin can see.
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          foods: usableFor(nextFoods, uid),
          recipes: usableFor(nextRecipes, uid),
        }));
      } catch {
        /* storage full or blocked: the catalogue still works for this visit */
      }
    } catch (e) {
      if (catalogGuardRef.current.isLatestLoad(ticket)) {
        console.error('Could not load the food catalogue; using the saved copy.', e);
      }
    } finally {
      if (catalogGuardRef.current.isLatestLoad(ticket)) {
        setLoading(false);
      }
    }
  }, [uid]);

  const loadRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    loadRef.current = refresh();
  }, [refresh, isAdmin]);
  const whenLoaded = useCallback(() => loadRef.current, []);

  const saveFood = useCallback(async (draft: FoodDraft, id?: string) => {
    if (!uid) throw new Error('Sign in to add your own foods.');
    const ticket = catalogGuardRef.current.captureAccount();
    const row = toRow({ ...draft, name: draft.name.trim() }, READ_ONLY);
    const res = id
      ? await supabase.from('catalog_foods').update(row).eq('id', id).select().single()
      : await supabase.from('catalog_foods').insert(row).select().single();
    friendly(res.error, 'save the food');
    if (!res.data) throw new Error('Could not save the food: no matching record was updated.');
    const saved = fromRow<CatalogFoodRow>(res.data as Record<string, unknown>);
    if (catalogGuardRef.current.isSameAccount(ticket)) {
      setFoods((prev) => [...prev.filter((x) => x.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
    }
    return saved;
  }, [uid]);

  const saveRecipe = useCallback(async (draft: RecipeDraft, id?: string) => {
    if (!uid) throw new Error('Sign in to add your own recipes.');
    const ticket = catalogGuardRef.current.captureAccount();
    const row = toRow({ ...draft, name: draft.name.trim() }, READ_ONLY);
    const res = id
      ? await supabase.from('catalog_recipes').update(row).eq('id', id).select().single()
      : await supabase.from('catalog_recipes').insert(row).select().single();
    friendly(res.error, 'save the recipe');
    if (!res.data) throw new Error('Could not save the recipe: no matching record was updated.');
    const saved = fromRow<CatalogRecipeRow>(res.data as Record<string, unknown>);
    if (catalogGuardRef.current.isSameAccount(ticket)) {
      setRecipes((prev) => [...prev.filter((x) => x.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
    }
    return saved;
  }, [uid]);

  const deleteFood = useCallback(async (id: string) => {
    const ticket = catalogGuardRef.current.captureAccount();
    const { data, error } = await supabase.from('catalog_foods').delete().eq('id', id).select('id');
    friendly(error, 'delete the food');
    if (!data || data.length === 0) {
      throw new Error('Could not delete the food: it may already be published or removed.');
    }
    if (catalogGuardRef.current.isSameAccount(ticket)) {
      setFoods((prev) => prev.filter((x) => x.id !== id));
    }
  }, []);

  const deleteRecipe = useCallback(async (id: string) => {
    const ticket = catalogGuardRef.current.captureAccount();
    const { data, error } = await supabase.from('catalog_recipes').delete().eq('id', id).select('id');
    friendly(error, 'delete the recipe');
    if (!data || data.length === 0) {
      throw new Error('Could not delete the recipe: it may already be published or removed.');
    }
    if (catalogGuardRef.current.isSameAccount(ticket)) {
      setRecipes((prev) => prev.filter((x) => x.id !== id));
    }
  }, []);

  const review = useCallback(async (kind: 'food' | 'recipe', id: string, status: CatalogStatus, note?: string) => {
    const ticket = catalogGuardRef.current.captureAccount();
    const table = kind === 'food' ? 'catalog_foods' : 'catalog_recipes';
    const patch: Record<string, unknown> = { status };
    if (note !== undefined) patch.review_note = note.trim() || null;
    const res = await supabase.from(table).update(patch).eq('id', id).select().single();
    friendly(res.error, status === 'approved' ? 'publish it' : 'update it');
    if (!res.data) throw new Error('Could not update this item: no matching record was found.');
    if (!catalogGuardRef.current.isSameAccount(ticket)) return;
    if (kind === 'food') {
      const saved = fromRow<CatalogFoodRow>(res.data as Record<string, unknown>);
      setFoods((prev) => prev.map((x) => (x.id === id ? saved : x)));
    } else {
      const saved = fromRow<CatalogRecipeRow>(res.data as Record<string, unknown>);
      setRecipes((prev) => prev.map((x) => (x.id === id ? saved : x)));
    }
  }, []);

  const value = useMemo(
    () => ({ version, loading, foods, recipes, refresh, whenLoaded, saveFood, saveRecipe, deleteFood, deleteRecipe, review }),
    [version, loading, foods, recipes, refresh, whenLoaded, saveFood, saveRecipe, deleteFood, deleteRecipe, review]
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
};

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside CatalogProvider');
  return ctx;
}
