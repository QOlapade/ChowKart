import React from 'react';
import { CHILD_AGE_OPTIONS } from '../lib/childAges';

/** One age picker per child. Ages set how much food each child gets; blank means an average portion. */
export const ChildAgesInput: React.FC<{
  count: number;
  ages: (number | null)[];
  onChange: (ages: (number | null)[]) => void;
  idPrefix: string;
}> = ({ count, ages, onChange, idPrefix }) => {
  if (count <= 0) return null;
  const setAge = (index: number, value: string) => {
    const next = Array.from({ length: count }, (_, i) => ages[i] ?? null);
    next[index] = value === '' ? null : Number(value);
    onChange(next);
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold mb-1">Children's ages</legend>
      <p className="text-xs text-[var(--ck-text-muted)]">
        Ages set how much food each child gets. Leave one blank for an average child's portion.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {Array.from({ length: count }, (_, i) => (
          <label key={i} htmlFor={`${idPrefix}-${i}`} className="block text-xs">
            <span className="block mb-1 text-[var(--ck-text-muted)]">Child {i + 1}</span>
            <select
              id={`${idPrefix}-${i}`}
              value={ages[i] ?? ''}
              onChange={(e) => setAge(i, e.target.value)}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2 text-sm min-h-[44px]"
            >
              <option value="">Age not set</option>
              {CHILD_AGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
