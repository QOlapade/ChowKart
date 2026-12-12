import React, { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { COMMON_ALLERGIES } from '../data/nigerianCatalog';

interface AllergyPickerProps {
  value: string[];
  onChange: (next: string[]) => void;
  size?: 'md' | 'sm';
}

const COMMON_IDS = new Set(COMMON_ALLERGIES.map((a) => a.id));

/**
 * Allergy chooser (SRS FR-05): tick common allergies or type any other one.
 * Typed allergies are matched against food names, local names and allergen
 * tags, so any meal containing them is left out of the plan.
 */
export const AllergyPicker: React.FC<AllergyPickerProps> = ({ value, onChange, size = 'md' }) => {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const chip =
    size === 'sm'
      ? 'px-2.5 py-1.5 rounded-lg text-xs font-medium min-h-[34px]'
      : 'px-3.5 py-2 rounded-xl text-xs font-semibold min-h-[40px]';
  const on = 'bg-[var(--ck-danger)] text-white border-[var(--ck-danger)]';
  const off = 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]';

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const custom = value.filter((v) => !COMMON_IDS.has(v));

  const addCustom = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (name.length < 3) {
      setError('Type at least 3 letters, e.g. "crab" or "sesame".');
      return;
    }
    if (name.length > 40) {
      setError('Keep it under 40 letters.');
      return;
    }
    const lower = name.toLowerCase();
    if (!value.some((v) => v.toLowerCase() === lower)) onChange([...value, lower]);
    setDraft('');
    setError(null);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        {COMMON_ALLERGIES.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={value.includes(a.id)}
            onClick={() => toggle(a.id)}
            className={`${chip} border transition-colors inline-flex items-center gap-1.5 ${value.includes(a.id) ? on : off}`}
          >
            {value.includes(a.id) && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
            {a.label}
          </button>
        ))}
        {custom.map((c) => (
          <span key={c} className={`${chip} border inline-flex items-center gap-1.5 capitalize ${on}`}>
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {c}
            <button
              type="button"
              onClick={() => onChange(value.filter((v) => v !== c))}
              aria-label={`Remove ${c} allergy`}
              className="-mr-1 p-0.5 rounded hover:bg-white/20"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
          maxLength={40}
          placeholder="Another allergy? e.g. crab, sesame, ugu"
          aria-label="Type another allergy"
          className="flex-1 min-w-0 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2 text-sm min-h-[40px]"
        />
        <button
          type="button"
          onClick={addCustom}
          className="inline-flex items-center gap-1 px-3.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>
      {error ? (
        <p className="text-[11px] text-[var(--ck-danger)]">{error}</p>
      ) : (
        <p className="text-[11px] text-[var(--ck-text-muted)]">
          We leave out every meal with a food whose name contains what you type.
        </p>
      )}
    </div>
  );
};
