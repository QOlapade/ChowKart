-- Each child's age in years, first child first, so portions match what children eat
-- (see childPortion in src/lib/plannerEngine.ts). Empty means ages weren't given.
alter table public.profiles add column if not exists household_child_ages smallint[] not null default '{}'
  check (
    cardinality(household_child_ages) <= 50
    and 0 <= all(household_child_ages)
    and 17 >= all(household_child_ages)
  );
