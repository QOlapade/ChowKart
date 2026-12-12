import React from 'react';
import { HOME_CUISINES } from '../lib/cuisines';

interface HomeCuisinePickerProps {
  value: string[];
  include: boolean;
  onChange: (next: string[]) => void;
  onIncludeChange: (next: boolean) => void;
  /** Say how to regenerate an existing plan (off in onboarding, where there is none yet). */
  showPlanNote?: boolean;
}

/** Optional: pick the home cuisines you grew up with, and choose whether the meal plan should use them. */
export const HomeCuisinePicker: React.FC<HomeCuisinePickerProps> = ({ value, include, onChange, onIncludeChange, showPlanNote = true }) => {
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((v) => v !== c) : [...value, c]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {HOME_CUISINES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={value.includes(c)}
            onClick={() => toggle(c)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold min-h-[40px] border transition-colors ${
              value.includes(c)
                ? 'bg-[var(--ck-accent)] text-white border-[var(--ck-accent)]'
                : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
        <input
          type="checkbox"
          checked={include}
          disabled={value.length === 0}
          onChange={(e) => onIncludeChange(e.target.checked)}
          className="mt-0.5 w-4 h-4"
        />
        <span className={value.length === 0 ? 'text-[var(--ck-text-muted)]' : ''}>
          Include these in my meal plan
          <span className="block text-[var(--ck-text-muted)]">
            Your plans use these dishes plus general Nigerian meals, and leave out other home cuisines unless the budget cannot be met.{showPlanNote && ' Already have a plan? Open Meals and tap Regenerate Full Plan — clearing the grocery list only rebuilds the list from the meals you already have.'}
          </span>
        </span>
      </label>
    </div>
  );
};
