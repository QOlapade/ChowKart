import { useCallback, useMemo, useState } from 'react';
import { usePlan } from '../context/PlanContext';
import {
  CUSTOM_MARKET_ID,
  DEFAULT_MARKET_ID,
  NIGERIAN_LOCATIONS,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';
import {
  detectBrowserLocation,
  findCheapestNearbyMarket,
  prioritizeMarketsByArea,
} from '../lib/geoLocation.js';
import { areaAfterMarketPick } from '../lib/marketArea.js';

interface MarketPickerOptions {
  initialState?: string;
  initialArea?: string;
  initialMarketId?: string;
  /** Offer "Other — enter my local market" when a state has no listed market. */
  allowCustom?: boolean;
}

/**
 * State → area → market selection shared by Onboarding, Planner and Profile.
 * Keeps one rule for every page: a custom ("Other") market is priced with the
 * first listed market in the chosen state, never a market in another state.
 */
export function useMarketPicker({
  initialState = 'Lagos',
  initialArea = '',
  initialMarketId,
  allowCustom = true,
}: MarketPickerOptions = {}) {
  const { markets, marketPrices } = usePlan();
  const [selectedState, setSelectedState] = useState(initialState);
  const [area, setAreaState] = useState(initialArea);
  // True once the person types an area; from then on picking a market leaves it alone.
  const [areaTyped, setAreaTyped] = useState(false);
  const [marketId, setMarketIdState] = useState(initialMarketId || markets[0]?.id || DEFAULT_MARKET_ID);
  const [customMarketName, setCustomMarketName] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);

  const stateMeta = useMemo(() => NIGERIAN_STATES.find((s) => s.state === selectedState), [selectedState]);

  const stateAreas = useMemo(
    () => NIGERIAN_LOCATIONS.filter((l) => l.state === selectedState),
    [selectedState]
  );

  /** Markets in this state (or all if none listed), prioritized by neighbourhood match. */
  const { markets: stateMarkets, areaMatchedCount } = useMemo(
    () => prioritizeMarketsByArea(markets, selectedState, area),
    [markets, selectedState, area]
  );

  const cheapestNearby = useMemo(
    () => findCheapestNearbyMarket(markets, marketPrices, selectedState, area),
    [markets, marketPrices, selectedState, area]
  );

  /** The person typed an area. */
  const setArea = useCallback((next: string) => {
    setAreaState(next);
    setAreaTyped(true);
  }, []);

  /** The person picked a market: the area follows it unless they typed one. */
  const setMarketId = useCallback(
    (nextId: string) => {
      setMarketIdState(nextId);
      const market = markets.find((m) => m.id === nextId);
      setAreaState((current) => areaAfterMarketPick(current, areaTyped, market));
    },
    [markets, areaTyped]
  );

  const changeState = useCallback(
    (nextState: string, nextAreaOverride?: string) => {
      setSelectedState(nextState);
      setAreaTyped(false);
      const firstArea = NIGERIAN_LOCATIONS.find((l) => l.state === nextState);
      const meta = NIGERIAN_STATES.find((s) => s.state === nextState);
      const resolvedNextArea = nextAreaOverride ?? (firstArea?.area || meta?.capitalOrHub || nextState);
      setAreaState(resolvedNextArea);
      const { markets: prioritized } = prioritizeMarketsByArea(markets, nextState, resolvedNextArea);
      const firstInState = prioritized.find((m) => m.state === nextState);
      if (firstInState) setMarketIdState(firstInState.id);
      else if (allowCustom) setMarketIdState(CUSTOM_MARKET_ID);
      else if (prioritized[0]) setMarketIdState(prioritized[0].id);
    },
    [markets, allowCustom]
  );

  const detectLocation = useCallback(async () => {
    setLocating(true);
    setLocationStatus(null);
    try {
      const loc = await detectBrowserLocation();
      if (!loc.withinNigeria) {
        setLocationStatus(
          `Detected location outside Nigeria (~${Math.round(loc.distanceKm)} km from ${loc.state}). Pick your Nigerian state manually below.`
        );
        return null;
      }
      changeState(loc.state, loc.area);
      setLocationStatus(`Located near ${loc.area}, ${loc.state}.`);
      return loc;
    } catch (err) {
      setLocationStatus(
        err instanceof Error ? err.message : 'Could not detect your location. Pick your state manually.'
      );
      return null;
    } finally {
      setLocating(false);
    }
  }, [changeState]);

  const pickCheapestNearby = useCallback(() => {
    if (!cheapestNearby) return null;
    setMarketId(cheapestNearby.market.id);
    setLocationStatus(
      `Selected cheapest nearby option: ${cheapestNearby.market.name} (${cheapestNearby.market.type}).`
    );
    return cheapestNearby;
  }, [cheapestNearby, setMarketId]);

  const isCustomMarket = marketId === CUSTOM_MARKET_ID;
  const chosenMarket = isCustomMarket ? undefined : markets.find((m) => m.id === marketId);
  const pricingMarket = chosenMarket || stateMarkets[0] || markets[0];

  /** The market id to save and price with (always a real market). */
  const resolvedMarketId = pricingMarket?.id || DEFAULT_MARKET_ID;
  /** The market name to show and save (the typed name for a custom market). */
  const resolvedMarketName =
    (isCustomMarket && customMarketName.trim()) || pricingMarket?.name || 'Local Market';
  /** Area to save: typed area, else first known area, else the state's hub. */
  const resolvedArea = area.trim() || stateAreas[0]?.area || stateMeta?.capitalOrHub || selectedState;
  const resolvedCity = stateMeta?.capitalOrHub || selectedState;

  return {
    selectedState,
    changeState,
    area,
    setArea,
    marketId,
    setMarketId,
    customMarketName,
    setCustomMarketName,
    isCustomMarket,
    stateMeta,
    stateAreas,
    stateMarkets,
    areaMatchedCount,
    cheapestNearby,
    locating,
    locationStatus,
    detectLocation,
    pickCheapestNearby,
    resolvedMarketId,
    resolvedMarketName,
    resolvedArea,
    resolvedCity,
  };
}
