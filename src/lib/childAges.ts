/** Children's ages for portion sizes (see childPortion in plannerEngine). */

export const MAX_CHILD_AGE = 17;

/** Age choices for a child, in years. */
export const CHILD_AGE_OPTIONS: { value: number; label: string }[] = Array.from({ length: MAX_CHILD_AGE + 1 }, (_, age) => ({
  value: age,
  label: age === 0 ? 'Under 1' : age === 1 ? '1 year' : `${age} years`,
}));

/**
 * The ages to save for `count` children: whole years from 0 to 17. Unset ages are
 * left out (those children get an average portion) and extra ages are dropped.
 */
export function normalizeChildAges(ages: readonly unknown[] | null | undefined, count: number): number[] {
  const out: number[] = [];
  for (const a of (ages || []).slice(0, Math.max(0, count))) {
    if (a === null || a === undefined || a === '') continue;
    const n = typeof a === 'number' ? a : Number(a);
    if (!Number.isFinite(n)) continue;
    out.push(Math.min(MAX_CHILD_AGE, Math.max(0, Math.round(n))));
  }
  return out;
}

/** True when the database doesn't have the household_child_ages column yet. */
export function isMissingChildAgesColumn(err: { message?: string } | null | undefined): boolean {
  const msg = err?.message || '';
  return /household_child_ages/.test(msg) && /column|schema cache/i.test(msg);
}
