import React, { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { COMMON_DISLIKES } from '../data/nigerianCatalog';

interface DislikePickerProps {
  value: string[];
  onChange: (next: string[]) => void;
  size?: 'md' | 'sm';
  /** Common foods to leave off because they are already picked elsewhere (e.g. as allergies). */
  hideIds?: string[];
}

const COMMON_IDS = new Set(COMMON_DISLIKES.map((d) => d.id));

/**
 * Dislike chooser: pick common foods to avoid or type any custom food name.
 * Custom dislikes are enforced across the planner, meal swaps, and Chowie.
 */
export const DislikePicker: React.FC<DislikePickerProps> = ({ value, onChange, size = 'md', hideIds = [] }) => {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const chip =
    size === 'sm'
      ? 'px-2.5 py-1.5 rounded-lg text-xs font-medium min-h-[34px]'
      : 'px-3.5 py-2 rounded-xl text-xs font-semibold min-h-[40px]';
  const on = 'bg-[var(--ck-accent)] text-white border-[var(--ck-accent)]';
  const off = 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]';

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const custom = value.filter((v) => !COMMON_IDS.has(v));

  const addCustom = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (name.length < 2) {
      setError('Type at least 2 letters, e.g. "yam" or "ewedu".');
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
        {COMMON_DISLIKES.filter((d) => !hideIds.includes(d.id) || value.includes(d.id)).map((d) => (
          <button
            key={d.id}
            type="button"
            aria-pressed={value.includes(d.id)}
            onClick={() => toggle(d.id)}
            className={`${chip} border transition-colors inline-flex items-center gap-1.5 ${value.includes(d.id) ? on : off}`}
          >
            {value.includes(d.id) && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
            {d.label}
          </button>
        ))}
        {custom.map((c) => (
          <span key={c} className={`${chip} border inline-flex items-center gap-1.5 capitalize ${on}`}>
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {c}
            <button
              type="button"
              onClick={() => onChange(value.filter((v) => v !== c))}
              aria-label={`Remove ${c} dislike`}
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
          placeholder="Another food you dislike? e.g. ewedu, pap, plantain"
          aria-label="Type another food you dislike"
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
      {error && <p className="text-[11px] text-[var(--ck-danger)]">{error}</p>}
    </div>
  );
};
