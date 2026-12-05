/**
 * Asks Chowie for a meal timetable (POST /api/chowie/plan) and turns it into a
 * full plan with the app's own grocery list and prices. If the list comes out
 * over budget, asks once more with a lower target. Any failure returns a
 * message so the caller can fall back to the built-in planner.
 */

import { SAMPLE_MARKET_PRICES } from '../data/nigerianCatalog.js';
import type { MarketPrice } from '../types/chowkart';
import { apiUrl } from './apiBase.js';
import {
  buildChowieCandidates,
  buildChowiePlanRequest,
  generatePlanFromTimetable,
  validateTimetable,
  type ChowieTimetableDay,
} from './chowiePlan.js';
import type { GeneratedPlanResult, PlannerInput } from './plannerEngine.js';

/** List cost over portion cost, from whole-unit rounding (measured on the starter catalogue). */
export const LIST_ROUNDING_HEADROOM = 1.25;

export type ChowiePlanOutcome =
  | { ok: true; result: GeneratedPlanResult; note: string }
  | { ok: false; message: string };

interface PlanApiJson {
  days?: ChowieTimetableDay[];
  note?: string;
  message?: string;
}

export async function planWithChowie(
  input: PlannerInput,
  token: string,
  allPrices: MarketPrice[] = SAMPLE_MARKET_PRICES,
  fetchImpl: typeof fetch = fetch
): Promise<ChowiePlanOutcome> {
  const candidates = buildChowieCandidates(input, allPrices);
  if (candidates.length === 0) {
    return { ok: false, message: 'No recipes match your allergies, diet and health yet.' };
  }

  // Meals are costed by the portion, but the list buys whole market units, which
  // usually adds 20-30%; the logistics line adds about 8% more. Leave room for both.
  const headroom = LIST_ROUNDING_HEADROOM * (input.includeLogisticsBuffer ? 1.09 : 1);
  let target = Math.floor(input.totalBudget / headroom);
  let lastMessage = 'Chowie could not plan right now.';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const request = buildChowiePlanRequest(input, candidates, target);
    let res: Response;
    try {
      res = await fetchImpl(apiUrl('/api/chowie/plan'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(request),
      });
    } catch {
      return { ok: false, message: 'Could not reach Chowie.' };
    }
    const data = (await res.json().catch(() => ({}))) as PlanApiJson;
    if (!res.ok) return { ok: false, message: data.message || lastMessage };

    const checked = validateTimetable(data.days, candidates, request.cycleDays);
    if (!checked.ok) return { ok: false, message: checked.reason };

    let result: GeneratedPlanResult;
    try {
      result = generatePlanFromTimetable(input, checked.cycle, allPrices);
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : lastMessage };
    }
    if (!result.isOverBudget) return { ok: true, result, note: String(data.note || '').trim() };

    // The list rounds to whole market units, so it can cost more than the meals did.
    lastMessage = `Chowie's plan came to about ₦${Math.round(result.plan.estimatedMaxTotal).toLocaleString('en-NG')}, over your budget.`;
    target = Math.floor(target * (input.totalBudget / result.plan.estimatedMaxTotal) * 0.95);
  }
  return { ok: false, message: lastMessage };
}
