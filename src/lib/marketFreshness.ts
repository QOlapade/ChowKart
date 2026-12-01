import type { Market, MarketPrice } from '../types/chowkart';

const DAY_MS = 24 * 60 * 60 * 1000;

/** SRS FR-18: prices older than this are shown as possibly outdated. */
export const STALE_AFTER_DAYS = 14;

export function isOlderThan14Days(dateStr: string | undefined | null): boolean {
  const days = daysSince(dateStr);
  return days !== null && days > STALE_AFTER_DAYS;
}

export function daysSince(dateStr: string | undefined | null): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, Math.floor((Date.now() - parsed) / DAY_MS));
}

/**
 * When a shop's prices were last updated (SRS FR-14): the newest of the
 * shop's own date and the dates of its recorded prices.
 */
export function marketLastUpdated(market: Market, prices: MarketPrice[]): string | null {
  let latest = Date.parse(market.lastUpdated || '');
  for (const p of prices) {
    if (p.marketId !== market.id) continue;
    const t = Date.parse(p.recordedAt || '');
    if (!Number.isNaN(t) && (Number.isNaN(latest) || t > latest)) latest = t;
  }
  return Number.isNaN(latest) ? null : new Date(latest).toISOString().slice(0, 10);
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return 'unknown';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatAgo(dateStr: string | null): string {
  const days = daysSince(dateStr);
  if (days === null) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
