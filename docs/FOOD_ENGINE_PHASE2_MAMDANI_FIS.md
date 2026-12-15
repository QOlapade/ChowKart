# Phase 2: Mamdani fuzzy meal suitability

## Purpose and boundary

Phase 2 adds a deterministic Mamdani fuzzy inference layer to candidate ranking in the food engine. It is a soft preference mechanism, not a recipe validator, nutrition calculator, safety checker or budget optimiser.

The Phase 1 eligibility gate remains authoritative. Ineligible recipes must not reach candidate ranking. Dietary, allergen and health-condition checks remain hard constraints. The timetable's meal-slot, repeat, protein, household and budget feasibility rules remain outside the fuzzy system and cannot be overridden by its output.

## Inputs

Each candidate is evaluated on five normalised inputs from 0 to 100:

| Input | Meaning in the current planner |
| --- | --- |
| Nutrition fit | Proxy for the presence of a protein source and vegetables or fruit. It is not a nutrient adequacy calculation. |
| Budget fit | Relative candidate cost compared with the current candidate pool's cost distribution. |
| Variety fit | Penalises repeated use of the same recipe and recent repetition of its food family. |
| Preference fit | Rewards a selected home cuisine or the user's own eligible recipe. |
| Convenience fit | Uses preparation time where available; unknown preparation time is neutral. |

The current nutrition input is intentionally labelled a proxy. Quantitative energy, macro- and micronutrient adequacy requires reliable per-ingredient nutrient values, portion conversion and household-specific requirements, which are not provided by Phase 1's broad nutrient groups.

## Inference

The implementation uses low, medium and high linguistic terms, Mamdani minimum for conjunction, maximum for output aggregation, and centroid defuzzification over 101 output samples.

The rule base prioritises hard-to-compromise planning qualities. Poor budget fit activates a low-suitability rule. Strong nutrition, budget and variety together produce high suitability. Strong nutrition and preference fit also produce high suitability. Balanced inputs produce moderate suitability. Poor nutrition combined with poor variety, or low convenience combined with low preference, reduces suitability.

The crisp result is converted to a deliberately modest ranking adjustment of at most four points in either direction. Existing deterministic score components remain in place, so the fuzzy layer influences ordering without taking control of the planner.

## Validation and limitations

Unit tests cover deterministic output, score bounds, low-budget behaviour, monotonic comparison of a poor and strong candidate, input clamping and the ranking adjustment range.

This phase does not claim nutritional adequacy, medical suitability, or learned personal preferences. Preference fit currently uses existing cuisine and own-recipe signals. User feedback learning, quantitative nutrient data, explainable per-rule traces, calibration against household choices and MILP budget optimisation remain subsequent work.
