-- Persist preferred Mon–Sun cooking days from onboarding & profile settings.
alter table public.profiles
  add column if not exists default_selected_days text[] not null default '{}'
  check (cardinality(default_selected_days) <= 7);
