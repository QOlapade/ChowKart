# CK-SHOW-01 — Architecture and deviations

Facts only, after local integration of PR #7 and PR #8 onto `main`. Each claim is traced to a file path or commit hash. Unknown is marked unknown. This job did not push, merge a GitHub PR, deploy, or apply migrations to any real database.

- Branch: `feat/ck-show-01-integrate` (local only).
- `main` at integration: `fe5ee91a556b2dcc598ceeaac8b468748eba2fbb` (`fe5ee91`, “Merge pull request #6 from QOlapade/feat/kitchen-stock”).
- PR #7 head: `ad4e87d04ca232827bbc47cbe16552a78c66b361` (`ad4e87d`).
- PR #8 head: `089a6a5b7ec2d0dbe363055ac23e1832f607e94b` (`089a6a5`), stacked on `ad4e87d`.
- Merge base of both PRs with `main`: `4a38cf36ddf5f55f458ae12fc459202717dcc3c9`. The tree of `fe5ee91` equals the tree of `4a38cf3`; both merges applied with the `ort` strategy and no content conflicts.
- Governing spec: ChowKart SRS v0.1 (draft), 27 November 2026 (`/workspace/chowkart/Chowkart_SRS.pdf`). Quadri’s 28 November 2026, 11:16 WAT balance rule is not in SRS v0.1; it is recorded in `/workspace/pm/chowkart/dev-queue.md` and `/workspace/pm/chowkart/progress-audit-2026-12-01.md`.

## 1. Architecture after integration

### 1.1 Stack and hosting

- The app is a Vite + React 19 SPA with Tailwind CSS 4 and a PWA shell (`package.json`, `vite.config.ts`, `README.md` at this branch).
- Local run is `tsx server.ts` / `node server.ts`: Express serves `/api/health` and `POST /api/chowie/chat`, and Vite middleware (dev) or `dist/` (production) (`server.ts`).
- Hosting is Vercel: `framework: "vite"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`, region `lhr1`, non-`/api/*` routes rewritten to `/index.html` (`vercel.json`, `README.md`).
- Login and persisted data use Supabase (`README.md`; `@supabase/supabase-js` in `package.json`).
- Schema lives in `supabase/migrations/`: `20261201000000_init.sql`, `20261201000100_lock_down_functions.sql`, `20261201000200_kitchen_stock.sql` (already on `main` at `fe5ee91`), and PR #7’s `20261201000300_chowie_memories.sql` (`ad4e87d`). Starting shops are in `supabase/seed.sql`.
- The repo’s `lint` script is `tsc --noEmit` (`package.json`). `eslint` is a dependency and `eslint.config.mjs` exists; `npm run lint` does not run ESLint.

### 1.2 Shopper app shape

Routes are declared in `src/App.tsx`: welcome, register, login, onboarding, home, planner (`/planner`, `/plan`), grocery list, kitchen stock, meals, market-mode, Chowie, markets, profile, settings, and admin prices.

Guest preview exists: a default profile is built with 1 adult, 0 children, budget ₦18,000, 7 days, pantry `Seasoning Cubes & Salt Pack`, and market `mkt_mile12_lagos` (`src/context/AuthContext.tsx` `buildDefaultProfile`; `DEFAULT_MARKET_ID` in `src/data/nigerianCatalog.ts`). Guest kitchen stock and plans can be kept on the device (`src/context/StockContext.tsx`, `src/context/PlanContext.tsx`).

### 1.3 Plan generation (still meal-first)

`generatePlan` in `src/lib/plannerEngine.ts` (present on `main` at `fe5ee91`; balance block added in `ad4e87d`; portion rounding changed in `089a6a5`) does the following, in order:

1. Filter `SAMPLE_MEAL_TEMPLATES` by diet, allergies and dislikes (`isMealCompatible`). If none remain, it returns no meals and no grocery items (`noCompatibleMeals`).
2. For each selected day and each of Breakfast, Lunch and Dinner, pick a meal template, then attach scaled ingredients and sample-price costs (`mealFieldsFromTemplate`).
3. Build the grocery list from those meals (`buildGroceryFromMeals`), skipping pantry items and subtracting kitchen stock when provided.
4. If the list’s max total is over budget and `focusMode` is not `high_protein`, try swapping non-“use it up” meals to `budget` tier templates and rebuild the list.
5. After that, for each day missing a plate group, swap in the cheapest compatible meal that fills the gap without dropping groups the day already had (`ad4e87d`; uses `mealPlate` from `src/lib/nutrition.ts`). Then rebuild the list and totals.
6. Optionally append a logistics line priced as “Sample Price” when `includeLogisticsBuffer` is true. The planner page initialises that flag to `true` (`src/pages/PlannerPage.tsx`).
7. Set `isOverBudget` when `estimatedMaxTotal > totalBudget` and, if so, attach `computeBudgetRescueOptions`. The over-budget list is still returned.

This is meal-first: meals are chosen, then the list is derived. It is not the SRS order of generating a within-budget list and then suggesting meals that list can cook (SRS §§3.4–3.5, FR-21, FR-31).

### 1.4 Portions (PR #8)

After `089a6a5`:

- The 17 entries in `SAMPLE_MEAL_TEMPLATES` (`src/data/nigerianCatalog.ts`) are written with `baseServings: 1`. Ingredient comments state per-person amounts (for example Jollof rice `0.1412` derica = 120 g).
- Servings scale by household size: a child counts as 0.65 of an adult, then `householdServings` rounds (`src/lib/plannerEngine.ts`).
- `roundPracticalQty` rounds up to whole pieces/tubers/sachets/packs, half dericas/mudus, or quarter heaps/bunches/cups/bottles/kg/paint rubbers.
- `formatNaira` renders negatives as `-₦2,713` rather than `₦-2,713`.

A local `generatePlan` run on this branch (Mile 12 sample prices, no pantry, no logistics buffer) produced a 7-day plan for 2 adults + 1 child of ₦43,363–₦58,076, matching the ₦58,076 max stated in the PR #8 commit message (`089a6a5`). The same run with a 5-day 1-adult plan and `includeLogisticsBuffer: true` produced ₦15,275–₦20,713, matching that commit message’s second figure. Those are sample-price engine outputs, not field-measured market prices.

### 1.5 Balance scoring (PR #7)

`src/lib/nutrition.ts` (`ad4e87d`) defines plate groups energy, protein, and vegetables/fruit. `mealPlate` / `planBalance` flag a day as balanced when all three are present. Ground crayfish is tagged protein but does not count as a meal’s protein on its own. Onions, seasoning and tomato paste are flavour only (`FOOD_GROUPS`).

`affordableChoices` and `cheaperSwaps` compare same-group portions at the user’s market and skip foods blocked by diet, allergies or dislikes. The meals page shows a “Balanced eating” strip (`src/components/BalancedEating.tsx`). The grocery page can offer “Cheaper, still balanced” swaps. The planner preview shows a balance line (`src/pages/PlannerPage.tsx`).

The food-group map and portion sizes in `nutrition.ts` are in-repo values. This job found no nutrition-data sign-off in the repo or in SRS v0.1.

### 1.6 Prices

Shopper planning defaults to `SAMPLE_MARKET_PRICES` (`src/lib/plannerEngine.ts`). Those rows are generated in `src/data/nigerianCatalog.ts` from `BASE_PRICES` with supermarket ×1.18, mini-mart ×1.08, Abuja ×1.06, Kano/Oyo ×0.94, rounded to ₦50. Each row is labelled `verificationStatus: 'Sample Price'` and `sourceLabel: 'Sample Price · {market name}'`. `previousPriceAvg` is derived from the generated min/max and a trend flag, not from a prior approved entry.

`README.md` states that sample prices ship inside the app and “the database holds only real prices that admins enter.” Admin entry exists (`src/pages/AdminPricesPage.tsx`, migrations on `main`). Whether the live Supabase project currently has approved real prices is unknown; this job did not query it.

Chowie, when building context, starts from `SAMPLE_MARKET_PRICES` and overlays rows from `market_prices` for the user’s market if any are returned (`server/chowieContext.ts`).

The grocery page leftover figure uses the top of the range (`remainingAtMaxEstimate` in `src/pages/GroceryListPage.tsx`). The bargain notice there says: “Sample price bands represent typical market ranges and may vary by stall. Bargain toward the lower bound.”

### 1.7 Chowie

- Provider in code: OpenAI Responses API, default model `gpt-4o-mini` (`server/chowie.ts`; `README.md`; `.env.example`).
- `chowieHealth()` reports `chowieConfigured: Boolean(process.env.OPENAI_API_KEY)` and `chowieModel: process.env.OPENAI_MODEL || 'gpt-4o-mini'`. If the key is missing, `handleChowieChat` returns 503 `OPENAI_API_KEY_MISSING`.
- `OPENAI_BASE_URL` may be set (default `https://api.openai.com/v1`) (`server/chowie.ts`). PR #7’s commit message says this can point Chowie at a test server.
- Chat requires a verified Supabase bearer token; missing token → 401 `SIGN_IN_REQUIRED` (`server/chowie.ts`). The Chowie page also blocks guests in the UI (`src/pages/ChowiePage.tsx`).
- After `ad4e87d`, the browser POST body is only `messages`, `activePlanId` and `threadId`. The server loads profile, plans, grocery items, meals, kitchen stock, memories and recent messages with the user’s token (`server/chowieContext.ts`).
- New table `public.chowie_memories` (owner-only RLS, max 100 rows, categories constrained) is defined in `supabase/migrations/20261201000300_chowie_memories.sql`. Tools `remember_about_user` / `forget_about_user` run on the server (`server/chowie.ts`). Profile shows “What Chowie remembers” (`src/components/ChowieMemoryPanel.tsx`).
- This job did not apply that migration to any real database. Whether `chowie_memories` already exists on the live Supabase project is unknown.

### 1.8 Tests on this branch

`package.json` scripts after PR #8: `test:recipes`, `test:stock`, `test:nutrition`, `test:db`, and `test` which runs all four. `test:db` applies every file in `supabase/migrations/` to in-memory PGlite (`supabase/tests/rls.test.mjs`); it does not connect to a hosted Supabase project.

## 2. Deviations from the SRS

### 2.1 Meal-first vs list-first

SRS Version 1 “prices a grocery list within budget as price ranges, and suggests meals” (SRS §1.4). FR-21 requires the list’s top-of-range total not to exceed the budget. FR-31 requires meals that can be cooked with the grocery list plus pantry items.

On this branch the engine still chooses meals first and builds the list from them (`src/lib/plannerEngine.ts` `generatePlan`, steps in §1.3). The list can cook the planned meals, but the generation order is the inverse of the SRS. PR #7 and PR #8 did not change that order. This job was instructed not to rewrite to list-first.

### 2.2 Over-budget risk (FR-21 / FR-28)

FR-21 is not held. `generatePlan` returns `isOverBudget: true` and still emits a grocery list and meals (`src/lib/plannerEngine.ts`). FR-28 is only partly met: `computeBudgetRescueOptions` and planner UI offer rescues (`src/pages/PlannerPage.tsx`), but the engine does not stop without a fitting list.

Budget behaviour was not changed in this job (reserved for CK-SHOW-02). Local `generatePlan` runs on this branch at Mile 12 sample prices:

| Input | Min–max total | `isOverBudget` |
|---|---|---|
| 7 days, 2 adults + 1 child, budget ₦60,000, no logistics buffer | ₦43,363–₦58,076 | false |
| 5 days, 1 adult, budget ₦20,000, logistics buffer on (PR #8 example) | ₦15,275–₦20,713 | true (over by ₦713) |
| 7 days, 1 adult, budget ₦2,000, no pantry, no logistics buffer | ₦17,513–₦23,438 | true (over by ₦21,438) |
| Code guest defaults: 7 days, 1 adult, budget ₦18,000, seasoning in pantry, logistics buffer on | ₦18,463–₦25,188 | true (over by ₦7,188) |
| 7 days, 2 adults + 1 child, allergies eggs+fish, budget ₦20,000 (the `test:nutrition` planner case) | ₦34,325–₦47,500 | true (over by ₦27,500); days still 7/7 balanced |

The existing nutrition test asserts balance and allergen exclusion only; it does not assert a budget cap. The balance pass in `generatePlan` runs after the cheap-meal attempt and can change totals; this job did not measure how often that step alone pushes a plan over budget.

### 2.3 Sample-price status

SRS FR-15–FR-16 require stored low–high prices, team entry and approval, and showing prices only after approval. NFR-03 requires a real price to fall inside the shown range; NFR-04 requires a refresh at least every 7 days.

The shopper planner still prices lists from generated `SAMPLE_MARKET_PRICES` labelled “Sample Price” (`src/data/nigerianCatalog.ts`, `src/lib/plannerEngine.ts`). Those are not field-collected, approved rows. Catalogue `lastUpdated` values and any live 7-day collection process were not re-verified in this job. Whether approved prices exist in the live database is unknown.

### 2.4 Chowie provider status

SRS FR-40 is a Version 1 Must: a plain-language grocery assistant. SRS §6.2 leaves open “Which features use Claude for the showcase…?”. SRS §6.4 dates a “Claude student showcase demo” at 11 December 2026. The SRS does not name OpenAI.

In this branch, Chowie is implemented against OpenAI `gpt-4o-mini` and is unconfigured unless `OPENAI_API_KEY` is set (`server/chowie.ts`, `.env.example`). This job did not call the live host, did not set that key, and did not spend on a provider. Live `/api/health` / `POST /api/chowie/chat` behaviour was therefore not re-measured here. The 1 December 2026 progress audit reported `chowieConfigured: false` and `OPENAI_API_KEY_MISSING` on `https://chowkart-chi.vercel.app` while `main` was at `fe5ee91`; that is the audit’s measurement, not a new probe.

## 3. Risks if this branch is landed later (not fixed here)

- `supabase/migrations/20261201000300_chowie_memories.sql` must be applied to the real project before memory features can work. This job did not apply it. Landing the app code without the table is a runtime risk for remember/forget and the profile memory panel.
- Landing PR #8 changes grocery quantities and plan totals versus the live `main` engine, which still used demo-scale `baseServings: 2` templates at `fe5ee91` (stated in `089a6a5` and in the 1 December 2026 progress audit). That is an intentional behaviour change, not a budget-cap fix.
- Chowie now depends on server-side Supabase URL and anon key (`SUPABASE_URL` / `VITE_SUPABASE_URL` and `SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY` in `server/chowieContext.ts`). If those are missing, `userScopedClient` returns null and context is empty; chat can still be attempted if `OPENAI_API_KEY` is set.
- Enabling Chowie requires `OPENAI_API_KEY` and is a spend decision. This job did not enable it.
- No automated test asserts FR-21 (list max ≤ budget).

## 4. Not verified

- Live Vercel deployment SHA and live `/api/health` after this local integration (nothing was deployed).
- Contents of the live Supabase database (approved prices, whether `chowie_memories` exists).
- Nutrition figures and “balanced” thresholds against a signed standard (none found in-repo).
- NFR-01 / NFR-02 / NFR-05 timings.
- End-to-end browser behaviour of the integrated UI.
- Whether `npm run dev` or a production `node server.ts` was started; only install, `tsc --noEmit`, `vite build`, and `npm test` were run.
