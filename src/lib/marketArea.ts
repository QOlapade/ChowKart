import type { Market } from '../types/chowkart';

/**
 * The area to show after a market is picked. Picking Tejuosho Market moves the area to
 * Yaba / Tejuosho, unless the person typed an area themselves, which always wins.
 * A custom ("Other") market has no listed area, so the area stays as it was.
 */
export function areaAfterMarketPick(currentArea: string, typedByUser: boolean, market: Market | undefined): string {
  if (typedByUser || !market?.area?.trim()) return currentArea;
  return market.area;
}

/**
 * Which state the Markets page opens on: the user's own state when any market is
 * listed there, else their preferred market's state, else every state.
 */
export function defaultMarketState(
  profile: { locationState?: string; preferredMarketId?: string } | null | undefined,
  markets: { id: string; state: string }[]
): string {
  const own = profile?.locationState?.trim();
  if (own && markets.some((m) => m.state === own)) return own;
  const preferred = markets.find((m) => m.id === profile?.preferredMarketId);
  if (preferred) return preferred.state;
  return 'All';
}
