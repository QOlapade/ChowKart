import React from 'react';
import { groupPreviewMeals, openPreviewDays, type PreviewMeal } from '../lib/planPreview.js';

/** The meals the planner will save, shown day by day before the user presses Save plan. */
export const PlanMealsPreview: React.FC<{ meals: readonly PreviewMeal[] }> = ({ meals }) => {
  const days = groupPreviewMeals(meals);
  if (days.length === 0) return null;
  const open = openPreviewDays(days.length);
  const servings = days[0].meals[0]?.servings;

  return (
    <section aria-label="Meals in this plan" className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Meals in this plan</h3>
        {servings ? (
          <span className="text-xs text-[var(--ck-text-muted)]">
            {servings} {servings === 1 ? 'serving' : 'servings'} each
          </span>
        ) : null}
      </div>
      <div className="rounded-xl border border-[var(--ck-border)] divide-y divide-[var(--ck-border)] max-h-[22rem] overflow-y-auto">
        {days.map((day, i) => (
          <details key={day.dayIndex} open={i < open} className="group px-3 py-2">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold min-h-[32px]">
              <span>{day.dayLabel}</span>
              <span className="text-[var(--ck-text-muted)] font-normal group-open:hidden truncate">
                {day.meals.map((m) => m.name).join(' · ')}
              </span>
            </summary>
            <ul className="mt-1 space-y-1">
              {day.meals.map((m) => (
                <li key={m.period} className="flex gap-2 text-xs">
                  <span className="w-16 shrink-0 text-[var(--ck-text-muted)]">{m.period}</span>
                  <span className="min-w-0 break-words">{m.name}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  );
};
