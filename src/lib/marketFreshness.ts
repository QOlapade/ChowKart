import type { Market, MarketPrice } from '../types/chowkart';
import { isSamplePrice } from './marketPrices.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** SRS FR-18: prices older than this are shown as possibly outdated. */
export const STALE_AFTER_DAYS = 14;

function resolveReferenceMs(referenceDate?: string | number | Date): number {
  if (referenceDate === undefined || referenceDate === null) return Date.now();
  if (typeof referenceDate === 'number') return Number.isFinite(referenceDate) ? referenceDate : Date.now();
  if (referenceDate instanceof Date) {
    const t = referenceDate.getTime();
    return Number.isNaN(t) ? Date.now() : t;
  }
  const parsed = Date.parse(referenceDate);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

export function isOlderThan14Days(
  dateStr: string | undefined | null,
  referenceDate?: string | number | Date
): boolean {
  const days = daysSince(dateStr, referenceDate);
  return days !== null && days > STALE_AFTER_DAYS;
}

export function daysSince(
  dateStr: string | undefined | null,
  referenceDate?: string | number | Date
): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  const refMs = resolveReferenceMs(referenceDate);
  return Math.max(0, Math.floor((refMs - parsed) / DAY_MS));
}

export interface MarketFreshnessSummary {
  lastUpdated: string | null;
  totalPrices: number;
  verifiedCount: number;
  staleCount: number;
  allSample: boolean;
  isStale: boolean;
}

/**
 * When a shop's prices were last updated (SRS FR-14):
 * - When the shop has real (non-sample) DB prices, use the newest real price
 *   timestamp so synthetic sample baselines or seed dates cannot mask real
 *   update dates (falling back to `market.lastUpdated` only if none parse).
 * - Otherwise, fall back to the newest of the shop's `lastUpdated` and its
 *   sample baseline prices.
 */
export function marketLastUpdated(market: Market, prices: MarketPrice[]): string | null {
  const marketPrices = prices.filter((p) => p.marketId === market.id);
  const realPrices = marketPrices.filter((p) => !isSamplePrice(p));
  const relevant = realPrices.length > 0 ? realPrices : marketPrices;

  let latest = realPrices.length > 0 ? Number.NaN : Date.parse(market.lastUpdated || '');
  for (const p of relevant) {
    const t = Date.parse(p.recordedAt || '');
    if (!Number.isNaN(t) && (Number.isNaN(latest) || t > latest)) latest = t;
  }
  if (Number.isNaN(latest)) {
    latest = Date.parse(market.lastUpdated || '');
  }
  return Number.isNaN(latest) ? null : new Date(latest).toISOString().slice(0, 10);
}

/**
 * Full freshness summary for one market (SRS FR-14, FR-18), surfacing
 * individual stale items so one fresh price cannot silently mask outdated rows.
 */
export function marketFreshnessSummary(
  market: Market,
  prices: MarketPrice[],
  referenceDate?: string | number | Date
): MarketFreshnessSummary {
  const marketPrices = prices.filter((p) => p.marketId === market.id);
  const realPrices = marketPrices.filter((p) => !isSamplePrice(p));
  const relevant = realPrices.length > 0 ? realPrices : marketPrices;
  const lastUpdated = marketLastUpdated(market, prices);
  const staleCount = relevant.filter((p) => isOlderThan14Days(p.recordedAt, referenceDate)).length;
  const allSample = marketPrices.length > 0 ? realPrices.length === 0 : true;
  const isStale = !lastUpdated || isOlderThan14Days(lastUpdated, referenceDate) || (relevant.length > 0 && staleCount === relevant.length);

  return {
    lastUpdated,
    totalPrices: marketPrices.length,
    verifiedCount: realPrices.length,
    staleCount,
    allSample,
    isStale,
  };
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return 'unknown';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatAgo(
  dateStr: string | null,
  referenceDate?: string | number | Date
): string {
  const days = daysSince(dateStr, referenceDate);
  if (days === null) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
