import type { Market, MarketPrice } from '../types/chowkart';
import { findBestMarketPrice } from './marketPrices.js';

/**
 * Pure geolocation, area-matching, and cheapest-nearby-shop helpers
 * (SRS FR-10, FR-11, FR-13).
 *
 * Works offline without any third-party geocoding API by matching GPS
 * coordinates against Nigerian state & neighbourhood hubs via Haversine
 * distance, and comparing a standard Nigerian staple basket across markets.
 */

export interface GeoHub {
  state: string;
  city: string;
  area: string;
  lat: number;
  lng: number;
}

export const NIGERIAN_GEO_HUBS: GeoHub[] = [
  // Lagos sub-areas
  { state: 'Lagos', city: 'Lagos', area: 'Ikeja / Ojodu / Berger', lat: 6.6018, lng: 3.3515 },
  { state: 'Lagos', city: 'Lagos', area: 'Lekki / Victoria Island / Ajah', lat: 6.4474, lng: 3.4723 },
  { state: 'Lagos', city: 'Lagos', area: 'Yaba / Surulere', lat: 6.5095, lng: 3.3711 },
  { state: 'Lagos', city: 'Lagos', area: 'Festac / Amuwo-Odofin', lat: 6.4664, lng: 3.2835 },
  { state: 'Lagos', city: 'Lagos', area: 'Ojo / Iyana-Ìba', lat: 6.4622, lng: 3.1991 },
  { state: 'Lagos', city: 'Lagos', area: 'Ketu / Mile 12 / Ikorodu', lat: 6.6075, lng: 3.3944 },
  // FCT Abuja sub-areas
  { state: 'FCT Abuja', city: 'Abuja', area: 'Wuse / Garki / Maitama', lat: 9.0579, lng: 7.4951 },
  { state: 'FCT Abuja', city: 'Abuja', area: 'Gwarinpa / Kubwa / Utako', lat: 9.1108, lng: 7.4106 },
  // Remaining 35 Nigerian states
  { state: 'Abia', city: 'Umuahia / Aba', area: 'Ariaria / Umuahia Central', lat: 5.1066, lng: 7.3667 },
  { state: 'Adamawa', city: 'Yola', area: 'Yola', lat: 9.2035, lng: 12.4954 },
  { state: 'Akwa Ibom', city: 'Uyo', area: 'Ewet Housing / Itam', lat: 5.0377, lng: 7.9128 },
  { state: 'Anambra', city: 'Awka / Onitsha', area: 'Awka / Onitsha Main', lat: 6.2107, lng: 7.0741 },
  { state: 'Bauchi', city: 'Bauchi', area: 'Bauchi', lat: 10.3158, lng: 9.8442 },
  { state: 'Bayelsa', city: 'Yenagoa', area: 'Yenagoa', lat: 4.9267, lng: 6.2676 },
  { state: 'Benue', city: 'Makurdi', area: 'Makurdi', lat: 7.7337, lng: 8.5214 },
  { state: 'Borno', city: 'Maiduguri', area: 'Maiduguri', lat: 11.8333, lng: 13.15 },
  { state: 'Cross River', city: 'Calabar', area: 'Marian / State Housing', lat: 4.9517, lng: 8.322 },
  { state: 'Delta', city: 'Asaba / Warri', area: 'Asaba / Effurun', lat: 5.5167, lng: 5.75 },
  { state: 'Ebonyi', city: 'Abakaliki', area: 'Abakaliki', lat: 6.3249, lng: 8.1137 },
  { state: 'Edo', city: 'Benin City', area: 'GRA / New Benin', lat: 6.335, lng: 5.6037 },
  { state: 'Ekiti', city: 'Ado-Ekiti', area: 'Ado-Ekiti', lat: 7.6233, lng: 5.2209 },
  { state: 'Enugu', city: 'Enugu', area: 'New Haven / Independence Layout', lat: 6.4584, lng: 7.5464 },
  { state: 'Gombe', city: 'Gombe', area: 'Gombe', lat: 10.2897, lng: 11.1673 },
  { state: 'Imo', city: 'Owerri', area: 'World Bank / Relief Market', lat: 5.4836, lng: 7.0333 },
  { state: 'Jigawa', city: 'Dutse', area: 'Dutse', lat: 11.7562, lng: 9.3389 },
  { state: 'Kaduna', city: 'Kaduna / Zaria', area: 'Barnawa / Central Market', lat: 10.5105, lng: 7.4165 },
  { state: 'Kano', city: 'Kano', area: 'Sabon Gari / Nassarawa', lat: 12.0022, lng: 8.592 },
  { state: 'Katsina', city: 'Katsina', area: 'Katsina', lat: 12.9908, lng: 7.6018 },
  { state: 'Kebbi', city: 'Birnin Kebbi', area: 'Birnin Kebbi', lat: 12.4539, lng: 4.1975 },
  { state: 'Kogi', city: 'Lokoja', area: 'Lokoja', lat: 7.8023, lng: 6.7333 },
  { state: 'Kwara', city: 'Ilorin', area: 'Tanke / Oja-Oba', lat: 8.4966, lng: 4.5421 },
  { state: 'Nasarawa', city: 'Lafia', area: 'Lafia', lat: 8.4939, lng: 8.5153 },
  { state: 'Niger', city: 'Minna', area: 'Minna', lat: 9.6139, lng: 6.5569 },
  { state: 'Ogun', city: 'Abeokuta / Sango-Ota', area: 'Abeokuta / Sango-Ota', lat: 7.1475, lng: 3.3619 },
  { state: 'Ondo', city: 'Akure', area: 'Akure', lat: 7.2571, lng: 5.2058 },
  { state: 'Osun', city: 'Osogbo / Ile-Ife', area: 'Osogbo / Ile-Ife', lat: 7.7827, lng: 4.5418 },
  { state: 'Oyo', city: 'Ibadan', area: 'Bodija / Akobo / UI', lat: 7.3775, lng: 3.947 },
  { state: 'Plateau', city: 'Jos', area: 'Terminus / Bukuru', lat: 9.8965, lng: 8.8583 },
  { state: 'Rivers', city: 'Port Harcourt', area: 'GRA / Rumukrushi / Mile 1', lat: 4.8156, lng: 7.0498 },
  { state: 'Sokoto', city: 'Sokoto', area: 'Sokoto', lat: 13.0059, lng: 5.2476 },
  { state: 'Taraba', city: 'Jalingo', area: 'Jalingo', lat: 8.8937, lng: 11.3596 },
  { state: 'Yobe', city: 'Damaturu', area: 'Damaturu', lat: 11.747, lng: 11.9608 },
  { state: 'Zamfara', city: 'Gusau', area: 'Gusau', lat: 12.1704, lng: 6.6642 },
];

export interface ResolvedGeoLocation {
  state: string;
  city: string;
  area: string;
  distanceKm: number;
  withinNigeria: boolean;
}

const EARTH_RADIUS_KM = 6371;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Map GPS coordinates to the nearest Nigerian state & district hub. */
export function resolveNearestLocation(lat: number, lng: number): ResolvedGeoLocation {
  let best = NIGERIAN_GEO_HUBS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const hub of NIGERIAN_GEO_HUBS) {
    const d = haversineKm(lat, lng, hub.lat, hub.lng);
    if (d < bestDist) {
      best = hub;
      bestDist = d;
    }
  }
  const distanceKm = Math.round(bestDist * 10) / 10;
  return {
    state: best.state,
    city: best.city,
    area: best.area,
    distanceKm,
    withinNigeria: distanceKm <= 350,
  };
}

/** Request browser GPS coordinates and resolve to the nearest Nigerian state & area. */
export function detectBrowserLocation(timeoutMs = 8000): Promise<ResolvedGeoLocation> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Location detection is not supported on this browser. Pick your state manually.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve(resolveNearestLocation(pos.coords.latitude, pos.coords.longitude));
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission was denied. You can still choose your state and area manually.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location lookup timed out. Please select your state and neighbourhood manually.'));
        } else {
          reject(new Error('Could not detect your location right now. Please select your state manually.'));
        }
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 300_000 }
    );
  });
}

function tokenizeArea(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3);
}

/** Score how closely a market's area/name matches the user's selected neighbourhood. */
export function scoreAreaMatch(market: Pick<Market, 'name' | 'area' | 'city'>, userArea: string): number {
  const raw = userArea.trim().toLowerCase();
  if (!raw) return 0;
  const hay = `${market.area} ${market.name} ${market.city}`.toLowerCase();
  if (market.area.toLowerCase() === raw) return 100;
  if (hay.includes(raw)) return 60;
  const tokens = tokenizeArea(raw);
  if (tokens.length === 0) return 0;
  let hits = 0;
  for (const tok of tokens) {
    if (hay.includes(tok)) hits += 1;
  }
  return hits > 0 ? Math.round((hits / tokens.length) * 50) : 0;
}

/**
 * Filter markets to the user's state (falling back to all markets if the state
 * has none yet) and sort so markets in the user's neighbourhood come first.
 */
export function prioritizeMarketsByArea(
  markets: Market[],
  state: string,
  userArea: string
): { markets: Market[]; areaMatchedCount: number } {
  const inState = markets.filter((m) => m.state === state);
  const pool = inState.length > 0 ? inState : markets;
  const scored = pool.map((m, idx) => ({
    market: m,
    score: scoreAreaMatch(m, userArea),
    idx,
  }));
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.idx - b.idx;
  });
  return {
    markets: scored.map((s) => s.market),
    areaMatchedCount: scored.filter((s) => s.score > 0).length,
  };
}

const REFERENCE_STAPLES: Array<{ name: string; unit: string }> = [
  { name: 'Rice (Local / Long Grain)', unit: 'derica' },
  { name: 'Honey Beans (Oloyin)', unit: 'derica' },
  { name: 'Garri (Ijebu / Yellow)', unit: 'derica' },
  { name: 'Fresh Tomatoes', unit: 'heap' },
  { name: 'Eggs', unit: 'pieces' },
  { name: 'Red Palm Oil', unit: 'bottle' },
];

export interface CheapestShopMatch {
  market: Market;
  basketMin: number;
  basketMax: number;
  basketMid: number;
  inUserArea: boolean;
}

/**
 * Compare a reference Nigerian staple basket across markets in the user's
 * state (FR-13) and return the lowest-cost shop nearby.
 */
export function findCheapestNearbyMarket(
  markets: Market[],
  marketPrices: MarketPrice[],
  state: string,
  userArea = ''
): CheapestShopMatch | null {
  const inState = markets.filter((m) => m.state === state);
  const candidates = inState.length > 0 ? inState : markets;
  if (candidates.length === 0) return null;

  let best: CheapestShopMatch | null = null;
  for (const market of candidates) {
    let minSum = 0;
    let maxSum = 0;
    for (const staple of REFERENCE_STAPLES) {
      const rec = findBestMarketPrice(staple.name, market.id, staple.unit, marketPrices);
      if (rec) {
        minSum += rec.priceMin;
        maxSum += rec.priceMax;
      }
    }
    const mid = Math.round((minSum + maxSum) / 2);
    const inUserArea = scoreAreaMatch(market, userArea) > 0;
    if (
      !best ||
      mid < best.basketMid ||
      (mid === best.basketMid && inUserArea && !best.inUserArea) ||
      (mid === best.basketMid && inUserArea === best.inUserArea && market.type === 'Open Market' && best.market.type !== 'Open Market')
    ) {
      best = {
        market,
        basketMin: minSum,
        basketMax: maxSum,
        basketMid: mid,
        inUserArea,
      };
    }
  }
  return best;
}
