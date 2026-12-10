import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, ShoppingBasket } from 'lucide-react';
import type { StockSuggestionResult } from '../lib/stockSuggestions.js';

const MAX_SHOWN = 6;

export const CookFromStock: React.FC<{
  result: StockSuggestionResult;
  budgetLabel: string;
  /** When true, hide the heading link to kitchen stock (already on that page). */
  onStockPage?: boolean;
  /** Stock is still loading: don't claim it is empty yet. */
  stockLoading?: boolean;
}> = ({ result, budgetLabel, onStockPage = false, stockLoading = false }) => {
  const shown = result.suggestions.slice(0, MAX_SHOWN);
  if (shown.length === 0) return null;

  return (
    <section aria-label="Cook from your stock" className="ck-panel rounded-3xl p-5 space-y-4 scroll-mt-24">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-editorial font-bold text-lg">Cook from your stock</h2>
          <p className="text-xs text-[var(--ck-text-muted)] mt-1">
            Meals ranked by how much you already have, for {budgetLabel}. Prices are sample prices at the top of the
            range.
          </p>
        </div>
        {!onStockPage && (
          <Link
            to="/kitchen-stock"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ck-primary)] hover:underline whitespace-nowrap"
          >
            Open stock <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {result.emptyStock && !stockLoading && (
        <p className="text-xs text-[var(--ck-text-muted)] rounded-xl bg-[var(--ck-surface-alt)] px-3 py-2">
          Your kitchen stock is empty. The planner still builds a list-first shop. Suggestions below assume you would
          buy the missing items.
        </p>
      )}

      {result.balanceNote && (
        <p className="text-xs font-semibold rounded-xl px-3 py-2 bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)]">
          {result.balanceNote}
        </p>
      )}

      <ul className="space-y-3">
        {shown.map((s) => {
          const highlight = result.closestAffordable?.mealId === s.mealId && Boolean(s.closestAffordableNote);
          return (
            <li
              key={s.mealId}
              className={`rounded-2xl border p-3.5 space-y-1.5 ${
                highlight
                  ? 'border-[var(--ck-accent)] bg-[var(--ck-surface)]'
                  : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold leading-snug">{s.mealName}</p>
                <span className="text-[11px] font-semibold text-[var(--ck-text-muted)] whitespace-nowrap">
                  {s.coverageLabel}
                </span>
              </div>
              <p
                className={`text-xs leading-relaxed flex items-start gap-1.5 ${
                  s.withinBudget ? 'text-[var(--ck-text)]' : 'text-[var(--ck-danger)]'
                }`}
              >
                {s.noPurchaseNeeded ? (
                  <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--ck-primary)]" />
                ) : s.withinBudget ? (
                  <ShoppingBasket className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                )}
                <span>{s.message}</span>
              </p>
              {s.closestAffordableNote && (
                <p className="text-xs font-medium text-[var(--ck-warn-text)]">{s.closestAffordableNote}</p>
              )}
            </li>
          );
        })}
      </ul>

      {result.suggestions.length > MAX_SHOWN && (
        <p className="text-xs text-[var(--ck-text-muted)]">
          +{result.suggestions.length - MAX_SHOWN} more meals ranked
        </p>
      )}
    </section>
  );
};
