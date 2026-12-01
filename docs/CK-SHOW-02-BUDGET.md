# CK-SHOW-02 — Budget honesty and list-first planning

Facts only, after a local change on `feat/ck-show-02-budget`, branched from `feat/ck-show-01-integrate` at `daba673b1888f7140f1f8e68f901f69a80a53663`. This job did not push, merge a GitHub PR, deploy, run a migration against a real database, set an API key, or spend.

- Governing spec: ChowKart SRS v0.1 (draft), 27 November 2026 (`/workspace/chowkart/Chowkart_SRS.pdf`), in particular FR-21, FR-27, FR-28 and FR-31, and the list-first product flow in §§1, 2.3 and 3.4–3.5.
- Quadri’s 28 November 2026, 11:16 WAT rule: the plan stays within the user’s budget; if the budget cannot fully balance a meal, show the closest affordable option, say what is missing (for example which food group), and stay in budget; AI may suggest cheap swaps and the deterministic engine re-scores. No provider was called in this job.
- Scope change, 1 December 2026, 17:02 WAT (relayed by Tope): the planner becomes list-first per the SRS. This replaces the earlier “keep meal-first” instruction on this job.

## 1. What changed

`generatePlan` in `src/lib/plannerEngine.ts` now delegates planning to `planListFirst` in `src/lib/listFirst.ts`.

The previous engine (documented in `docs/CK-SHOW-01-ARCHITECTURE-AND-DEVIATIONS.md` §1.3 as of `daba673`) chose meals first, built the grocery list from those meals, and still returned the list when `estimatedMaxTotal` was over the budget (`isOverBudget: true`).

The new order is:

1. Filter `SAMPLE_MEAL_TEMPLATES` by diet, allergies and dislikes (`isMealCompatible`). If none remain, return no meals and no grocery items (`noCompatibleMeals`), unchanged in substance (SRS FR-23, FR-24).
2. Build a grocery list at the chosen market’s sample-price ranges, sized for the household (PR #8 portions and `roundPracticalQty` are unchanged) and the requested cooking days, leaving out pantry items and subtracting kitchen stock (SRS FR-22, FR-25, FR-26).
3. The hard cap is the **top of the list range**: `estimatedMaxTotal` (the sum of each line’s `lineTotalMax`) must be ≤ the entered budget (SRS FR-21, FR-27). Leftover is still `budget − estimatedMaxTotal`. A plan, list or total over that figure is not returned. `isOverBudget` is false on a returned plan.
4. If the cheapest list that would cover the full request (all requested days, breakfast, lunch and dinner, balanced when possible, plus the logistics line when that flag is on) costs more than the budget at the top of the sample-price range, the engine returns the closest in-budget list and a factual `budgetMessage` that states the minimum budget needed, labelled as sample prices (SRS FR-28; Quadri’s rule).
5. Meals are then assigned so that every needed ingredient is on that list or already in the pantry or kitchen stock (SRS FR-31, FR-32, FR-33). The balance scorer in `src/lib/nutrition.ts` is unchanged (PR #7).

List quantities are still derived from compatible Nigerian meal templates, because those templates are the in-repo source of per-person amounts. The list is committed under the cap first; meal assignment cannot add items to it.

## 2. Design choices

**Cap figure.** The guarantee uses the upper figure shown to the user (`estimatedMaxTotal`), not the lower bound. That matches SRS FR-21 (“total cost, at the top of its price range, does not exceed the budget”) and FR-27 (leftover based on the top of the range).

**Minimum budget.** `minimumBudgetNeeded` is the `estimatedMaxTotal` of the cheapest full requested plan: all requested days, three meals a day, balanced when a balanced timetable exists under the user’s diet, allergies and dislikes, with the logistics buffer if `includeLogisticsBuffer` is true, after pantry and kitchen stock are subtracted, priced from `SAMPLE_MARKET_PRICES` (or the prices passed into `generatePlan`). The planner message names this amount and the words “sample prices”.

**When the request does not fit.** The closest in-budget option is chosen in this order, all still capped at the top of the range:

1. As many days as possible with three meals and a balanced plate.
2. As many days as possible with three meals, if a balanced three-meal day does not fit even once (the message then names the missing food group(s)).
3. Then fewer meals per day (two, then one), preferring a balanced plate.
4. If no complete meal fits, a partial grocery list of the cheapest lines that fit, with no cookable meal attached.

Fewer days are tried before fewer meals so the timetable stays a normal cooking day (breakfast, lunch and dinner — SRS FR-33) when that is affordable. Portions are not shrunk below the PR #8 per-person amounts; reducing days or meals is the lever.

**Leftover budget.** When the full request already fits, leftover is used to vary the week toward common Nigerian meals (jollof rice, ewa riro, egusi soup — SRS FR-34) only while the list’s upper total stays in budget. Meal choice for that search ignores kitchen stock so the timetable stays stable; stock only reduces what is bought.

**UI.** `src/pages/PlannerPage.tsx` shows `budgetMessage` in the existing receipt column where over-budget copy used to appear. It no longer tells the user that a shown list exceeds the budget, and it no longer offers “instant adjustments” for an over-budget list. The green “Safe within your budget even at the upper estimate” line appears only when the full request fits (`requestedPlanFits`).

## 3. Measured cases (Mile 12 sample prices)

Figures are engine outputs on this branch, not field-measured market prices. Before figures were taken on `feat/ck-show-02-budget` at the start state (`daba673`, same tree as `feat/ck-show-01-integrate`). After figures are from `generatePlan` after this change.

| Input | Before (min–max) | After (min–max) |
|---|---|---|
| ₦20,000, 5 days, 1 adult, logistics on | ₦15,275–₦20,713, over by ₦713, 5/5 days balanced | ₦14,588–₦19,888, in budget, full 5 days, 15 meals, 5/5 balanced, no shortfall message (`minimumBudgetNeeded` ₦9,775) |
| ₦2,000, 7 days, 1 adult, no logistics | ₦17,513–₦23,438, over by ₦21,438, 7/7 balanced | ₦1,275–₦1,775, in budget; 1 day, 2 meals, 1/1 balanced. Message: requested 7-day plan would need at least ₦12,600 at sample prices (upper end of the range) |
| Guest defaults: ₦18,000, 7 days, 1 adult, seasoning pantry, logistics on | ₦18,463–₦25,188, over by ₦7,188, 7/7 balanced | ₦13,150–₦17,913, in budget, full 7 days, 21 meals, 7/7 balanced, no shortfall message (`minimumBudgetNeeded` ₦13,350) |
| Allergy case at ₦20,000 (eggs+fish, 7 days, 2 adults + 1 child), same input as `tests/nutrition.test.ts` | ₦34,325–₦47,500, 7/7 balanced but over by ₦27,500 | ₦14,400–₦19,800, in budget; 3 days, 9 meals, 3/3 balanced, allergens still excluded. Message: requested 7-day plan would need at least ₦35,525 at sample prices (upper end of the range) |
| ₦60,000, 7 days, 2 adults + 1 child, no logistics | ₦43,363–₦58,076, in budget, 7/7 balanced | ₦44,588–₦59,939, in budget, 7 days, 21 meals, 2 adults + 1 child, 7/7 balanced. Totals differ because the planner is now list-first; the requested household and days are unchanged |

## 4. Tests

`tests/budget.test.ts` is wired as `npm run test:budget` and included in `npm test` (`package.json`). It asserts FR-21 on the five cases above (upper total ≤ budget; message and minimum budget when the request is infeasible; missing food groups when present) and list-first invariants: meals only use items on the list plus pantry or stock; the list total’s upper bound and each line’s upper bound stay in budget; an infeasible budget names the minimum budget and “sample prices”.

Existing `test:recipes`, `test:stock`, `test:nutrition` and `test:db` were kept and still pass. Per-person portion helpers and the nutrition scorer were not rewritten.

## 5. Not verified

- Live Vercel deployment and any production `/api/health` (nothing was deployed).
- Contents of the live Supabase database, and any approved (non-sample) prices there.
- End-to-end browser behaviour of the planner receipt after this change.
- Nutrition figures against a signed standard (none found in-repo). This job did not change `src/lib/nutrition.ts`.
