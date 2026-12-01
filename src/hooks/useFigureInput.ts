import { useCallback, useState } from 'react';
import {
  filterFigureText,
  figureError,
  parseFigure,
  type FigureLimits,
} from '../lib/figureInput.js';

export type UseFigureInputOptions = FigureLimits & {
  noun: string;
  initial?: number | string;
};

export type UseFigureInputResult = {
  text: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  /** Show the validation message even if the field has not been blurred. */
  revealError: () => void;
  /** Reveal any error and return whether the current text may be submitted. */
  submit: () => boolean;
  reset: (next?: number | string) => void;
  error: string | null;
  errorVisible: string | null;
  isValid: boolean;
  /** Parsed number when the current text is valid; otherwise null. */
  value: number | null;
  /** Last valid parsed number, kept so previews do not jump while the field is mid-edit. */
  lastValid: number | null;
  integer: boolean;
};

export function useFigureInput(options: UseFigureInputOptions): UseFigureInputResult {
  const { noun, initial = '', min, max, integer = true, currency, optional } = options;
  const limits: FigureLimits = { min, max, integer, currency, optional };

  const initialText = initial === '' || initial === undefined || initial === null ? '' : String(initial);
  const initialParsed = figureError(initialText, limits, noun) === null ? parseFigure(initialText) : null;

  const [text, setText] = useState(initialText);
  const [showError, setShowError] = useState(false);
  const [lastValid, setLastValid] = useState<number | null>(initialParsed);

  const error = figureError(text, limits, noun);
  const isValid = error === null;
  const value = isValid ? parseFigure(text) : null;
  const errorVisible = showError ? error : null;

  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = filterFigureText(e.target.value, limits);
      setText(next);
      if (figureError(next, limits, noun) === null) {
        const parsed = parseFigure(next);
        if (parsed !== null) setLastValid(parsed);
      }
    },
    [min, max, integer, currency, optional, noun]
  );

  const onBlur = useCallback(() => setShowError(true), []);
  const revealError = useCallback(() => setShowError(true), []);
  const submit = useCallback(() => {
    setShowError(true);
    return figureError(text, limits, noun) === null;
  }, [text, min, max, integer, currency, optional, noun]);
  const reset = useCallback(
    (next: number | string = '') => {
      const nextText = next === '' || next === undefined || next === null ? '' : String(next);
      setText(nextText);
      setShowError(false);
      setLastValid(figureError(nextText, limits, noun) === null ? parseFigure(nextText) : null);
    },
    [min, max, integer, currency, optional, noun]
  );

  return {
    text,
    onChange,
    onBlur,
    revealError,
    submit,
    reset,
    error,
    errorVisible,
    isValid,
    value,
    lastValid,
    integer: integer !== false,
  };
}
