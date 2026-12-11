/**
 * Shared figure-input helpers. Numeric fields keep raw text while the user
 * types (empty string allowed). Parse and range-check happen on blur/submit.
 *
 * Limits live in FIGURE_LIMITS. They follow existing UI constraints where
 * those already existed; new ceilings are typo/sanity caps only — see comments.
 */

export type FigureLimits = {
  min: number;
  max: number;
  /** Whole numbers only (budget, counts, naira amounts). Default true. */
  integer?: boolean;
  /** Format min/max with a naira sign in messages. */
  currency?: boolean;
  /** Empty text is valid (optional paid amount, low-stock warning). */
  optional?: boolean;
};

export const FIGURE_LIMITS = {
  /**
   * Onboarding and planner budget inputs already declared min={1000}.
   * The planner engine itself has no named floor (preview currently falls
   * back to ₦500 only when the typed value is empty or not a number).
   */
  budgetNgn: { min: 1000, max: 5_000_000, integer: true, currency: true },
  /** Existing min={1} max={15} on planner and profile adult inputs, and the onboarding stepper. */
  householdAdults: { min: 1, max: 15, integer: true },
  /** Existing min={0} max={15} on planner and profile children inputs, and the onboarding stepper. */
  householdChildren: { min: 0, max: 15, integer: true },
  /** Existing min={0} on price inputs. Max is a typo/sanity ceiling, not a market rule. */
  priceNgn: { min: 0, max: 5_000_000, integer: true, currency: true },
  /** Optional paid-at-stall amount: empty means "not recorded". */
  paidNgn: { min: 0, max: 5_000_000, integer: true, currency: true, optional: true },
  /** Existing min={0.5} on custom grocery quantity inputs. */
  groceryQuantity: { min: 0.5, max: 10_000, integer: false },
  /** Existing min={0.25} on the kitchen-stock amount input. Household ceiling: stops "5000" typed for a price. */
  stockQuantity: { min: 0.25, max: 100, integer: false },
  /** Existing min={0} on optional low-stock warnings. Empty is allowed. */
  stockLowAt: { min: 0, max: 10_000, integer: false, optional: true },
  /** Existing min={0} max={20} on admin "verified stalls / branches". */
  vendorCount: { min: 0, max: 20, integer: true },
  /** Planner custom planning-days field. Matches the DB check (1–31 days). */
  planningDays: { min: 1, max: 31, integer: true },
} as const satisfies Record<string, FigureLimits>;

/** A stock amount kept between 0 and the household ceiling, to two decimals. */
export function clampStockQuantity(q: number): number {
  return Math.min(FIGURE_LIMITS.stockQuantity.max, Math.max(0, Math.round(q * 100) / 100));
}

const NAIRA = new Intl.NumberFormat('en-NG');

export function formatLimit(n: number, currency?: boolean): string {
  return currency ? `₦${NAIRA.format(n)}` : String(n);
}

/**
 * Strip currency junk and keep only digits (and one dot when decimals are allowed).
 * A leading minus stays, so the range check can reject it instead of the field quietly turning -5 into 5.
 */
export function filterFigureText(raw: string, limits: FigureLimits): string {
  let s = raw.replace(/[₦,\s]/g, '');
  const minus = s.startsWith('-') ? '-' : '';
  s = s.slice(minus.length);
  const integer = limits.integer !== false;
  if (integer) {
    // Drop fractional decimals on pasted currency values (e.g. "₦25,000.00" -> "25000", not "2500000").
    const dot = s.indexOf('.');
    if (dot !== -1) s = s.slice(0, dot);
    return minus + s.replace(/[^\d]/g, '');
  }
  s = s.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) {
    s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  }
  return minus + s;
}

/** Group an integer figure's digits in thousands for display: "25000" -> "25,000". */
export function groupThousands(text: string): string {
  const minus = text.startsWith('-') ? '-' : '';
  const digits = text.slice(minus.length);
  return minus + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function parseFigure(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed === '.') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function figureError(text: string, limits: FigureLimits, noun: string): string | null {
  const parsed = parseFigure(text);
  if (parsed === null) {
    if (limits.optional && text.trim() === '') return null;
    return `Enter a number`;
  }
  if (parsed < limits.min) {
    return `${noun} must be at least ${formatLimit(limits.min, limits.currency)}`;
  }
  if (parsed > limits.max) {
    return `${noun} must be at most ${formatLimit(limits.max, limits.currency)}`;
  }
  return null;
}

export type FigureSession = {
  text: string;
  readonly error: string | null;
  readonly errorVisible: string | null;
  readonly isValid: boolean;
  readonly value: number | null;
  change: (raw: string) => void;
  blur: () => void;
  /** Reveal any error and return whether the value may be submitted. */
  submit: () => boolean;
};

/** Pure session used by tests and wrapped by useFigureInput. */
export function createFigureSession(options: FigureLimits & { noun: string; initial?: number | string }): FigureSession {
  const { noun, initial = '', ...limits } = options;
  let text = initial === '' || initial === undefined || initial === null ? '' : String(initial);
  let showError = false;

  const session: FigureSession = {
    get text() {
      return text;
    },
    set text(v: string) {
      text = v;
    },
    get error() {
      return figureError(text, limits, noun);
    },
    get errorVisible() {
      return showError ? session.error : null;
    },
    get isValid() {
      return figureError(text, limits, noun) === null;
    },
    get value() {
      if (!session.isValid) return null;
      return parseFigure(text);
    },
    change(raw: string) {
      text = filterFigureText(raw, limits);
    },
    blur() {
      showError = true;
    },
    submit() {
      showError = true;
      return session.isValid;
    },
  };

  return session;
}
