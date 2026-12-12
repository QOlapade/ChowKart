/**
 * Shared planning-duration options and labels.
 * Profile defaults and saved plans allow 1–31 days (see supabase/migrations
 * check constraints on default_duration_days and plans.duration_days).
 */

export const MIN_PLAN_DAYS = 1;
export const MAX_PLAN_DAYS = 31;

export type RhythmOption = {
  days: number;
  /** Onboarding and profile-settings select label. */
  label: string;
  /** Planner quick-choice label. */
  shortLabel: string;
};

export const RHYTHM_OPTIONS: readonly RhythmOption[] = [
  { days: 1, label: 'Daily', shortLabel: 'Daily' },
  { days: 3, label: '3-Day Mini Run', shortLabel: '3 days' },
  { days: 5, label: '5-Day Work/School Week', shortLabel: '5 days' },
  { days: 7, label: '7-Day Full Week', shortLabel: '1 week' },
  { days: 14, label: '14-Day Bi-Weekly Stockup', shortLabel: '2 weeks' },
  { days: 30, label: 'Monthly', shortLabel: 'Monthly' },
];

export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function clampPlanDays(n: number): number {
  if (!Number.isFinite(n)) return 7;
  return Math.max(MIN_PLAN_DAYS, Math.min(MAX_PLAN_DAYS, Math.round(n)));
}

export function formatDayCount(days: number): string {
  return days === 1 ? '1 day' : `${days} days`;
}

export function rhythmLabelFor(days: number): string {
  const hit = RHYTHM_OPTIONS.find((o) => o.days === days);
  return hit ? hit.label : formatDayCount(days);
}

/**
 * Day labels for a plan of `durationDays`. For 1–7 days, reuse any valid
 * weekday selection and fill from Mon…Sun. Longer plans use Day 1…N so
 * labels stay unique across weeks.
 */
export function dayLabelsFor(durationDays: number, preferredWeekdays?: string[]): string[] {
  const days = clampPlanDays(durationDays);
  if (days <= 7) {
    const allowed = new Set<string>(DAYS_OF_WEEK);
    const valid = (preferredWeekdays || []).filter((d) => allowed.has(d));
    if (valid.length === days) return valid;
    if (valid.length > days) return valid.slice(0, days);
    const rest = DAYS_OF_WEEK.filter((d) => !valid.includes(d));
    return [...valid, ...rest].slice(0, days);
  }
  return Array.from({ length: days }, (_, i) => `Day ${i + 1}`);
}

/** Zero-padded 2-digit day badge ("01"–"09", "10"–"31") without producing "010". */
export function formatDayOrdinal(dayIndex: number): string {
  return String(Math.max(1, Math.floor(dayIndex) + 1)).padStart(2, '0');
}

/** Clamp a selected day tab index into the valid [0, dayCount - 1] range. */
export function clampDayIndex(index: number, dayCount: number): number {
  if (dayCount <= 0 || !Number.isFinite(index)) return 0;
  return Math.min(Math.max(0, Math.floor(index)), dayCount - 1);
}

/**
 * The line under Profile's budget field. It names the saved rhythm the budget is for, and when the
 * plan in use covers a different number of days it says so, so "30 days" and a 7-day plan don't
 * read as a contradiction.
 */
export function budgetRhythmNote(
  budget: number | null | undefined,
  rhythmDays: number,
  activePlanDays?: number | null,
  formatMoney: (n: number) => string = (n) => `₦${Math.round(n).toLocaleString('en-NG')}`
): string {
  const days = clampPlanDays(rhythmDays);
  const span = days === 1 ? 'each day' : `each ${days}-day plan`;
  let note =
    budget != null && budget > 0
      ? `${formatMoney(budget)} for ${span}${days > 1 ? `, about ${formatMoney(budget / days)} a day` : ''}.`
      : `Enter a budget for ${span}.`;
  if (activePlanDays && clampPlanDays(activePlanDays) !== days) {
    note += ` Your current plan covers ${formatDayCount(clampPlanDays(activePlanDays))}. This default applies to your next plan.`;
  }
  return note;
}
