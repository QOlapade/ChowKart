-- Health conditions a person plans around (see src/lib/healthConditions.ts for what each one avoids and limits).
alter table public.profiles add column if not exists health_conditions text[] not null default '{}' check (cardinality(health_conditions) <= 10);
