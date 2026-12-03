import type { CatalogFoodRow, CatalogStatus } from './catalog.js';
import type { DietType } from '../types/chowkart';

/** Matches `cardinality(supported_units) <= 12` in `public.catalog_foods`. */
export const MAX_SUPPORTED_UNITS = 12;

/** Matches `char_length(notes) <= 500` in `public.catalog_foods` / `catalog_recipes`. */
export const MAX_CATALOG_NOTES_LENGTH = 500;

/**
 * Sanitize a live decimal text input while preserving intermediate states
 * like "", "0", "0.", ".", "1.", "1.0", "0.25", "1.05".
 * Strips non-digit characters and drops any second decimal point.
 */
export function sanitizeDecimalInput(raw: string): string {
  let out = '';
  let seenDot = false;
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !seenDot) {
      out += '.';
      seenDot = true;
    }
  }
  return out;
}

/** Parse a sanitized decimal string into a positive finite number, or 0 when blank / incomplete. */
export function parseDecimalQty(text: string): number {
  const trimmed = text.trim();
  if (!trimmed || trimmed === '.') return 0;
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Build `defaultUnit`, `supportedUnits`, and `unitMultipliers` for a food save
 * without wiping existing alternative units or conversion multipliers on edit.
 */
export function buildFoodUnits(
  defaultUnitInput: string,
  initial?: Pick<CatalogFoodRow, 'defaultUnit' | 'supportedUnits' | 'unitMultipliers'> | null
): {
  defaultUnit: string;
  supportedUnits: string[];
  unitMultipliers: Record<string, number>;
} {
  const defaultUnit = defaultUnitInput.trim() || 'pieces';
  const existingUnits = (initial?.supportedUnits ?? [])
    .map((u) => u.trim())
    .filter(Boolean);

  const orderedCandidates = existingUnits.includes(defaultUnit)
    ? existingUnits
    : [defaultUnit, ...existingUnits];

  const seen = new Set<string>();
  const supportedUnits: string[] = [];
  for (const u of orderedCandidates) {
    if (seen.has(u)) continue;
    seen.add(u);
    supportedUnits.push(u);
    if (supportedUnits.length >= MAX_SUPPORTED_UNITS) break;
  }
  if (supportedUnits.length === 0) {
    supportedUnits.push(defaultUnit);
  }

  const rawMultipliers = initial?.unitMultipliers ?? {};
  const existingDefaultScale =
    initial &&
    defaultUnit !== initial.defaultUnit &&
    typeof rawMultipliers[defaultUnit] === 'number' &&
    Number.isFinite(rawMultipliers[defaultUnit]) &&
    rawMultipliers[defaultUnit] > 0
      ? rawMultipliers[defaultUnit]
      : null;

  const unitMultipliers: Record<string, number> = {};
  for (const u of supportedUnits) {
    const val = rawMultipliers[u];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      unitMultipliers[u] =
        existingDefaultScale !== null
          ? Math.round((val / existingDefaultScale) * 10000) / 10000
          : val;
    }
  }
  unitMultipliers[defaultUnit] = 1;

  return { defaultUnit, supportedUnits, unitMultipliers };
}

/** Preserve non-kind dietary exclusions (e.g., `halal`) when editing an existing food. */
export function buildFoodDietaryExclusion(
  kindExcludes: DietType[],
  initialExcludes?: DietType[] | null
): DietType[] {
  const next = [...kindExcludes];
  if (initialExcludes?.includes('halal') && !next.includes('halal')) {
    next.push('halal');
  }
  return next;
}

/** Parse comma-separated dislike tags into unique, trimmed, lowercase strings. */
export function parseDislikeTags(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const tag = part.trim().toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

/** Normalize optional catalog notes within the DB 500-character limit. */
export function sanitizeCatalogNotes(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_CATALOG_NOTES_LENGTH);
}

/**
 * Determine whether a catalog row belongs in the Admin Catalogue management tabs
 * (Foods / Recipes): includes published items, ChowKart-owned rows (even if
 * unpublished), and the signed-in admin's own private drafts.
 */
export function isVisibleInAdminCatalogTab(
  row: { status: CatalogStatus; ownerId: string | null },
  adminUid: string | null
): boolean {
  return (
    row.status === 'approved' ||
    row.ownerId === null ||
    Boolean(adminUid && row.ownerId === adminUid && row.status === 'private')
  );
}
