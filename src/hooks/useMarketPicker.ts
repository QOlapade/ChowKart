import { useMemo, useState } from 'react';
import { usePlan } from '../context/PlanContext';
import {
  CUSTOM_MARKET_ID,
  DEFAULT_MARKET_ID,
  NIGERIAN_LOCATIONS,
  NIGERIAN_STATES,
} from '../data/nigerianCatalog';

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
  const { markets } = usePlan();
  const [selectedState, setSelectedState] = useState(initialState);
  const [area, setArea] = useState(initialArea);
  const [marketId, setMarketId] = useState(initialMarketId || markets[0]?.id || DEFAULT_MARKET_ID);
  const [customMarketName, setCustomMarketName] = useState('');

  const stateMeta = useMemo(() => NIGERIAN_STATES.find((s) => s.state === selectedState), [selectedState]);

  const stateAreas = useMemo(
    () => NIGERIAN_LOCATIONS.filter((l) => l.state === selectedState),
    [selectedState]
  );

  const marketsInState = useMemo(
    () => markets.filter((m) => m.state === selectedState),
    [markets, selectedState]
  );

  /** Markets to offer in the picker: this state's, or every market if it has none. */
  const stateMarkets = marketsInState.length > 0 ? marketsInState : markets;

  const changeState = (nextState: string) => {
    setSelectedState(nextState);
    const firstArea = NIGERIAN_LOCATIONS.find((l) => l.state === nextState);
    const meta = NIGERIAN_STATES.find((s) => s.state === nextState);
    setArea(firstArea?.area || meta?.capitalOrHub || nextState);
    const firstMarket = markets.find((m) => m.state === nextState);
    if (firstMarket) setMarketId(firstMarket.id);
    else if (allowCustom) setMarketId(CUSTOM_MARKET_ID);
  };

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
    resolvedMarketId,
    resolvedMarketName,
    resolvedArea,
    resolvedCity,
  };
}
