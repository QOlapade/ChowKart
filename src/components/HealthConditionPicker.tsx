import React from 'react';
import { HEALTH_CONDITIONS, HEALTH_DISCLAIMER, HEALTH_RULES } from '../lib/healthConditions';

interface HealthConditionPickerProps {
  value: string[];
  onChange: (next: string[]) => void;
  /** Say how to regenerate an existing plan (off in onboarding, where there is none yet). */
  showPlanNote?: boolean;
}

/** Optional: pick health conditions so plans leave out or cut back on foods that don't suit them. */
export const HealthConditionPicker: React.FC<HealthConditionPickerProps> = ({ value, onChange, showPlanNote = true }) => {
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((v) => v !== c) : [...value, c]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {HEALTH_CONDITIONS.map((c) => (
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
            {HEALTH_RULES[c].label}
          </button>
        ))}
      </div>
      <p className="text-xs text-[var(--ck-text-muted)]">
        Your plans leave out the clearest foods to avoid and cut back on the rest. {HEALTH_DISCLAIMER}{showPlanNote && ' Already have a plan? Open Meals and tap Regenerate Full Plan.'}
      </p>
    </div>
  );
};
