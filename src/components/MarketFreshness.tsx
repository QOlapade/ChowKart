import React from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { usePlan } from '../context/PlanContext';
import {
  formatAgo,
  formatShortDate,
  marketFreshnessSummary,
  marketLastUpdated,
} from '../lib/marketFreshness';

/** "Prices last updated" note for one shop (SRS FR-14, FR-18). */
export const MarketFreshness: React.FC<{ marketId: string; className?: string }> = ({
  marketId,
  className = '',
}) => {
  const { markets, marketPrices } = usePlan();
  const market = markets.find((m) => m.id === marketId);
  if (!market) return null;
  const summary = marketFreshnessSummary(market, marketPrices);
  const date = summary.lastUpdated;
  const hasAnyWarning = summary.isStale || summary.staleCount > 0;
  const Icon = hasAnyWarning ? AlertTriangle : Clock;
  const labelPrefix = summary.allSample ? 'Sample baseline reviewed' : 'Prices last updated';
  return (
    <p
      className={`inline-flex items-center gap-1.5 text-[11px] ${
        hasAnyWarning ? 'text-[var(--ck-danger)]' : 'text-[var(--ck-text-muted)]'
      } ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>
        {labelPrefix} {formatShortDate(date)}
        {date ? ` (${formatAgo(date)})` : ''}
        {summary.isStale
          ? ' · may be outdated'
          : summary.staleCount > 0
            ? ` · ${summary.staleCount} ${summary.staleCount === 1 ? 'item' : 'items'} >14 days old`
            : ''}
      </span>
    </p>
  );
};

/** Short "updated 26 Nov" suffix for a shop in a dropdown. */
export function useMarketUpdatedLabel() {
  const { markets, marketPrices } = usePlan();
  return (marketId: string) => {
    const market = markets.find((m) => m.id === marketId);
    if (!market) return '';
    const date = marketLastUpdated(market, marketPrices);
    if (!date) return 'update date unknown';
    const d = new Date(date);
    return `updated ${d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
  };
}
