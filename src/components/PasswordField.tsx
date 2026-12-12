import React, { useId, useState } from 'react';
import { Check, Circle, Eye, EyeOff, Lock } from 'lucide-react';
import { passwordChecks } from '../lib/authHelpers';

interface PasswordFieldProps {
  id: string;
  label: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  placeholder?: string;
  /** Show the live rule checklist under the field (sign-up and reset). */
  showChecklist?: boolean;
  /** Extra content on the label row, such as a "Forgot password?" button. */
  labelAside?: React.ReactNode;
  required?: boolean;
}

/** Password input with a show/hide toggle and an optional live checklist of the rule. */
export const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  showChecklist = false,
  labelAside,
  required = true,
}) => {
  const [visible, setVisible] = useState(false);
  const checklistId = useId();
  const checks = passwordChecks(value);

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="text-xs font-semibold">
          {label}
        </label>
        {labelAside}
      </div>
      <div className="relative">
        <Lock
          className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required={required}
          minLength={autoComplete === 'new-password' ? 8 : undefined}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-describedby={showChecklist ? checklistId : undefined}
          className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-10 pr-12 py-2.5 text-sm min-h-[46px]"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--ck-text-muted)] hover:text-[var(--ck-text)]"
        >
          {visible ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>
      {showChecklist && (
        <ul id={checklistId} className="mt-2 space-y-1" aria-live="polite">
          {checks.map((c) => (
            <li
              key={c.id}
              className={`flex items-center gap-1.5 text-xs ${
                c.met ? 'text-[var(--ck-primary)] font-medium' : 'text-[var(--ck-text-muted)]'
              }`}
            >
              {c.met ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Circle className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {c.label}
              <span className="sr-only">{c.met ? ' (done)' : ' (not yet)'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
