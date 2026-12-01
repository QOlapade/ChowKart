import React from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { usePlan } from '../context/PlanContext';
import { formatAgo, formatShortDate, isOlderThan14Days, marketLastUpdated } from '../lib/marketFreshness';

/** "Prices last updated" note for one shop (SRS FR-14, FR-18). */
export const MarketFreshness: React.FC<{ marketId: string; className?: string }> = ({
  marketId,
  className = '',
}) => {
  const { markets, marketPrices } = usePlan();
  const market = markets.find((m) => m.id === marketId);
  if (!market) return null;
  const date = marketLastUpdated(market, marketPrices);
  const stale = !date || isOlderThan14Days(date);
  const Icon = stale ? AlertTriangle : Clock;
  return (
    <p
      className={`inline-flex items-center gap-1.5 text-[11px] ${
        stale ? 'text-[var(--ck-danger)]' : 'text-[var(--ck-text-muted)]'
      } ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>
        Prices last updated {formatShortDate(date)}
        {date ? ` (${formatAgo(date)})` : ''}
        {stale ? ' · may be outdated' : ''}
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
