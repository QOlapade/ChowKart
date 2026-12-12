import React from 'react';
import { formatNaira } from '../lib/plannerEngine';
import { formatDayCount } from '../lib/planningDays.js';
import { describeMealPeriods } from '../lib/mealPeriods';
import type { MealPeriod } from '../types/chowkart';

/**
 * What the cheapest varied plan for these days and meals costs, shown under a budget field
 * so a budget that is too small is caught while it is typed, not after the plan shrinks.
 */
export const BudgetFloorHint: React.FC<{
  floor: number | null;
  budget: number | null;
  days: number;
  periods: readonly MealPeriod[];
  id?: string;
}> = ({ floor, budget, days, periods, id }) => {
  if (floor === null || floor <= 0) return null;
  const what = `${formatDayCount(days)} of ${describeMealPeriods(periods)}`;
  const short = budget !== null && budget < floor;
  return (
    <p
      id={id}
      role="status"
      className={`text-[11px] mt-1 leading-snug ${
        short ? 'font-semibold text-[var(--ck-warn-text)]' : 'text-[var(--ck-text-muted)]'
      }`}
    >
      {short
        ? `${what} needs about ${formatNaira(floor)} at sample prices, so this budget covers fewer days. Raise it, or plan fewer meals a day.`
        : `${what} needs about ${formatNaira(floor)} at sample prices.`}
    </p>
  );
};
