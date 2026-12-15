# Household Procurement and Meal Optimisation Architecture

Status: proposed architecture and implementation plan  
Scope: planning engine evolution, built on the existing list-first planner  
Safety: no database migrations, production data changes, or deployment in this design step

## 1. Product objective

ChowKart should answer:

> Given this household, this budget, this market and the food already available at home, what is the best realistic meal plan we can produce?

The planning engine must connect household requirements, market price evidence, kitchen inventory, validated recipes, meal suitability and grocery procurement. A meal plan is not complete until its ingredient requirements, purchasing quantities, estimated costs and household stock reconcile.

Core principle:

- Budget determines purchasing power.
- Market determines estimated purchasing costs and, when evidence exists, availability.
- Stock determines ingredient availability inside the household.
- Validated recipes determine what can be cooked.
- The optimiser determines the best feasible combination of meals.
- The final grocery list is the net procurement requirement after household stock is applied.

## 2. Important distinction: current list-first versus the target architecture

ChowKart already has a list-first planner. src/lib/listFirst.ts evaluates meal-template combinations, prices their ingredient requirements, builds grocery lines and keeps the returned upper estimate within the budget. src/lib/plannerEngine.ts supplies market pricing, quantity conversion, household servings, stock deductions and grocery aggregation.

This is a valuable foundation and should not be discarded.

However, the current implementation is still substantially recipe-combination-led: candidate meal templates and their ingredients drive basket construction. Market information is primarily a price lookup, not a complete market procurement model. A missing market-specific price can currently fall back to a price for the same food from another market in findBestMarketPrice; that must not be presented as a confirmed price for the selected market.

The target is therefore not to replace list-first with an unrelated ingredient-first generator. It is to evolve list-first into a **market-aware, stock-aware, recipe-constrained procurement optimiser**.

## 3. Target planning pipeline

### Stage 1: Household requirements

Create a validated planning request containing:

- household adults, children and known child ages;
- total budget and planning duration;
- selected meal periods and cooking rhythm;
- home cuisine constraints, with untagged general dishes allowed where appropriate;
- dietary type, allergies, dislikes and health restrictions;
- existing pantry staples and measured kitchen stock;
- selected market and location;
- use-first stock and expiry priorities;
- focus mode and user preferences.

The request must be normalised once. Every downstream stage uses the same immutable planning snapshot.

### Stage 2: Market and price snapshot

Resolve the selected market and build a price snapshot for every ingredient candidate.

Each price must retain:

- food identity and canonical unit;
- market identity;
- low and high price;
- source and verification status;
- observation date and freshness;
- whether the value is market-specific or a fallback estimate.

Price provenance must remain visible. Sample prices, community submissions, verified market prices and partner supermarket prices must not be conflated.

**Critical rule:** a price from another market is not evidence that the selected market sells the item at that price. If no selected-market price exists, the engine must either use an explicitly labelled regional/sample estimate with a confidence penalty or mark the price unknown and ask the user to confirm. It must never silently label a cross-market fallback as a selected-market price.

Market availability is separate from price. A price record does not prove that an item is currently in stock. Availability values should be available, limited, unavailable or unknown, with source and timestamp. Until a reliable vendor or market availability source exists, availability remains unknown; the optimiser may use price estimates but must not claim live availability.

### Stage 3: Household inventory reconciliation

Use measured stock records, not only ingredient-name presence.

For each ingredient, calculate:

netNeed = max(0, recipeRequirement - usableHouseholdStock)

Usable stock must account for canonical food identity, convertible units, expiry, damaged/spoiled quantity, reserved quantity and the planning date.

Pantry staples represented only as names are binary coverage hints, not unlimited measured quantities. The interface should distinguish "always have" pantry assumptions from counted stock. The planner must not treat an unquantified pantry item as an unlimited supply where recipe quantities are material.

Use-first items should influence meal selection only when the stock is usable and the recipe actually consumes it.

### Stage 4: Validated recipe candidate generation

Generate candidate meals only from recipes that pass deterministic recipe quality and safety checks.

Hard exclusions include:

- unselected ethnic cuisine tags when the user has selected a strict home-cuisine scope;
- allergy and dietary conflicts;
- disallowed health-condition ingredients;
- invalid, incomplete or review-required recipes;
- meal-period incompatibility;
- invalid ingredient quantities or unpriced critical ingredients where cost cannot be bounded.

Untagged general Nigerian dishes remain eligible. Cuisine matching is an eligibility constraint, not merely a ranking bonus. Budget pressure must never relax cuisine, allergy or dietary constraints.

### Stage 5: Basket and timetable optimisation

The optimiser must solve the meal timetable and procurement basket together, even if its user-facing sequence displays the market estimate and provisional basket before the timetable.

The decision variables are meal selections, servings, ingredient quantities and practical purchase units. The objective is to maximise household meal utility subject to hard feasibility constraints.

Hard constraints:

1. Upper-bound procurement cost must not exceed the user budget for a returned feasible plan.
2. Every selected meal must be recipe-eligible and safe.
3. Every selected meal must fit its meal period.
4. Every ingredient requirement must be covered by usable stock, pantry assumptions with explicit policy, or a grocery purchase.
5. Purchase quantities must be rounded to realistic market units.
6. Cuisine restrictions, dietary rules and allergies cannot be relaxed.
7. Household servings and required meal periods must be respected.
8. Protein and vegetable/fruit adequacy rules must be explicit and measurable where nutrient data supports them.

Optimisation priorities, in order:

1. Safety and hard constraints.
2. Budget feasibility using the upper price estimate.
3. Required meal coverage and household servings.
4. Minimum nutritional adequacy and protein coverage.
5. Cuisine coherence and household preferences.
6. Variety across days and food families.
7. Use of expiring stock and reduction of waste.
8. Convenience, batch cooking and preparation time.
9. Additional preference and fuzzy suitability score.

The Mamdani FIS is a bounded ranking signal only. It cannot override any hard constraint or compensate for missing nutrient data.

### Stage 6: Final procurement list

After a feasible meal timetable is selected, aggregate ingredient requirements by canonical food identity and compatible unit. Deduct usable stock and pantry quantities according to their defined inventory semantics. Round the remaining amount to practical market purchase units, then price the actual purchase quantity.

The final list must be derived from the selected recipes and servings, not separately guessed. It must reconcile exactly with the meal requirements.

For each grocery line retain:

- recipe-required quantity;
- household stock quantity applied;
- pantry quantity or pantry assumption applied;
- net quantity required;
- practical purchase quantity and unit;
- market price range and provenance;
- line total range;
- linked meals.

### Stage 7: Feasibility report and user choices

If the full request cannot be satisfied, return the closest honest feasible alternative and explain the constraint.

Allowed adjustments, subject to user confirmation or an explicitly selected automatic policy:

- fewer planning days;
- fewer meal periods;
- different cooking style;
- lower-cost recipe alternatives within the selected cuisine;
- a different market, only if the user permits it;
- increased budget;
- explicit permission to broaden cuisine scope.

Never silently relax allergies, diet, cuisine restrictions or household serving requirements.

## 4. Optimisation formulation

The first implementation should use the existing deterministic candidate-search machinery, with a clear separation between hard constraints and ranking. A full MILP solver may be evaluated later if the candidate space and performance require it.

For meal candidate j, let x_j be the number of times it is selected. For ingredient i, let q_i be the net quantity to purchase, after usable stock deductions. Let p_i_max be the upper unit price for the selected market snapshot, and u_i the practical purchase quantity after rounding.

Budget feasibility:

sum(u_i * p_i_max) + logistics <= totalBudget

Ingredient coverage:

recipeRequirement_i <= usableStock_i + pantryCoverage_i + purchasedQuantity_i

Meal eligibility:

x_j = 0 whenever recipe j fails a hard eligibility or safety constraint.

The objective can combine coverage, nutrition, cuisine fit, variety, use-first stock and convenience, but all terms are subordinate to hard constraints.

The cost calculation must use the actual rounded purchase unit, not the unrounded theoretical recipe quantity.

## 5. Data model evolution

Do not introduce migrations until the current data flow and schema have been audited.

Potential additions, subject to that audit:

- immutable market-price snapshot identifier and timestamp on a generated plan;
- price provenance and confidence metadata per grocery line;
- explicit market availability evidence and its timestamp;
- measured stock quantity, canonical unit, expiry and reserved quantity;
- inventory reconciliation details per grocery line;
- planning diagnostics explaining why candidates were excluded or selected.

Existing MarketPrice, Market, FoodCatalogItem, StockItem, MealTemplate, GroceryItem and Plan structures should be reused where possible.

## 6. Existing code responsibilities and target boundaries

| Existing module | Target responsibility |
|---|---|
| foodOntology.ts | Canonical ingredient identity, aliases, roles and food families |
| recipeQuality.ts | Deterministic recipe eligibility |
| cuisines.ts | Hard cuisine eligibility and general-dish policy |
| marketPrices.ts | Market-specific price resolution, provenance and freshness |
| kitchenStock.ts | Quantity conversion, stock usability and deductions |
| listFirst.ts | Candidate search and constrained meal/basket optimisation |
| plannerEngine.ts | Planning orchestration, price calculation and grocery reconciliation |
| foodEngine.ts | Candidate suitability ranking and bounded fuzzy adjustment |
| nutrition.ts | Nutritional classification and adequacy calculations |
| listNeeds.ts | Coverage reconciliation between meals, stock and grocery list |

Avoid duplicating price, unit-conversion or ingredient aggregation logic across these modules.

## 7. Implementation phases

### Phase A: Audit and contracts

- Map the complete planning call graph from UI input to generated plan and persisted grocery lines.
- Verify how selected market prices are loaded and merged.
- Verify cross-market fallback behaviour and missing-price behaviour.
- Trace stock quantity, unit, expiry and pantry semantics end to end.
- Define canonical ingredient identity and unit-conversion contracts.
- Add diagnostics for every excluded recipe and every unpriced ingredient.
- Preserve the strict cuisine fix and Phase 2 work as separate reviewable changes.

Acceptance: a written audit, tests for current behaviour and no production mutation.

### Phase B: Market price integrity

- Prevent silent cross-market price attribution.
- Distinguish selected-market prices, regional estimates and generic sample prices.
- Add freshness and confidence rules.
- Mark availability unknown unless supported by explicit evidence.
- Ensure budget calculations use a conservative upper estimate.

Acceptance: every grocery line has truthful market and price provenance; unknown prices cannot masquerade as verified local prices.

### Phase C: Inventory reconciliation

- Reconcile recipe quantities against measured stock.
- Handle units and aliases consistently.
- Apply expiry and use-first priorities.
- Separate binary pantry assumptions from measured quantities.
- Generate exact net purchase quantities.

Acceptance: no duplicate purchasing of stock already available, no negative requirements, no unit-mixing errors.

### Phase D: Joint basket and meal optimisation

- Retain validated recipe candidates.
- Optimise meal selection and purchase basket together.
- Enforce budget, cuisine, dietary, meal-slot and household constraints.
- Integrate nutrition adequacy and variety.
- Use Mamdani suitability only for bounded ranking.

Acceptance: every selected meal is cookable from the reconciled basket and stock, and every returned plan respects the upper budget bound.

### Phase E: Stress testing and product integration

Test Yoruba-only and other cuisine-constrained households; ₦20k, ₦50k, ₦100k and higher budgets; one-person and family households; empty, partial and abundant stock; stale and missing market prices; dietary restrictions; expiring stock; repeated meals; and infeasible requests.

Acceptance: deterministic regression suite, explainable infeasibility, correct grocery reconciliation and verified UI behaviour.

## 8. Non-negotiable invariants

- Never silently broaden a selected cuisine.
- Never bypass recipe eligibility or dietary safety to complete a timetable.
- Never claim that sample prices are live market prices.
- Never claim availability based solely on a price record.
- Never charge the user for stock already counted as usable.
- Never sum incompatible units.
- Never return a grocery list whose upper estimate exceeds the budget when the product promises an in-budget plan.
- Never omit required protein or other ingredients from the final grocery list.
- Never allow fuzzy ranking to override deterministic constraints.
- Never mutate production data or deploy as part of the engine refactor without explicit approval.

## 9. Definition of success

For a household request, ChowKart can explain:

1. What meals it can realistically plan.
2. Why those meals fit the selected cuisine and household requirements.
3. What ingredients are already available at home.
4. What must be purchased and in what practical quantities.
5. Which market price evidence was used and how fresh it is.
6. Whether the upper estimated purchase cost fits the budget.
7. What compromises were necessary if the full request is infeasible.

The output is a coherent, cookable timetable and a reconciled shopping list, not merely a collection of recipes with an estimated total.
