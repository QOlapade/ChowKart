# ChowKart Phase 1: Food ontology and recipe quality foundation

Status: Phase 1 implementation complete on its feature branch, pending CI verification and review. No production database changes.

## Purpose

Phase 1 establishes a deterministic knowledge layer for food and recipe understanding. It precedes fuzzy inference and mathematical optimisation. Those later systems must consume validated, consistently classified inputs rather than infer food meaning from arbitrary strings.

## Implemented modules

### `src/lib/foodOntology.ts`

Defines canonical food concepts, aliases, food families, ingredient roles, nutrient groups, suitable meal slots and composite-dish metadata. It provides:

- `normalizeFoodTerm` for Unicode, punctuation, spacing and case normalisation.
- `classifyIngredient` for exact and alias lookup.
- `classifyRecipeIngredients` for recipe-level ontology summaries.
- Explicit unknown-ingredient reporting. Unknown strings are not assigned speculative categories.

The initial seed covers the built-in food catalogue and common Nigerian staples, proteins, vegetables, fruits, soup bases, fats, seasonings and prepared legume dishes. The ontology is intentionally conservative and must be expanded through review.

### `src/lib/recipeQuality.ts`

Retains the existing deterministic meal-pairing rules and adds `assessRecipeQuality`, which returns:

- `rejected` when a structural or known pairing blocker exists.
- `needs-review` when metadata is incomplete or an ingredient is not yet classified.
- `eligible-for-planning` only when the recipe is structurally complete, all ingredients are mapped, and no known pairing blocker exists.

The score is diagnostic only. It never overrides a blocker and is not a nutritional score.

### Administration visibility

The admin catalogue displays the assessment status, diagnostic score and individual findings for user-submitted and built-in recipes. Publishing is blocked unless the recipe is fully eligible. The same check is enforced in the admin save handler, so an alternate editor action cannot bypass the gate.

## Three-level gate

1. Absolute rejection: structural invalidity and deterministic incompatible pairings.
2. Recipe quality assessment: completeness, meal-period assignment and ontology-based slot suitability, serving count, cooking instructions and ingredient coverage.
3. Planning eligibility: only recipes classified as `eligible-for-planning` enter plan generation, stock suggestions, food-engine ranking, meal-add and meal-swap pickers, or the shared live planner catalogue. Submitted recipes remain outside the planner until moderation; private recipes can be used by their owner only when eligible.

The gate is implemented at the shared catalogue boundary and at planner entry points. This defence in depth prevents a recipe from entering selection merely because a caller bypasses the normal catalogue-loading sequence.

## Governance and limitations

- Food-family classification is not a claim that all foods in a family are interchangeable.
- Nutrient groups are broad descriptors, not measured nutrient quantities.
- Suitable meal slots are defaults, not a cultural prohibition.
- Composite dishes such as akara and moi moi are represented as prepared dishes; their nested ingredients should not be treated as separate meal accompaniments.
- Unknown ingredients require review. They must not be guessed into a category.
- Recipe quality status must not be confused with food safety clearance. Existing allergen, diet and health-condition safety checks remain authoritative.
- Any future admin editor for ontology concepts and pairing rules must be audited, permission-protected and versioned before rule changes affect planning.

## Validation

`tests/foodOntology.test.ts` covers normalisation, alias resolution, core and starter catalogue coverage, composite dishes, unknown ingredients, hard pairing rejection and planning eligibility. The starter catalogue audit requires every ingredient to be classified and rejects any hard-blocked starter recipe.

A read-only audit of the connected ChowKart production catalogue on 15 December 2026 examined 104 recipe rows: 97 approved and 7 private. The ontology expansion resolved the previously unmapped catalogue ingredient names. The audit identified three private recipes blocked by the existing pap/fruit, pap/egg and garri/groundnut rules, plus one approved recipe with missing cooking instructions that remains ineligible for automatic planning. No recipe rows were changed. This snapshot is an operational audit, not a permanent count; the code-level starter catalogue tests provide repeatable regression coverage.

The branch must pass TypeScript, ESLint, the complete test suite and production build before merge. No production database or Supabase migration is included in Phase 1.
