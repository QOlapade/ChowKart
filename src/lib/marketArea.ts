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
