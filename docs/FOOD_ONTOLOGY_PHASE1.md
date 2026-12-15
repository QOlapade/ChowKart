# ChowKart Phase 1: Food ontology and recipe quality foundation

Status: implementation foundation in review; no production database changes.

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

The admin catalogue now displays the assessment status, score and individual blockers or review findings for user-submitted and built-in recipes. Existing hard pairing checks remain the publication guard; ontology warnings are surfaced for human review rather than silently treated as known foods.

## Three-level gate

1. Absolute rejection: structural invalidity and deterministic incompatible pairings.
2. Recipe quality assessment: completeness, meal period, serving count, cooking instructions and ontology coverage.
3. Planning eligibility: only recipes classified as `eligible-for-planning` should be admitted by the future unified planning gate.

Important integration note: this first commit introduces the assessment API and admin visibility. It does not yet replace every existing planner catalogue filter with the new planning-eligibility gate. That integration is a required Phase 1 follow-up after the ontology has been audited against all built-in and user-submitted recipes.

## Governance and limitations

- Food-family classification is not a claim that all foods in a family are interchangeable.
- Nutrient groups are broad descriptors, not measured nutrient quantities.
- Suitable meal slots are defaults, not a cultural prohibition.
- Composite dishes such as akara and moi moi are represented as prepared dishes; their nested ingredients should not be treated as separate meal accompaniments.
- Unknown ingredients require review. They must not be guessed into a category.
- Recipe quality status must not be confused with food safety clearance. Existing allergen, diet and health-condition safety checks remain authoritative.
- Any future admin editor for ontology concepts and pairing rules must be audited, permission-protected and versioned before rule changes affect planning.

## Validation

`tests/foodOntology.test.ts` covers normalisation, alias resolution, built-in catalogue coverage, composite dishes, unknown ingredients and the three quality outcomes.

The branch must pass TypeScript, ESLint, the complete test suite and production build before merge. No production database or Supabase migration is included in Phase 1.
