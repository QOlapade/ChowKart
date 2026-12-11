import React, { useLayoutEffect, useRef } from 'react';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { figureError, groupThousands, parseFigure, type FigureLimits } from '../lib/figureInput.js';
import type { UseFigureInputResult } from '../hooks/useFigureInput.js';

type FigureInputProps = {
  id?: string;
  field: UseFigureInputResult;
  className: string;
  required?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  /** Show thousands separators while typing (budget fields). The stored text stays plain digits. */
  grouped?: boolean;
  'aria-label'?: string;
};

const digitsBefore = (s: string, caret: number) => s.slice(0, caret).replace(/[^\d-]/g, '').length;
const caretAfterDigits = (s: string, n: number) => {
  let i = 0;
  while (i < s.length && n > 0) {
    if (/[\d-]/.test(s[i])) n--;
    i++;
  }
  return i;
};

/** Text input that shows a numeric keypad and a factual range error after blur. */
export const FigureInput: React.FC<FigureInputProps> = ({
  id,
  field,
  className,
  required,
  placeholder,
  autoFocus,
  grouped,
  'aria-label': ariaLabel,
}) => {
  const ref = useRef<HTMLInputElement>(null);
  const caretDigits = useRef<number | null>(null);
  const display = grouped ? groupThousands(field.text) : field.text;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!grouped || !el || caretDigits.current === null) return;
    const pos = caretAfterDigits(el.value, caretDigits.current);
    caretDigits.current = null;
    el.setSelectionRange(pos, pos);
  });
  const errorId = id ? `${id}-figure-error` : undefined;
  const show = Boolean(field.errorVisible);
  return (
    <>
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode={field.integer ? 'numeric' : 'decimal'}
        pattern={field.integer && !grouped ? '[0-9]*' : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={display}
        onChange={(e) => {
          if (grouped) {
            caretDigits.current = digitsBefore(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }
          field.onChange(e);
        }}
        onBlur={field.onBlur}
        placeholder={placeholder}
        required={required}
        aria-label={ariaLabel}
        aria-invalid={show}
        aria-describedby={show && errorId ? errorId : undefined}
        className={className}
      />
      {show ? (
        <p id={errorId} role="alert" className="text-[11px] font-medium text-[var(--ck-danger)] mt-1">
          {field.errorVisible}
        </p>
      ) : null}
    </>
  );
};


/** Local figure field that writes the parsed value only on blur when valid. */
export const BlurCommitFigureInput: React.FC<{
  id?: string;
  initial: number | string;
  limits: FigureLimits;
  noun: string;
  className: string;
  placeholder?: string;
  'aria-label'?: string;
  onCommit: (value: number | null) => void;
}> = ({ initial, limits, noun, onCommit, ...rest }) => {
  const field = useFigureInput({ initial, ...limits, noun });
  return (
    <FigureInput
      {...rest}
      field={{
        ...field,
        onBlur: () => {
          field.onBlur();
          if (figureError(field.text, limits, noun) === null) {
            onCommit(parseFigure(field.text));
          }
        },
      }}
    />
  );
};
