import React from 'react';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { figureError, parseFigure, type FigureLimits } from '../lib/figureInput.js';
import type { UseFigureInputResult } from '../hooks/useFigureInput.js';

type FigureInputProps = {
  id?: string;
  field: UseFigureInputResult;
  className: string;
  required?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  'aria-label'?: string;
};

/** Text input that shows a numeric keypad and a factual range error after blur. */
export const FigureInput: React.FC<FigureInputProps> = ({
  id,
  field,
  className,
  required,
  placeholder,
  autoFocus,
  'aria-label': ariaLabel,
}) => {
  const errorId = id ? `${id}-figure-error` : undefined;
  const show = Boolean(field.errorVisible);
  return (
    <>
      <input
        id={id}
        type="text"
        inputMode={field.integer ? 'numeric' : 'decimal'}
        pattern={field.integer ? '[0-9]*' : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={field.text}
        onChange={field.onChange}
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
